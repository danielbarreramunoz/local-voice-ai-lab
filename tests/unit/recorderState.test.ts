import { describe, expect, it } from 'vitest';
import {
  canStartRecording,
  initialRecorderState,
  isRecorderBusy,
  isRecordingActive,
  recorderReducer,
} from '../../src/features/recorder/recorderState';
import type { RecorderState } from '../../src/types/recorder';

function reduceSequence(
  events: Parameters<typeof recorderReducer>[1][],
  initial: RecorderState = initialRecorderState,
): RecorderState {
  return events.reduce(recorderReducer, initial);
}

describe('recorderReducer', () => {
  it('inicia en idle sin error ni samples', () => {
    expect(initialRecorderState).toEqual({ phase: 'idle', error: null, samples: 0 });
    expect(canStartRecording(initialRecorderState.phase)).toBe(true);
    expect(isRecordingActive(initialRecorderState.phase)).toBe(false);
  });

  it('sigue el flujo feliz completo: idle → requesting → recording → ready', () => {
    const state = reduceSequence([
      { type: 'REQUEST_START' },
      { type: 'RECORDING_STARTED' },
      { type: 'CHUNK', samples: 640 },
      { type: 'CHUNK', samples: 640 },
      { type: 'STOP_REQUESTED' },
      { type: 'STOPPED', samples: 1600 },
    ]);

    expect(state).toEqual({ phase: 'ready', error: null, samples: 1600 });
    expect(canStartRecording(state.phase)).toBe(true);
    expect(isRecordingActive(state.phase)).toBe(false);
  });

  it('pausa y reanuda sin contar chunks mientras está en pausa', () => {
    let state = reduceSequence([
      { type: 'REQUEST_START' },
      { type: 'RECORDING_STARTED' },
      { type: 'CHUNK', samples: 640 },
    ]);
    expect(state.phase).toBe('recording');
    expect(state.samples).toBe(640);

    state = recorderReducer(state, { type: 'PAUSE' });
    expect(state.phase).toBe('paused');
    expect(isRecordingActive(state.phase)).toBe(true);
    expect(canStartRecording(state.phase)).toBe(false);

    state = recorderReducer(state, { type: 'CHUNK', samples: 640 });
    expect(state.samples).toBe(640);

    state = recorderReducer(state, { type: 'RESUME' });
    state = recorderReducer(state, { type: 'CHUNK', samples: 320 });
    expect(state.phase).toBe('recording');
    expect(state.samples).toBe(960);
  });

  it('permite detener desde recording y desde paused', () => {
    const fromRecording = reduceSequence([
      { type: 'REQUEST_START' },
      { type: 'RECORDING_STARTED' },
      { type: 'STOP_REQUESTED' },
    ]);
    expect(fromRecording.phase).toBe('stopping');

    const fromPaused = reduceSequence([
      { type: 'REQUEST_START' },
      { type: 'RECORDING_STARTED' },
      { type: 'PAUSE' },
      { type: 'STOP_REQUESTED' },
      { type: 'STOPPED', samples: 800 },
    ]);
    expect(fromPaused.phase).toBe('ready');
    expect(fromPaused.samples).toBe(800);
  });

  it('ignora eventos fuera de orden sin corromper el estado', () => {
    const idle = initialRecorderState;
    expect(recorderReducer(idle, { type: 'RECORDING_STARTED' })).toBe(idle);
    expect(recorderReducer(idle, { type: 'PAUSE' })).toBe(idle);
    expect(recorderReducer(idle, { type: 'RESUME' })).toBe(idle);
    expect(recorderReducer(idle, { type: 'STOP_REQUESTED' })).toBe(idle);
    expect(recorderReducer(idle, { type: 'STOPPED', samples: 100 })).toBe(idle);
    expect(recorderReducer(idle, { type: 'CHUNK', samples: 100 })).toBe(idle);

    const recording = reduceSequence([{ type: 'REQUEST_START' }, { type: 'RECORDING_STARTED' }]);
    expect(recorderReducer(recording, { type: 'REQUEST_START' })).toBe(recording);
    expect(recorderReducer(recording, { type: 'RECORDING_STARTED' })).toBe(recording);
    expect(recorderReducer(recording, { type: 'RESUME' })).toBe(recording);
    expect(recorderReducer(recording, { type: 'STOPPED', samples: 100 })).toBe(recording);
  });

  it('pasa a error si falla la solicitud de micrófono y permite reintentar', () => {
    const failed = reduceSequence([
      { type: 'REQUEST_START' },
      { type: 'FAIL', message: 'Permiso denegado' },
    ]);
    expect(failed).toEqual({ phase: 'error', error: 'Permiso denegado', samples: 0 });
    expect(canStartRecording(failed.phase)).toBe(true);

    const retried = recorderReducer(failed, { type: 'REQUEST_START' });
    expect(retried).toEqual({ phase: 'requesting', error: null, samples: 0 });
  });

  it('conserva los samples si falla durante stopping', () => {
    const stopping = reduceSequence([
      { type: 'REQUEST_START' },
      { type: 'RECORDING_STARTED' },
      { type: 'CHUNK', samples: 960 },
      { type: 'STOP_REQUESTED' },
    ]);
    const failed = recorderReducer(stopping, { type: 'FAIL', message: 'fallo al cerrar' });
    expect(failed.phase).toBe('error');
    expect(failed.samples).toBe(960);
  });

  it('RESET vuelve siempre al estado inicial', () => {
    const recording = reduceSequence([
      { type: 'REQUEST_START' },
      { type: 'RECORDING_STARTED' },
      { type: 'CHUNK', samples: 640 },
    ]);
    expect(recorderReducer(recording, { type: 'RESET' })).toEqual(initialRecorderState);
    expect(recorderReducer({ phase: 'error', error: 'x', samples: 10 }, { type: 'RESET' })).toEqual(
      initialRecorderState,
    );
  });

  it('permite iniciar una nueva grabación desde ready', () => {
    const ready = reduceSequence([
      { type: 'REQUEST_START' },
      { type: 'RECORDING_STARTED' },
      { type: 'STOP_REQUESTED' },
      { type: 'STOPPED', samples: 640 },
    ]);
    const restarted = recorderReducer(ready, { type: 'REQUEST_START' });
    expect(restarted).toEqual({ phase: 'requesting', error: null, samples: 0 });
  });

  it('importa un archivo: idle → importing → ready, sin pasar por recording', () => {
    const importing = recorderReducer(initialRecorderState, { type: 'IMPORT_START' });
    expect(importing).toEqual({ phase: 'importing', error: null, samples: 0 });
    expect(canStartRecording(importing.phase)).toBe(false);
    expect(isRecordingActive(importing.phase)).toBe(false);
    expect(isRecorderBusy(importing.phase)).toBe(true);

    // Eventos de captura no aplican mientras se decodifica un archivo.
    expect(recorderReducer(importing, { type: 'REQUEST_START' })).toBe(importing);
    expect(recorderReducer(importing, { type: 'RECORDING_STARTED' })).toBe(importing);
    expect(recorderReducer(importing, { type: 'CHUNK', samples: 640 })).toBe(importing);

    const ready = recorderReducer(importing, { type: 'IMPORT_READY', samples: 68320 });
    expect(ready).toEqual({ phase: 'ready', error: null, samples: 68320 });
    expect(canStartRecording(ready.phase)).toBe(true);
    expect(isRecorderBusy(ready.phase)).toBe(false);
  });

  it('importar también se permite desde ready y error; un archivo inválido pasa a error', () => {
    const ready = { phase: 'ready' as const, error: null, samples: 640 };
    expect(recorderReducer(ready, { type: 'IMPORT_START' }).phase).toBe('importing');

    const importing = recorderReducer(initialRecorderState, { type: 'IMPORT_START' });
    const failed = recorderReducer(importing, {
      type: 'FAIL',
      message: 'No se pudo decodificar el audio',
    });
    expect(failed).toEqual({
      phase: 'error',
      error: 'No se pudo decodificar el audio',
      samples: 0,
    });
    expect(canStartRecording(failed.phase)).toBe(true);
  });

  it('IMPORT_READY fuera de importing es no-op', () => {
    expect(recorderReducer(initialRecorderState, { type: 'IMPORT_READY', samples: 100 })).toBe(
      initialRecorderState,
    );
    const recording = reduceSequence([{ type: 'REQUEST_START' }, { type: 'RECORDING_STARTED' }]);
    expect(recorderReducer(recording, { type: 'IMPORT_READY', samples: 100 })).toBe(recording);
  });

  it('isRecorderBusy cubre solicitud, importación, captura y detención', () => {
    expect(isRecorderBusy('idle')).toBe(false);
    expect(isRecorderBusy('ready')).toBe(false);
    expect(isRecorderBusy('error')).toBe(false);
    expect(isRecorderBusy('requesting')).toBe(true);
    expect(isRecorderBusy('importing')).toBe(true);
    expect(isRecorderBusy('recording')).toBe(true);
    expect(isRecorderBusy('paused')).toBe(true);
    expect(isRecorderBusy('stopping')).toBe(true);
  });
});
