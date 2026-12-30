import type { MicrophoneDevice } from '../../types/recorder';

export const TARGET_SAMPLE_RATE = 16000;
const WORKLET_PROCESSOR = 'local-voice-recorder';
const FLUSH_TIMEOUT_MS = 350;

export class MicrophoneError extends Error {
  readonly causeCode: string | null;

  constructor(message: string, causeCode: string | null = null) {
    super(message);
    this.name = 'MicrophoneError';
    this.causeCode = causeCode;
  }
}

export function isMicrophoneSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices !== 'undefined' &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

export function describeMicrophoneError(error: unknown): string {
  if (error instanceof MicrophoneError) return error.message;
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';
  const fallback =
    error instanceof Error && error.message ? error.message : 'Error desconocido del micrófono.';

  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Permiso de micrófono denegado. Habilítalo en la configuración del navegador y vuelve a intentarlo.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No se encontró ningún micrófono disponible en este equipo.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'El micrófono está en uso por otra aplicación o el sistema no permite leerlo.';
    case 'OverconstrainedError':
      return 'El micrófono seleccionado no está disponible. Elige otro dispositivo.';
    case 'SecurityError':
      return 'El acceso al micrófono requiere un contexto seguro (HTTPS o localhost).';
    case 'AbortError':
      return 'La solicitud de micrófono fue cancelada.';
    default:
      return `No se pudo acceder al micrófono: ${fallback}`;
  }
}

function mapDevice(device: MediaDeviceInfo, index: number): MicrophoneDevice {
  return {
    deviceId: device.deviceId,
    label: device.label.trim() || `Micrófono ${index + 1}`,
  };
}

/** Lista entradas de audio. Antes de conceder permiso los labels pueden estar vacíos. */
export async function listMicrophoneDevices(): Promise<MicrophoneDevice[]> {
  if (!isMicrophoneSupported()) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === 'audioinput' && device.deviceId.length > 0)
    .map(mapDevice);
}

/**
 * Dispara el diálogo de permiso con una petición breve, libera el stream y
 * devuelve los dispositivos con etiquetas ya disponibles.
 */
export async function requestMicrophonePermission(): Promise<MicrophoneDevice[]> {
  if (!isMicrophoneSupported()) {
    throw new MicrophoneError(
      'Este navegador no expone getUserMedia. Usa un navegador compatible en localhost o HTTPS.',
      'unsupported',
    );
  }

  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  } catch (error) {
    throw new MicrophoneError(describeMicrophoneError(error));
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
  }

  return listMicrophoneDevices();
}

export interface RecorderCallbacks {
  onChunk?: (chunk: Float32Array) => void;
  onTrackEnded?: () => void;
}

export interface CaptureOptions {
  /**
   * Pide autoGainControl al navegador (por defecto true). La cancelación de eco
   * y la supresión de ruido siguen desactivadas para no alterar la voz.
   */
  autoGainControl?: boolean;
}

interface ActiveRecording {
  stream: MediaStream;
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  sink: GainNode;
  track: MediaStreamTrack;
  paused: boolean;
}

/**
 * Captura de micrófono con Web Audio API + AudioWorklet.
 * Mantiene los recursos (stream, AudioContext, nodos) y los libera en stop/dispose.
 */
export class RecorderService {
  private recording: ActiveRecording | null = null;
  private chunks: Float32Array[] = [];
  private callbacks: RecorderCallbacks;
  private flushResolver: (() => void) | null = null;

  constructor(callbacks: RecorderCallbacks = {}) {
    this.callbacks = callbacks;
  }

  setCallbacks(callbacks: RecorderCallbacks): void {
    this.callbacks = callbacks;
  }

  get isActive(): boolean {
    return this.recording !== null;
  }

  async start(deviceId: string | null, options: CaptureOptions = {}): Promise<void> {
    if (this.recording) {
      throw new MicrophoneError('Ya hay una grabación en curso.');
    }
    if (!isMicrophoneSupported()) {
      throw new MicrophoneError(
        'Este navegador no expone getUserMedia. Usa un navegador compatible en localhost o HTTPS.',
        'unsupported',
      );
    }

    this.chunks = [];

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: options.autoGainControl ?? true,
    };
    if (deviceId) {
      audioConstraints.deviceId = { exact: deviceId };
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
    } catch (error) {
      throw new MicrophoneError(describeMicrophoneError(error));
    }

    try {
      const context = new AudioContext();
      const workletUrl = new URL('audio-worklets/recorder-worklet.js', document.baseURI).href;
      await context.audioWorklet.addModule(workletUrl);

      const source = context.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(context, WORKLET_PROCESSOR, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      const sink = context.createGain();
      sink.gain.value = 0; // mantiene vivo el grafo sin reproducir el micrófono

      node.port.onmessage = (event: MessageEvent<unknown>) => {
        const data = event.data;
        if (data instanceof Float32Array) {
          if (this.recording?.paused) return;
          this.chunks.push(data);
          this.callbacks.onChunk?.(data);
        } else if (
          typeof data === 'object' &&
          data !== null &&
          (data as { type?: unknown }).type === 'flushed'
        ) {
          this.flushResolver?.();
          this.flushResolver = null;
        }
      };

      source.connect(node);
      node.connect(sink);
      sink.connect(context.destination);

      const track = stream.getAudioTracks()[0];
      if (!track) {
        throw new MicrophoneError('El stream de audio no contiene ninguna pista de micrófono.');
      }

      this.recording = { stream, context, source, node, sink, track, paused: false };

      track.onended = () => {
        if (this.recording?.track === track) {
          this.callbacks.onTrackEnded?.();
        }
      };

      if (context.state === 'suspended') {
        await context.resume();
      }
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      this.recording = null;
      if (error instanceof MicrophoneError) throw error;
      throw new MicrophoneError(
        `No se pudo preparar el procesamiento de audio: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async pause(): Promise<void> {
    const recording = this.recording;
    if (!recording || recording.paused) return;
    recording.paused = true;
    recording.node.port.postMessage({ type: 'pause' });
    if (recording.context.state === 'running') {
      await recording.context.suspend();
    }
  }

  async resume(): Promise<void> {
    const recording = this.recording;
    if (!recording || !recording.paused) return;
    recording.paused = false;
    recording.node.port.postMessage({ type: 'resume' });
    if (recording.context.state === 'suspended') {
      await recording.context.resume();
    }
  }

  /** Finaliza la captura, vacía el buffer del worklet y devuelve el PCM completo a 16 kHz. */
  async stop(): Promise<Float32Array> {
    const recording = this.recording;
    if (!recording) {
      return this.concatChunks();
    }
    this.recording = null;

    try {
      if (recording.context.state === 'running') {
        const flushed = new Promise<void>((resolve) => {
          this.flushResolver = resolve;
          window.setTimeout(() => {
            if (this.flushResolver === resolve) {
              this.flushResolver = null;
              resolve();
            }
          }, FLUSH_TIMEOUT_MS);
        });
        recording.node.port.postMessage({ type: 'flush' });
        await flushed;
      }
    } finally {
      this.releaseRecording(recording);
    }

    return this.concatChunks();
  }

  /** Corta la grabación sin esperar flush (desmontaje, cambio de página, error). */
  dispose(): void {
    const recording = this.recording;
    this.recording = null;
    this.flushResolver?.();
    this.flushResolver = null;
    if (recording) this.releaseRecording(recording);
  }

  private releaseRecording(recording: ActiveRecording): void {
    recording.track.onended = null;
    recording.node.port.onmessage = null;
    try {
      recording.source.disconnect();
      recording.node.disconnect();
      recording.sink.disconnect();
    } catch {
      // los nodos ya podían estar desconectados
    }
    recording.stream.getTracks().forEach((track) => track.stop());
    if (recording.context.state !== 'closed') {
      void recording.context.close().catch(() => undefined);
    }
  }

  private concatChunks(): Float32Array {
    const total = this.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const output = new Float32Array(total);
    let offset = 0;
    for (const chunk of this.chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }
    this.chunks = [];
    return output;
  }
}
