export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'error';

export type ModelStatus = 'idle' | 'downloading' | 'loading' | 'ready' | 'error';

export type EngineErrorStage = 'engine' | 'model' | 'inference';

export interface DownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  /** 0..100, o null si no se conoce el total. */
  percent: number | null;
}

export interface EngineErrorInfo {
  stage: EngineErrorStage;
  message: string;
}

export interface EngineState {
  engineStatus: EngineStatus;
  modelStatus: ModelStatus;
  apiVersion: number | null;
  wasmVariant: 'relaxed' | 'standard' | null;
  threads: number;
  wasmInitMs: number | null;
  modelFetchMs: number | null;
  modelLoadMs: number | null;
  modelBytes: number | null;
  modelLangs: string[];
  paraEnabled: boolean;
  download: DownloadProgress | null;
  error: EngineErrorInfo | null;
}

export interface EngineInitInfo {
  apiVersion: number;
  wasmVariant: 'relaxed' | 'standard';
  wasmInitMs: number;
  threads: number;
}

export interface ModelReadyInfo {
  modelFetchMs: number;
  modelLoadMs: number;
  modelBytes: number;
  langs: string[];
  paraEnabled: boolean;
}
