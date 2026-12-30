import type {
  DownloadProgress,
  EngineErrorStage,
  EngineInitInfo,
  ModelReadyInfo,
} from '../../types/engine';
import type { LiveEvent } from '../../types/live';
import type { TranscribeResult } from '../../types/transcription';
import type {
  InitRequest,
  LoadModelRequest,
  ModelStageMessage,
  ProgressMessage,
  SessionPushRequest,
  TranscribeRequest,
  WorkerRequest,
  WorkerResponse,
} from './tinyasrProtocol';

export class TinyAsrClientError extends Error {
  readonly stage: EngineErrorStage;

  constructor(message: string, stage: EngineErrorStage) {
    super(message);
    this.name = 'TinyAsrClientError';
    this.stage = stage;
  }
}

interface PendingRequest {
  resolve: (message: WorkerResponse) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: DownloadProgress) => void;
  onStage?: (stage: 'downloading' | 'loading') => void;
}

export interface LoadModelCallbacks {
  onProgress?: (progress: DownloadProgress) => void;
  onStage?: (stage: 'downloading' | 'loading') => void;
}

export interface TinyAsrClientOptions {
  onFatalError?: (message: string) => void;
}

export interface LiveSessionOptions {
  language: string;
  beam: number;
  onEvents: (events: LiveEvent[]) => void;
  onError: (message: string) => void;
}

/**
 * Cliente del Worker de TinyASR. Mantiene el protocolo tipado, correlaciona
 * peticiones por id y libera el Worker al destruirse.
 */
export class TinyAsrClient {
  private worker: Worker | null = null;
  private readonly pending = new Map<number, PendingRequest>();
  private nextRequestId = 0;
  private disposed = false;
  private readonly options: TinyAsrClientOptions;
  private liveActive = false;
  private liveOnEvents: ((events: LiveEvent[]) => void) | undefined;
  private liveOnError: ((message: string) => void) | undefined;

  constructor(options: TinyAsrClientOptions = {}) {
    this.options = options;
  }

  private ensureWorker(): Worker {
    if (this.disposed) {
      throw new Error('El cliente TinyASR ya fue liberado.');
    }
    if (this.worker) return this.worker;

    const worker = new Worker(new URL('../../workers/tinyasr.worker.ts', import.meta.url), {
      type: 'module',
      name: 'tinyasr-engine',
    });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      this.handleMessage(event.data);
    };
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      const message = event.message || 'El Worker de TinyASR se detuvo inesperadamente.';
      this.handleFatalError(message);
    };
    worker.onmessageerror = () => {
      this.handleFatalError('No se pudo deserializar un mensaje del Worker de TinyASR.');
    };

    this.worker = worker;
    return worker;
  }

  private handleMessage(message: WorkerResponse): void {
    // Los eventos de streaming no responden a una petición concreta: pertenecen
    // a la sesión en vivo activa y se entregan en orden de llegada.
    if (message.type === 'session-events') {
      this.liveOnEvents?.(message.events);
      return;
    }

    const pending = this.pending.get(message.requestId);
    if (!pending) {
      // Un error de session-push no tiene promesa asociada: se notifica a la sesión.
      if (message.type === 'error' && this.liveActive) {
        const onError = this.liveOnError;
        this.clearLive();
        onError?.(message.message);
      }
      return;
    }

    if (message.type === 'progress') {
      this.handleProgress(message, pending);
      return;
    }
    if (message.type === 'model-stage') {
      this.handleStage(message, pending);
      return;
    }

    this.pending.delete(message.requestId);
    if (message.type === 'error') {
      pending.reject(new TinyAsrClientError(message.message, message.stage));
    } else {
      pending.resolve(message);
    }
  }

  private clearLive(): void {
    this.liveActive = false;
    this.liveOnEvents = undefined;
    this.liveOnError = undefined;
  }

  private handleProgress(message: ProgressMessage, pending: PendingRequest): void {
    pending.onProgress?.(message.progress);
  }

  private handleStage(message: ModelStageMessage, pending: PendingRequest): void {
    pending.onStage?.(message.stage);
  }

  private handleFatalError(message: string): void {
    const error = new TinyAsrClientError(message, 'engine');
    const liveError = this.liveOnError;
    this.clearLive();
    this.rejectAll(error);
    this.worker?.terminate();
    this.worker = null;
    this.options.onFatalError?.(message);
    liveError?.(message);
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  private send<T extends WorkerResponse>(
    request: WorkerRequest,
    callbacks: { onProgress?: (progress: DownloadProgress) => void; onStage?: (stage: 'downloading' | 'loading') => void } = {},
    transfer: Transferable[] = [],
  ): Promise<T> {
    const worker = this.ensureWorker();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(request.requestId, {
        resolve: (message) => resolve(message as T),
        reject,
        onProgress: callbacks.onProgress,
        onStage: callbacks.onStage,
      });
      worker.postMessage(request, transfer);
    });
  }

  async init(urls: { relaxedWasmUrl: string; fallbackWasmUrl: string }): Promise<EngineInitInfo> {
    const requestId = ++this.nextRequestId;
    const request: InitRequest = {
      type: 'init',
      requestId,
      relaxedWasmUrl: urls.relaxedWasmUrl,
      fallbackWasmUrl: urls.fallbackWasmUrl,
    };
    const message = await this.send<Extract<WorkerResponse, { type: 'ready' }>>(request);
    return message.info;
  }

  async loadModel(
    request: Omit<LoadModelRequest, 'type' | 'requestId'>,
    callbacks: LoadModelCallbacks = {},
  ): Promise<ModelReadyInfo> {
    const requestId = ++this.nextRequestId;
    const message = await this.send<Extract<WorkerResponse, { type: 'model-ready' }>>(
      { type: 'load-model', requestId, ...request },
      callbacks,
    );
    return message.info;
  }

  async transcribe(
    audio: Float32Array,
    language: string,
    beam: number,
  ): Promise<TranscribeResult> {
    const requestId = ++this.nextRequestId;
    // Copia transferible: el llamador conserva su audio para reproducción o reintentos.
    const payload = audio.slice();
    const request: TranscribeRequest = {
      type: 'transcribe',
      requestId,
      audio: payload,
      language,
      beam,
    };
    const message = await this.send<Extract<WorkerResponse, { type: 'result' }>>(request, {}, [
      payload.buffer,
    ]);
    return {
      text: message.text,
      words: message.words,
      inferenceMs: message.inferenceMs,
      audioDurationSec: message.audioDurationSec,
      language: message.language,
      beam: message.beam,
    };
  }

  // ---------------------------------------------------------------------------
  // Sesión en vivo (streaming)
  // ---------------------------------------------------------------------------

  async startLiveSession(options: LiveSessionOptions): Promise<void> {
    if (this.disposed) {
      throw new Error('El cliente TinyASR ya fue liberado.');
    }
    if (this.liveActive) {
      throw new Error('Ya hay una sesión en vivo activa.');
    }

    const requestId = ++this.nextRequestId;
    this.liveActive = true;
    this.liveOnEvents = options.onEvents;
    this.liveOnError = options.onError;

    try {
      await this.send<Extract<WorkerResponse, { type: 'session-started' }>>({
        type: 'session-start',
        requestId,
        language: options.language,
        beam: options.beam,
      });
    } catch (error) {
      this.clearLive();
      throw error;
    }
  }

  /**
   * Encola un chunk de PCM 16 kHz hacia la sesión activa. No espera respuesta:
   * los eventos llegan por `onEvents` y los errores por `onError`.
   */
  pushLiveAudio(chunk: Float32Array): void {
    if (!this.liveActive || this.disposed) return;
    const payload = chunk.slice();
    const request: SessionPushRequest = {
      type: 'session-push',
      requestId: ++this.nextRequestId,
      audio: payload,
    };
    this.ensureWorker().postMessage(request, [payload.buffer]);
  }

  /** Finaliza la sesión, drena los eventos finales y libera el estado local. */
  async finishLiveSession(): Promise<void> {
    if (!this.liveActive) return;
    const requestId = ++this.nextRequestId;
    try {
      await this.send<Extract<WorkerResponse, { type: 'session-finished' }>>({
        type: 'session-finish',
        requestId,
      });
    } finally {
      this.clearLive();
    }
  }

  /** Descarta la sesión sin finalizarla (error, cancelación o desmontaje). */
  async cancelLiveSession(): Promise<void> {
    if (!this.liveActive) return;
    const requestId = ++this.nextRequestId;
    // Deja de aceptar pushes de inmediato; el Worker libera la sesión al procesar cancel.
    this.clearLive();
    try {
      await this.send<Extract<WorkerResponse, { type: 'session-cancelled' }>>({
        type: 'session-cancel',
        requestId,
      });
    } catch {
      // Cancelación best-effort: si el Worker ya murió, no hay nada que liberar.
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearLive();
    this.rejectAll(new TinyAsrClientError('El motor TinyASR fue liberado.', 'engine'));
    this.worker?.terminate();
    this.worker = null;
  }
}
