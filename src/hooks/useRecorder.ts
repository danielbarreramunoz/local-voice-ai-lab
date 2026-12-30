import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  RecorderService,
  describeMicrophoneError,
  isMicrophoneSupported,
  listMicrophoneDevices,
  requestMicrophonePermission,
  TARGET_SAMPLE_RATE,
} from '../infrastructure/audio/recorderService';
import { decodeAudioFileToMono16k } from '../infrastructure/audio/decodeAudio';
import { createWavBlob } from '../infrastructure/audio/wav';
import { enhanceVoiceAudio } from '../infrastructure/audio/voiceEnhancement';
import { useSettings } from '../features/settings/SettingsProvider';
import {
  canStartRecording,
  initialRecorderState,
  isRecordingActive,
  recorderReducer,
} from '../features/recorder/recorderState';
import type { MicrophoneDevice, RecorderPhase } from '../types/recorder';
import type { AudioSourceKind } from '../types/transcription';

export type PermissionState = 'idle' | 'requesting' | 'granted' | 'denied' | 'unsupported';

export interface UseRecorderOptions {
  /** Se invoca por cada chunk PCM 16 kHz recién capturado (streaming en vivo). */
  onChunk?: (chunk: Float32Array) => void;
}

function failureMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface RecorderEnhancementInfo {
  /** Ganancia aplicada por la normalización de volumen, en dB. */
  gainDb: number;
}

export interface UseRecorderResult {
  phase: RecorderPhase;
  error: string | null;
  samples: number;
  durationSec: number;
  /** Último audio finalizado (grabado o importado), PCM mono 16 kHz. No se persiste. */
  audio: Float32Array | null;
  playbackUrl: string | null;
  /** Origen del último audio listo: micrófono o archivo importado. */
  sourceKind: AudioSourceKind;
  fileName: string | null;
  devices: MicrophoneDevice[];
  selectedDeviceId: string;
  permissionState: PermissionState;
  isSupported: boolean;
  canStart: boolean;
  /** Presente si la normalización de volumen se aplicó a la última grabación. */
  enhancement: RecorderEnhancementInfo | null;
  refreshDevices: () => Promise<void>;
  requestPermission: () => Promise<void>;
  selectDevice: (deviceId: string) => void;
  /** Inicia captura de micrófono. Devuelve true si quedó grabando. */
  start: () => Promise<boolean>;
  /** Decodifica un archivo de audio, lo mejora y lo deja listo (phase → ready). */
  importAudio: (file: File) => Promise<boolean>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  /** Detiene la captura y devuelve el PCM mejorado, o null si falló. */
  stop: () => Promise<Float32Array | null>;
  reset: () => void;
}

/**
 * Hook de grabación: coordina la máquina de estados con Web Audio API /
 * AudioWorklet y expone el PCM 16 kHz más un WAV reproducible.
 */
export function useRecorder(options: UseRecorderOptions = {}): UseRecorderResult {
  const { settings, setMicrophoneId } = useSettings();
  const [state, dispatch] = useReducer(recorderReducer, initialRecorderState);
  const [audio, setAudio] = useState<Float32Array | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<AudioSourceKind>('recorder');
  const [fileName, setFileName] = useState<string | null>(null);
  const [devices, setDevices] = useState<MicrophoneDevice[]>([]);
  const [permissionState, setPermissionState] = useState<PermissionState>(() =>
    isMicrophoneSupported() ? 'idle' : 'unsupported',
  );
  const [microphoneError, setMicrophoneError] = useState<string | null>(null);
  const [enhancement, setEnhancement] = useState<RecorderEnhancementInfo | null>(null);

  const isSupported = isMicrophoneSupported();
  const selectedDeviceId = settings.microphoneId ?? '';
  const phaseRef = useRef<RecorderPhase>(state.phase);
  const playbackUrlRef = useRef<string | null>(null);
  const serviceRef = useRef<RecorderService | null>(null);
  const stopRef = useRef<() => Promise<Float32Array | null>>(async () => null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    phaseRef.current = state.phase;
  }, [state.phase]);

  if (serviceRef.current === null) {
    serviceRef.current = new RecorderService();
  }

  const revokePlaybackUrl = useCallback((): void => {
    if (playbackUrlRef.current) {
      URL.revokeObjectURL(playbackUrlRef.current);
      playbackUrlRef.current = null;
    }
    setPlaybackUrl(null);
  }, []);

  const acceptRecording = useCallback(
    (pcm: Float32Array): void => {
      if (pcm.length === 0) {
        dispatch({ type: 'FAIL', message: 'No se capturó audio. Revisa el micrófono e inténtalo de nuevo.' });
        return;
      }
      const url = URL.createObjectURL(createWavBlob(pcm));
      if (playbackUrlRef.current) URL.revokeObjectURL(playbackUrlRef.current);
      playbackUrlRef.current = url;
      setPlaybackUrl(url);
      setAudio(pcm);
      dispatch({ type: 'STOPPED', samples: pcm.length });
    },
    [],
  );

  const refreshDevices = useCallback(async (): Promise<void> => {
    if (!isMicrophoneSupported()) return;
    try {
      const next = await listMicrophoneDevices();
      setDevices(next);
    } catch {
      // El listado puede fallar antes de conceder permisos; no es fatal.
    }
  }, []);

  const requestPermission = useCallback(async (): Promise<void> => {
    if (!isMicrophoneSupported()) {
      setPermissionState('unsupported');
      setMicrophoneError(
        'Este navegador no expone getUserMedia. Usa un navegador compatible en localhost o HTTPS.',
      );
      return;
    }
    setPermissionState('requesting');
    setMicrophoneError(null);
    try {
      const next = await requestMicrophonePermission();
      setDevices(next);
      setPermissionState('granted');
    } catch (error) {
      setPermissionState('denied');
      setMicrophoneError(describeMicrophoneError(error));
    }
  }, []);

  const selectDevice = useCallback(
    (deviceId: string): void => {
      setMicrophoneId(deviceId.length > 0 ? deviceId : null);
    },
    [setMicrophoneId],
  );

  const start = useCallback(async (): Promise<boolean> => {
    if (!canStartRecording(phaseRef.current)) return false;
    const service = serviceRef.current;
    if (!service) return false;

    setMicrophoneError(null);
    setEnhancement(null);
    setSourceKind('recorder');
    setFileName(null);
    revokePlaybackUrl();
    setAudio(null);
    dispatch({ type: 'REQUEST_START' });

    try {
      await service.start(selectedDeviceId.length > 0 ? selectedDeviceId : null, {
        autoGainControl: settings.autoGainControl,
      });
      setPermissionState('granted');
      dispatch({ type: 'RECORDING_STARTED' });
      void refreshDevices();
      return true;
    } catch (error) {
      const message = describeMicrophoneError(error);
      if (/Permiso de micrófono denegado/iu.test(message)) setPermissionState('denied');
      dispatch({ type: 'FAIL', message });
      return false;
    }
  }, [refreshDevices, revokePlaybackUrl, selectedDeviceId, settings.autoGainControl]);

  const importAudio = useCallback(
    async (file: File): Promise<boolean> => {
      if (!canStartRecording(phaseRef.current)) return false;

      setMicrophoneError(null);
      setEnhancement(null);
      setSourceKind('upload');
      setFileName(file.name);
      revokePlaybackUrl();
      setAudio(null);
      dispatch({ type: 'IMPORT_START' });

      try {
        const rawPcm = await decodeAudioFileToMono16k(file);
        if (rawPcm.length < 800) {
          throw new Error('El audio es demasiado corto (menos de 0,05 s). Elige una grabación con voz.');
        }
        const enhanced = enhanceVoiceAudio(rawPcm, { enabled: settings.normalizeVolume });
        const url = URL.createObjectURL(createWavBlob(enhanced.audio));
        if (playbackUrlRef.current) URL.revokeObjectURL(playbackUrlRef.current);
        playbackUrlRef.current = url;
        setPlaybackUrl(url);
        setEnhancement(enhanced.applied ? { gainDb: enhanced.gainDb } : null);
        setAudio(enhanced.audio);
        dispatch({ type: 'IMPORT_READY', samples: enhanced.audio.length });
        return true;
      } catch (error) {
        dispatch({ type: 'FAIL', message: failureMessage(error) });
        return false;
      }
    },
    [revokePlaybackUrl, settings.normalizeVolume],
  );

  const pause = useCallback(async (): Promise<void> => {
    if (phaseRef.current !== 'recording') return;
    try {
      await serviceRef.current?.pause();
      dispatch({ type: 'PAUSE' });
    } catch (error) {
      setMicrophoneError(describeMicrophoneError(error));
    }
  }, []);

  const resume = useCallback(async (): Promise<void> => {
    if (phaseRef.current !== 'paused') return;
    try {
      await serviceRef.current?.resume();
      dispatch({ type: 'RESUME' });
    } catch (error) {
      setMicrophoneError(describeMicrophoneError(error));
    }
  }, []);

  const stop = useCallback(async (): Promise<Float32Array | null> => {
    if (phaseRef.current !== 'recording' && phaseRef.current !== 'paused') return null;
    const service = serviceRef.current;
    if (!service) return null;

    dispatch({ type: 'STOP_REQUESTED' });
    try {
      const rawPcm = await service.stop();
      const enhanced = enhanceVoiceAudio(rawPcm, { enabled: settings.normalizeVolume });
      setEnhancement(enhanced.applied ? { gainDb: enhanced.gainDb } : null);
      acceptRecording(enhanced.audio);
      return enhanced.audio.length > 0 ? enhanced.audio : null;
    } catch (error) {
      setEnhancement(null);
      dispatch({ type: 'FAIL', message: describeMicrophoneError(error) });
      return null;
    }
  }, [acceptRecording, settings.normalizeVolume]);

  stopRef.current = stop;

  const reset = useCallback((): void => {
    serviceRef.current?.dispose();
    revokePlaybackUrl();
    setAudio(null);
    setSourceKind('recorder');
    setFileName(null);
    setMicrophoneError(null);
    setEnhancement(null);
    dispatch({ type: 'RESET' });
  }, [revokePlaybackUrl]);

  useEffect(() => {
    const service = serviceRef.current;
    if (!service) return;

    service.setCallbacks({
      onChunk: (chunk) => {
        dispatch({ type: 'CHUNK', samples: chunk.length });
        optionsRef.current.onChunk?.(chunk);
      },
      onTrackEnded: () => {
        if (isRecordingActive(phaseRef.current)) {
          void stopRef.current();
        }
      },
    });

    return () => {
      service.dispose();
      if (playbackUrlRef.current) {
        URL.revokeObjectURL(playbackUrlRef.current);
        playbackUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  return {
    phase: state.phase,
    error: microphoneError ?? state.error,
    samples: state.samples,
    durationSec: state.samples / TARGET_SAMPLE_RATE,
    audio,
    playbackUrl,
    sourceKind,
    fileName,
    devices,
    selectedDeviceId,
    permissionState,
    isSupported,
    canStart: canStartRecording(state.phase),
    enhancement,
    refreshDevices,
    requestPermission,
    selectDevice,
    start,
    importAudio,
    pause,
    resume,
    stop,
    reset,
  };
}
