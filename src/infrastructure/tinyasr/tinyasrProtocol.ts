import type { DownloadProgress, EngineErrorStage, EngineInitInfo, ModelReadyInfo } from '../../types/engine';
import type { LiveEvent } from '../../types/live';
import type { TimestampedWord } from '../../types/transcription';

export interface InitRequest {
  type: 'init';
  requestId: number;
  relaxedWasmUrl: string;
  fallbackWasmUrl: string;
}

export interface LoadModelRequest {
  type: 'load-model';
  requestId: number;
  modelUrl: string;
  vadUrl: string;
  paraUrl: string | null;
  expectedModelBytes: number;
}

export interface TranscribeRequest {
  type: 'transcribe';
  requestId: number;
  audio: Float32Array;
  language: string;
  beam: number;
}

export interface SessionStartRequest {
  type: 'session-start';
  requestId: number;
  language: string;
  beam: number;
}

/** Push de audio en streaming. No tiene respuesta de éxito; un fallo llega como ErrorMessage. */
export interface SessionPushRequest {
  type: 'session-push';
  requestId: number;
  audio: Float32Array;
}

export interface SessionFinishRequest {
  type: 'session-finish';
  requestId: number;
}

export interface SessionCancelRequest {
  type: 'session-cancel';
  requestId: number;
}

export type WorkerRequest =
  | InitRequest
  | LoadModelRequest
  | TranscribeRequest
  | SessionStartRequest
  | SessionPushRequest
  | SessionFinishRequest
  | SessionCancelRequest;

export interface ReadyMessage {
  type: 'ready';
  requestId: number;
  info: EngineInitInfo;
}

export interface ProgressMessage {
  type: 'progress';
  requestId: number;
  progress: DownloadProgress;
}

export interface ModelStageMessage {
  type: 'model-stage';
  requestId: number;
  stage: 'downloading' | 'loading';
}

export interface ModelReadyMessage {
  type: 'model-ready';
  requestId: number;
  info: ModelReadyInfo;
}

export interface ResultMessage {
  type: 'result';
  requestId: number;
  text: string;
  words: TimestampedWord[];
  inferenceMs: number;
  audioDurationSec: number;
  language: string;
  beam: number;
}

export interface ErrorMessage {
  type: 'error';
  requestId: number;
  stage: EngineErrorStage;
  message: string;
}

export interface SessionStartedMessage {
  type: 'session-started';
  requestId: number;
}

/** Lote de eventos de la sesión en vivo (sin requestId: pertenece a la sesión activa). */
export interface SessionEventsMessage {
  type: 'session-events';
  events: LiveEvent[];
}

export interface SessionFinishedMessage {
  type: 'session-finished';
  requestId: number;
}

export interface SessionCancelledMessage {
  type: 'session-cancelled';
  requestId: number;
}

export type WorkerResponse =
  | ReadyMessage
  | ProgressMessage
  | ModelStageMessage
  | ModelReadyMessage
  | ResultMessage
  | ErrorMessage
  | SessionStartedMessage
  | SessionEventsMessage
  | SessionFinishedMessage
  | SessionCancelledMessage;
