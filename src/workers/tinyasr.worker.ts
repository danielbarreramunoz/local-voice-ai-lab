/// <reference lib="webworker" />
/**
 * Worker de inferencia TinyASR.
 *
 * - Instancia el WASM oficial (single-thread) fuera del hilo de UI.
 * - Descarga y descomprime modelo, Silero VAD y tinypar.
 * - Serializa las peticiones: la ABI de TinyASR no es concurrente sobre la
 *   misma instancia WebAssembly.
 */
import {
  TinyAsrWasmEngine,
  fetchBytes,
  fetchBytesWithProgress,
  loadTinyAsrWasm,
  maybeGunzip,
} from '../infrastructure/tinyasr/tinyasrWasm';
import type {
  LoadModelRequest,
  SessionCancelRequest,
  SessionFinishRequest,
  SessionPushRequest,
  SessionStartRequest,
  TranscribeRequest,
  WorkerRequest,
  WorkerResponse,
} from '../infrastructure/tinyasr/tinyasrProtocol';
import type { EngineErrorStage } from '../types/engine';

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

let engine: TinyAsrWasmEngine | null = null;
let initInfo: { apiVersion: number; wasmVariant: 'relaxed' | 'standard'; wasmInitMs: number } | null =
  null;
let queue: Promise<void> = Promise.resolve();

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function handleInit(request: Extract<WorkerRequest, { type: 'init' }>): Promise<void> {
  if (engine && initInfo) {
    scope.postMessage({
      type: 'ready',
      requestId: request.requestId,
      info: { ...initInfo, threads: 1 },
    });
    return;
  }

  const wasm = await loadTinyAsrWasm(request.relaxedWasmUrl, request.fallbackWasmUrl);
  engine = new TinyAsrWasmEngine(wasm);
  initInfo = {
    apiVersion: wasm.apiVersion,
    wasmVariant: wasm.variant,
    wasmInitMs: wasm.wasmInitMs,
  };
  scope.postMessage({
    type: 'ready',
    requestId: request.requestId,
    info: { ...initInfo, threads: 1 },
  });
}

async function handleLoadModel(request: LoadModelRequest): Promise<void> {
  if (!engine) {
    throw new Error('El motor TinyASR no está inicializado.');
  }

  const startedAt = performance.now();

  const vadPromise = fetchBytes(request.vadUrl)
    .then((buffer) => maybeGunzip(buffer))
    .catch((error: unknown) => {
      throw new Error(`No se pudo cargar Silero VAD: ${errorMessage(error)}`);
    });

  const paraPromise = request.paraUrl
    ? fetchBytes(request.paraUrl)
        .then((buffer) => maybeGunzip(buffer))
        .catch(() => null)
    : Promise.resolve(null);

  const modelPromise = fetchBytesWithProgress(request.modelUrl, {
    expectedBytes: request.expectedModelBytes,
    onProgress: (loadedBytes, totalBytes) => {
      const total = totalBytes > 0 ? totalBytes : request.expectedModelBytes;
      const percent = total > 0 ? Math.min(99, Math.round((loadedBytes / total) * 100)) : null;
      scope.postMessage({
        type: 'progress',
        requestId: request.requestId,
        progress: { loadedBytes, totalBytes: total, percent },
      });
    },
  })
    .then((buffer) => maybeGunzip(buffer))
    .catch((error: unknown) => {
      throw new Error(`No se pudo cargar el modelo TinyASR: ${errorMessage(error)}`);
    });

  const [vadBuffer, paraBuffer, modelBuffer] = await Promise.all([
    vadPromise,
    paraPromise,
    modelPromise,
  ]);

  const modelFetchMs = performance.now() - startedAt;

  scope.postMessage({
    type: 'model-stage',
    requestId: request.requestId,
    stage: 'loading',
  });

  const loadStartedAt = performance.now();
  const loaded = engine.loadModel(
    new Uint8Array(modelBuffer),
    new Uint8Array(vadBuffer),
    paraBuffer ? new Uint8Array(paraBuffer) : null,
  );
  const modelLoadMs = performance.now() - loadStartedAt;

  scope.postMessage({
    type: 'model-ready',
    requestId: request.requestId,
    info: {
      modelFetchMs,
      modelLoadMs,
      modelBytes: loaded.modelBytes,
      langs: loaded.langs,
      paraEnabled: loaded.paraEnabled,
    },
  });
}

async function handleTranscribe(request: TranscribeRequest): Promise<void> {
  if (!engine) {
    throw new Error('El motor TinyASR no está inicializado.');
  }

  const result = engine.transcribe(request.audio, request.language, request.beam);
  scope.postMessage({
    type: 'result',
    requestId: request.requestId,
    text: result.text,
    words: result.words,
    inferenceMs: result.inferenceMs,
    audioDurationSec: request.audio.length / 16000,
    language: request.language,
    beam: request.beam,
  });
}

// ---------------------------------------------------------------------------
// Streaming: sesión en vivo (texto parcial + commits + end-of-turn)
// ---------------------------------------------------------------------------

async function handleSessionStart(request: SessionStartRequest): Promise<void> {
  if (!engine) {
    throw new Error('El motor TinyASR no está inicializado.');
  }
  engine.startLiveSession(request.language, request.beam);
  scope.postMessage({ type: 'session-started', requestId: request.requestId });
}

async function handleSessionPush(request: SessionPushRequest): Promise<void> {
  if (!engine) {
    throw new Error('El motor TinyASR no está inicializado.');
  }
  let events;
  try {
    events = engine.pushLiveAudio(request.audio);
  } catch (error) {
    // Ante un fallo de la sesión, liberarla para que el siguiente intento empiece limpio.
    engine.cancelLiveSession();
    throw error;
  }
  if (events.length > 0) {
    scope.postMessage({ type: 'session-events', events });
  }
}

async function handleSessionFinish(request: SessionFinishRequest): Promise<void> {
  if (!engine) {
    throw new Error('El motor TinyASR no está inicializado.');
  }
  let events;
  try {
    events = engine.finishLiveSession();
  } catch (error) {
    engine.cancelLiveSession();
    throw error;
  }
  if (events.length > 0) {
    scope.postMessage({ type: 'session-events', events });
  }
  scope.postMessage({ type: 'session-finished', requestId: request.requestId });
}

async function handleSessionCancel(request: SessionCancelRequest): Promise<void> {
  engine?.cancelLiveSession();
  scope.postMessage({ type: 'session-cancelled', requestId: request.requestId });
}

function stageFor(request: WorkerRequest): EngineErrorStage {
  if (request.type === 'init') return 'engine';
  if (request.type === 'load-model') return 'model';
  return 'inference';
}

async function handleRequest(request: WorkerRequest): Promise<void> {
  try {
    if (request.type === 'init') {
      await handleInit(request);
    } else if (request.type === 'load-model') {
      await handleLoadModel(request);
    } else if (request.type === 'transcribe') {
      await handleTranscribe(request);
    } else if (request.type === 'session-start') {
      await handleSessionStart(request);
    } else if (request.type === 'session-push') {
      await handleSessionPush(request);
    } else if (request.type === 'session-finish') {
      await handleSessionFinish(request);
    } else {
      await handleSessionCancel(request);
    }
  } catch (error) {
    scope.postMessage({
      type: 'error',
      requestId: request.requestId,
      stage: stageFor(request),
      message: errorMessage(error),
    });
  }
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  queue = queue.then(() => handleRequest(request));
};
