import type { RecorderEvent, RecorderState } from '../../types/recorder';

export const initialRecorderState: RecorderState = {
  phase: 'idle',
  error: null,
  samples: 0,
};

/**
 * Máquina de estados pura del grabador.
 * Flujo feliz: idle → requesting → recording ⇄ paused → stopping → ready.
 */
export function recorderReducer(state: RecorderState, event: RecorderEvent): RecorderState {
  switch (event.type) {
    case 'REQUEST_START':
      if (state.phase !== 'idle' && state.phase !== 'ready' && state.phase !== 'error') {
        return state;
      }
      return { phase: 'requesting', error: null, samples: 0 };

    case 'IMPORT_START':
      if (state.phase !== 'idle' && state.phase !== 'ready' && state.phase !== 'error') {
        return state;
      }
      return { phase: 'importing', error: null, samples: 0 };

    case 'IMPORT_READY':
      if (state.phase !== 'importing') return state;
      return { phase: 'ready', error: null, samples: Math.max(0, event.samples) };

    case 'RECORDING_STARTED':
      if (state.phase !== 'requesting') return state;
      return { phase: 'recording', error: null, samples: state.samples };

    case 'PAUSE':
      if (state.phase !== 'recording') return state;
      return { ...state, phase: 'paused', error: null };

    case 'RESUME':
      if (state.phase !== 'paused') return state;
      return { ...state, phase: 'recording', error: null };

    case 'STOP_REQUESTED':
      if (state.phase !== 'recording' && state.phase !== 'paused') return state;
      return { ...state, phase: 'stopping', error: null };

    case 'STOPPED':
      if (state.phase !== 'stopping') return state;
      return { phase: 'ready', error: null, samples: Math.max(0, event.samples) };

    case 'CHUNK':
      if (state.phase !== 'recording') return state;
      return { ...state, samples: state.samples + Math.max(0, event.samples) };

    case 'FAIL':
      return {
        phase: 'error',
        error: event.message,
        samples: state.phase === 'stopping' ? state.samples : 0,
      };

    case 'RESET':
      return initialRecorderState;

    default:
      return state;
  }
}

export function canStartRecording(phase: RecorderState['phase']): boolean {
  return phase === 'idle' || phase === 'ready' || phase === 'error';
}

export function isRecorderBusy(phase: RecorderState['phase']): boolean {
  return (
    phase === 'requesting' ||
    phase === 'importing' ||
    phase === 'recording' ||
    phase === 'paused' ||
    phase === 'stopping'
  );
}

export function isRecordingActive(phase: RecorderState['phase']): boolean {
  return phase === 'recording' || phase === 'paused';
}
