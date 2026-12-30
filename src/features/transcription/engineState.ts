import type { DownloadProgress, EngineInitInfo, EngineState, ModelReadyInfo } from '../../types/engine';

export const initialEngineState: EngineState = {
  engineStatus: 'idle',
  modelStatus: 'idle',
  apiVersion: null,
  wasmVariant: null,
  threads: 1,
  wasmInitMs: null,
  modelFetchMs: null,
  modelLoadMs: null,
  modelBytes: null,
  modelLangs: [],
  paraEnabled: false,
  download: null,
  error: null,
};

export type EngineAction =
  | { type: 'ENGINE_INIT_START' }
  | { type: 'ENGINE_READY'; info: EngineInitInfo }
  | { type: 'ENGINE_ERROR'; message: string }
  | { type: 'MODEL_LOAD_START' }
  | { type: 'MODEL_PROGRESS'; progress: DownloadProgress }
  | { type: 'MODEL_LOADING' }
  | { type: 'MODEL_READY'; info: ModelReadyInfo }
  | { type: 'MODEL_ERROR'; message: string }
  | { type: 'INFERENCE_ERROR'; message: string }
  | { type: 'CLEAR_ERROR' };

export function engineReducer(state: EngineState, action: EngineAction): EngineState {
  switch (action.type) {
    case 'ENGINE_INIT_START':
      return {
        ...initialEngineState,
        engineStatus: 'initializing',
      };

    case 'ENGINE_READY':
      if (state.engineStatus !== 'initializing') return state;
      return {
        ...state,
        engineStatus: 'ready',
        apiVersion: action.info.apiVersion,
        wasmVariant: action.info.wasmVariant,
        wasmInitMs: action.info.wasmInitMs,
        threads: action.info.threads,
        error: null,
      };

    case 'ENGINE_ERROR':
      return {
        ...initialEngineState,
        engineStatus: 'error',
        error: { stage: 'engine', message: action.message },
      };

    case 'MODEL_LOAD_START':
      if (state.engineStatus !== 'ready' || state.modelStatus === 'ready') return state;
      return {
        ...state,
        modelStatus: 'downloading',
        download: null,
        error: null,
      };

    case 'MODEL_PROGRESS':
      if (state.engineStatus !== 'ready') return state;
      if (state.modelStatus !== 'downloading' && state.modelStatus !== 'loading') return state;
      return {
        ...state,
        modelStatus: 'downloading',
        download: action.progress,
      };

    case 'MODEL_LOADING':
      if (state.engineStatus !== 'ready') return state;
      return {
        ...state,
        modelStatus: 'loading',
        error: null,
      };

    case 'MODEL_READY':
      if (state.engineStatus !== 'ready') return state;
      return {
        ...state,
        modelStatus: 'ready',
        modelFetchMs: action.info.modelFetchMs,
        modelLoadMs: action.info.modelLoadMs,
        modelBytes: action.info.modelBytes,
        modelLangs: action.info.langs,
        paraEnabled: action.info.paraEnabled,
        download: null,
        error: null,
      };

    case 'MODEL_ERROR':
      return {
        ...state,
        modelStatus: 'error',
        download: null,
        error: { stage: 'model', message: action.message },
      };

    case 'INFERENCE_ERROR':
      return {
        ...state,
        error: { stage: 'inference', message: action.message },
      };

    case 'CLEAR_ERROR':
      return { ...state, error: null };

    default:
      return state;
  }
}

export const ENGINE_STATUS_LABELS = {
  idle: 'Inactivo',
  initializing: 'Inicializando',
  ready: 'Listo',
  error: 'Error',
} as const;

export const MODEL_STATUS_LABELS = {
  idle: 'Sin cargar',
  downloading: 'Descargando',
  loading: 'Cargando en memoria',
  ready: 'Listo',
  error: 'Error',
} as const;
