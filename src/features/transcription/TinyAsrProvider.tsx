import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import { computeRtf } from '../../lib/metrics';
import {
  TINYASR_ASSETS,
  TINYASR_MODEL,
  resolveAssetUrl,
} from '../../infrastructure/tinyasr/tinyasrAssets';
import { TinyAsrClient } from '../../infrastructure/tinyasr/tinyasrClient';
import type { LiveEvent } from '../../types/live';
import type {
  CompletedTranscription,
  TranscribeResult,
} from '../../types/transcription';
import type {
  DownloadProgress,
  EngineInitInfo,
  EngineState,
  ModelReadyInfo,
} from '../../types/engine';
import { useSettings } from '../settings/SettingsProvider';
import {
  engineReducer,
  initialEngineState,
  type EngineAction,
} from './engineState';

const BASE_URL = import.meta.env.BASE_URL;

const ASSET_URLS = {
  relaxedWasmUrl: resolveAssetUrl(BASE_URL, TINYASR_ASSETS.wasmRelaxed),
  fallbackWasmUrl: resolveAssetUrl(BASE_URL, TINYASR_ASSETS.wasmStandard),
  modelUrl: resolveAssetUrl(BASE_URL, TINYASR_ASSETS.model),
  vadUrl: resolveAssetUrl(BASE_URL, TINYASR_ASSETS.vad),
  paraUrl: resolveAssetUrl(BASE_URL, TINYASR_ASSETS.para),
} as const;

export interface LiveSessionCallbacks {
  onEvents: (events: LiveEvent[]) => void;
  onError: (message: string) => void;
}

interface TinyAsrContextValue {
  state: EngineState;
  initEngine: () => Promise<EngineInitInfo>;
  loadModel: () => Promise<ModelReadyInfo>;
  transcribe: (
    audio: Float32Array,
    overrides?: { language?: string; beam?: number },
  ) => Promise<CompletedTranscription>;
  /** Abre una sesión de streaming TinyASR (carga motor/modelo si hace falta). */
  startLiveSession: (callbacks: LiveSessionCallbacks) => Promise<void>;
  /** Encola un chunk PCM 16 kHz a la sesión en vivo activa. */
  pushLiveAudio: (chunk: Float32Array) => void;
  /** Finaliza la sesión, entrega los eventos finales por onEvents y libera recursos. */
  finishLiveSession: () => Promise<void>;
  /** Descarta la sesión en vivo sin finalizarla. */
  cancelLiveSession: () => Promise<void>;
  clearError: () => void;
}

const TinyAsrContext = createContext<TinyAsrContextValue | null>(null);

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function TinyAsrProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(engineReducer, initialEngineState);
  const { settings } = useSettings();

  const languageRef = useRef(settings.language);
  const beamRef = useRef(settings.beam);
  useEffect(() => {
    languageRef.current = settings.language;
    beamRef.current = settings.beam;
  }, [settings.language, settings.beam]);

  const clientRef = useRef<TinyAsrClient | null>(null);
  const initInfoRef = useRef<EngineInitInfo | null>(null);
  const modelInfoRef = useRef<ModelReadyInfo | null>(null);
  const initPromiseRef = useRef<Promise<EngineInitInfo> | null>(null);
  const modelPromiseRef = useRef<Promise<ModelReadyInfo> | null>(null);
  const mountedRef = useRef(true);

  const dispatchIfMounted = useCallback((action: EngineAction): void => {
    if (mountedRef.current) dispatch(action);
  }, []);

  const getClient = useCallback((): TinyAsrClient => {
    if (clientRef.current) return clientRef.current;

    const client = new TinyAsrClient({
      onFatalError: (message: string) => {
        initInfoRef.current = null;
        modelInfoRef.current = null;
        initPromiseRef.current = null;
        modelPromiseRef.current = null;
        clientRef.current = null;
        dispatchIfMounted({
          type: 'ENGINE_ERROR',
          message: `El Worker de TinyASR falló: ${message}`,
        });
      },
    });
    clientRef.current = client;
    return client;
  }, [dispatchIfMounted]);

  const initEngine = useCallback((): Promise<EngineInitInfo> => {
    if (initInfoRef.current) return Promise.resolve(initInfoRef.current);
    if (initPromiseRef.current) return initPromiseRef.current;

    dispatchIfMounted({ type: 'ENGINE_INIT_START' });

    const promise = (async (): Promise<EngineInitInfo> => {
      try {
        const client = getClient();
        const info = await client.init({
          relaxedWasmUrl: ASSET_URLS.relaxedWasmUrl,
          fallbackWasmUrl: ASSET_URLS.fallbackWasmUrl,
        });
        initInfoRef.current = info;
        dispatchIfMounted({ type: 'ENGINE_READY', info });
        return info;
      } catch (error) {
        initInfoRef.current = null;
        dispatchIfMounted({ type: 'ENGINE_ERROR', message: toMessage(error) });
        throw error;
      } finally {
        initPromiseRef.current = null;
      }
    })();

    initPromiseRef.current = promise;
    return promise;
  }, [dispatchIfMounted, getClient]);

  const loadModel = useCallback((): Promise<ModelReadyInfo> => {
    if (modelInfoRef.current) return Promise.resolve(modelInfoRef.current);
    if (modelPromiseRef.current) return modelPromiseRef.current;

    const promise = (async (): Promise<ModelReadyInfo> => {
      await initEngine();
      dispatchIfMounted({ type: 'MODEL_LOAD_START' });

      try {
        const client = getClient();
        const info = await client.loadModel(
          {
            modelUrl: ASSET_URLS.modelUrl,
            vadUrl: ASSET_URLS.vadUrl,
            paraUrl: ASSET_URLS.paraUrl,
            expectedModelBytes: TINYASR_MODEL.expectedBytes,
          },
          {
            onProgress: (progress: DownloadProgress) => {
              dispatchIfMounted({ type: 'MODEL_PROGRESS', progress });
            },
            onStage: (stage) => {
              if (stage === 'loading') dispatchIfMounted({ type: 'MODEL_LOADING' });
            },
          },
        );
        modelInfoRef.current = info;
        dispatchIfMounted({ type: 'MODEL_READY', info });
        return info;
      } catch (error) {
        modelInfoRef.current = null;
        dispatchIfMounted({ type: 'MODEL_ERROR', message: toMessage(error) });
        throw error;
      } finally {
        modelPromiseRef.current = null;
      }
    })();

    modelPromiseRef.current = promise;
    return promise;
  }, [dispatchIfMounted, getClient, initEngine]);

  const transcribe = useCallback(
    async (
      audio: Float32Array,
      overrides: { language?: string; beam?: number } = {},
    ): Promise<CompletedTranscription> => {
      if (audio.length === 0) {
        const error = new Error('El audio está vacío; no hay nada que transcribir.');
        dispatchIfMounted({ type: 'INFERENCE_ERROR', message: error.message });
        throw error;
      }

      // Los errores de inicialización/modelo se registran en su propia etapa.
      await initEngine();
      await loadModel();

      let result: TranscribeResult;
      try {
        const client = getClient();
        result = await client.transcribe(
          audio,
          overrides.language ?? languageRef.current,
          overrides.beam ?? beamRef.current,
        );
      } catch (error) {
        dispatchIfMounted({ type: 'INFERENCE_ERROR', message: toMessage(error) });
        throw error;
      }

      const initInfo = initInfoRef.current;
      const modelInfo = modelInfoRef.current;

      return {
        ...result,
        wasmInitMs: initInfo?.wasmInitMs ?? 0,
        modelFetchMs: modelInfo?.modelFetchMs ?? 0,
        modelLoadMs: modelInfo?.modelLoadMs ?? 0,
        rtf: computeRtf(result.inferenceMs, result.audioDurationSec),
      };
    },
    [dispatchIfMounted, getClient, initEngine, loadModel],
  );

  const startLiveSession = useCallback(
    async (callbacks: LiveSessionCallbacks): Promise<void> => {
      // initEngine/loadModel registran sus propios errores de etapa.
      await initEngine();
      await loadModel();

      try {
        const client = getClient();
        await client.startLiveSession({
          language: languageRef.current,
          beam: beamRef.current,
          onEvents: callbacks.onEvents,
          onError: (message: string) => {
            dispatchIfMounted({ type: 'INFERENCE_ERROR', message });
            callbacks.onError(message);
          },
        });
      } catch (error) {
        dispatchIfMounted({ type: 'INFERENCE_ERROR', message: toMessage(error) });
        throw error;
      }
    },
    [dispatchIfMounted, getClient, initEngine, loadModel],
  );

  const pushLiveAudio = useCallback((chunk: Float32Array): void => {
    clientRef.current?.pushLiveAudio(chunk);
  }, []);

  const finishLiveSession = useCallback(async (): Promise<void> => {
    try {
      await getClient().finishLiveSession();
    } catch (error) {
      dispatchIfMounted({ type: 'INFERENCE_ERROR', message: toMessage(error) });
      throw error;
    }
  }, [dispatchIfMounted, getClient]);

  const cancelLiveSession = useCallback(async (): Promise<void> => {
    try {
      await clientRef.current?.cancelLiveSession();
    } catch {
      // Cancelación best-effort; el Worker se libera al desmontar o reiniciar.
    }
  }, []);

  const clearError = useCallback((): void => {
    dispatchIfMounted({ type: 'CLEAR_ERROR' });
  }, [dispatchIfMounted]);

  useEffect(() => {
    mountedRef.current = true;
    void initEngine().catch(() => undefined);

    return () => {
      mountedRef.current = false;
      initInfoRef.current = null;
      modelInfoRef.current = null;
      initPromiseRef.current = null;
      modelPromiseRef.current = null;
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, [initEngine]);

  const value = useMemo<TinyAsrContextValue>(
    () => ({
      state,
      initEngine,
      loadModel,
      transcribe,
      startLiveSession,
      pushLiveAudio,
      finishLiveSession,
      cancelLiveSession,
      clearError,
    }),
    [
      state,
      initEngine,
      loadModel,
      transcribe,
      startLiveSession,
      pushLiveAudio,
      finishLiveSession,
      cancelLiveSession,
      clearError,
    ],
  );

  return <TinyAsrContext.Provider value={value}>{children}</TinyAsrContext.Provider>;
}

export function useTinyAsr(): TinyAsrContextValue {
  const context = useContext(TinyAsrContext);
  if (!context) {
    throw new Error('useTinyAsr debe usarse dentro de <TinyAsrProvider>.');
  }
  return context;
}
