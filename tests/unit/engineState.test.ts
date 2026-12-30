import { describe, expect, it } from 'vitest';
import {
  ENGINE_STATUS_LABELS,
  MODEL_STATUS_LABELS,
  engineReducer,
  initialEngineState,
  type EngineAction,
} from '../../src/features/transcription/engineState';
import type { EngineState } from '../../src/types/engine';

const initInfo = {
  apiVersion: 10,
  wasmVariant: 'relaxed' as const,
  wasmInitMs: 42.5,
  threads: 1,
};

const modelInfo = {
  modelFetchMs: 320,
  modelLoadMs: 150,
  modelBytes: 36_923_569,
  langs: ['en', 'es', 'it', 'pt'],
  paraEnabled: true,
};

function readyEngine(): EngineState {
  const initializing = engineReducer(initialEngineState, { type: 'ENGINE_INIT_START' });
  return engineReducer(initializing, { type: 'ENGINE_READY', info: initInfo });
}

describe('engineReducer', () => {
  it('inicia inactivo, sin modelo y sin error', () => {
    expect(initialEngineState).toMatchObject({
      engineStatus: 'idle',
      modelStatus: 'idle',
      apiVersion: null,
      threads: 1,
      error: null,
    });
    expect(ENGINE_STATUS_LABELS.idle).toBe('Inactivo');
    expect(MODEL_STATUS_LABELS.idle).toBe('Sin cargar');
  });

  it('inicializa el motor: idle → initializing → ready', () => {
    let state = engineReducer(initialEngineState, { type: 'ENGINE_INIT_START' });
    expect(state.engineStatus).toBe('initializing');
    expect(state.error).toBeNull();

    state = engineReducer(state, { type: 'ENGINE_READY', info: initInfo });
    expect(state).toMatchObject({
      engineStatus: 'ready',
      apiVersion: 10,
      wasmVariant: 'relaxed',
      wasmInitMs: 42.5,
      threads: 1,
      modelStatus: 'idle',
    });
  });

  it('ignora ENGINE_READY si no estaba inicializando', () => {
    expect(engineReducer(initialEngineState, { type: 'ENGINE_READY', info: initInfo })).toBe(
      initialEngineState,
    );
    const ready = readyEngine();
    expect(engineReducer(ready, { type: 'ENGINE_READY', info: initInfo })).toBe(ready);
  });

  it('registra error de inicialización y resetea el estado', () => {
    const initializing = engineReducer(initialEngineState, { type: 'ENGINE_INIT_START' });
    const failed = engineReducer(initializing, {
      type: 'ENGINE_ERROR',
      message: 'WASM no soportado',
    });
    expect(failed.engineStatus).toBe('error');
    expect(failed.modelStatus).toBe('idle');
    expect(failed.apiVersion).toBeNull();
    expect(failed.error).toEqual({ stage: 'engine', message: 'WASM no soportado' });
    expect(ENGINE_STATUS_LABELS[failed.engineStatus]).toBe('Error');
  });

  it('no permite cargar el modelo si el motor no está listo', () => {
    const action: EngineAction = { type: 'MODEL_LOAD_START' };
    expect(engineReducer(initialEngineState, action)).toBe(initialEngineState);
    expect(engineReducer(initialEngineState, { type: 'MODEL_LOADING' })).toBe(initialEngineState);
    expect(engineReducer(initialEngineState, { type: 'MODEL_READY', info: modelInfo })).toBe(
      initialEngineState,
    );
  });

  it('sigue la carga del modelo con progreso: ready → downloading → loading → ready', () => {
    let state = readyEngine();
    state = engineReducer(state, { type: 'MODEL_LOAD_START' });
    expect(state.modelStatus).toBe('downloading');
    expect(state.download).toBeNull();

    state = engineReducer(state, {
      type: 'MODEL_PROGRESS',
      progress: { loadedBytes: 16_000_000, totalBytes: 32_000_000, percent: 50 },
    });
    expect(state.modelStatus).toBe('downloading');
    expect(state.download?.percent).toBe(50);

    state = engineReducer(state, { type: 'MODEL_LOADING' });
    expect(state.modelStatus).toBe('loading');
    expect(state.download?.percent).toBe(50);

    state = engineReducer(state, { type: 'MODEL_READY', info: modelInfo });
    expect(state.modelStatus).toBe('ready');
    expect(state.download).toBeNull();
    expect(state.error).toBeNull();
    expect(state).toMatchObject({
      modelFetchMs: 320,
      modelLoadMs: 150,
      modelBytes: 36_923_569,
      modelLangs: ['en', 'es', 'it', 'pt'],
      paraEnabled: true,
    });
    expect(MODEL_STATUS_LABELS[state.modelStatus]).toBe('Listo');
  });

  it('ignora progreso cuando el modelo no se está cargando', () => {
    const ready = readyEngine();
    const action: EngineAction = {
      type: 'MODEL_PROGRESS',
      progress: { loadedBytes: 10, totalBytes: 100, percent: 10 },
    };
    expect(engineReducer(ready, action)).toBe(ready);
  });

  it('registra error de modelo y permite reintentar', () => {
    let state = engineReducer(readyEngine(), { type: 'MODEL_LOAD_START' });
    state = engineReducer(state, {
      type: 'MODEL_PROGRESS',
      progress: { loadedBytes: 10, totalBytes: 100, percent: 10 },
    });
    state = engineReducer(state, { type: 'MODEL_ERROR', message: 'HTTP 404' });
    expect(state.engineStatus).toBe('ready');
    expect(state.modelStatus).toBe('error');
    expect(state.download).toBeNull();
    expect(state.error).toEqual({ stage: 'model', message: 'HTTP 404' });

    const retry = engineReducer(state, { type: 'MODEL_LOAD_START' });
    expect(retry.modelStatus).toBe('downloading');
    expect(retry.error).toBeNull();
  });

  it('MODEL_LOAD_START es no-op si el modelo ya está listo', () => {
    let state = engineReducer(readyEngine(), { type: 'MODEL_LOAD_START' });
    state = engineReducer(state, { type: 'MODEL_READY', info: modelInfo });
    const ready = state;
    expect(engineReducer(ready, { type: 'MODEL_LOAD_START' })).toBe(ready);
  });

  it('un error de inferencia no cambia los estados del motor ni del modelo', () => {
    let state = engineReducer(readyEngine(), { type: 'MODEL_LOAD_START' });
    state = engineReducer(state, { type: 'MODEL_READY', info: modelInfo });
    const failed = engineReducer(state, {
      type: 'INFERENCE_ERROR',
      message: 'audio vacío',
    });
    expect(failed.engineStatus).toBe('ready');
    expect(failed.modelStatus).toBe('ready');
    expect(failed.error).toEqual({ stage: 'inference', message: 'audio vacío' });

    const cleared = engineReducer(failed, { type: 'CLEAR_ERROR' });
    expect(cleared.error).toBeNull();
    expect(cleared.engineStatus).toBe('ready');
  });

  it('reinitializar el motor limpia el modelo y sus métricas', () => {
    let state = engineReducer(readyEngine(), { type: 'MODEL_LOAD_START' });
    state = engineReducer(state, { type: 'MODEL_READY', info: modelInfo });
    const restarted = engineReducer(state, { type: 'ENGINE_INIT_START' });
    expect(restarted).toEqual({ ...initialEngineState, engineStatus: 'initializing' });
  });
});
