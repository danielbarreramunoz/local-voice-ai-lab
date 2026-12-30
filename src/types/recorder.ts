export type RecorderPhase =
  | 'idle'
  | 'requesting'
  | 'importing'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'ready'
  | 'error';

export interface RecorderState {
  phase: RecorderPhase;
  /** Último error legible; solo presente en phase === 'error' o como advertencia controlada. */
  error: string | null;
  /** Samples de 16 kHz capturados en la grabación actual. */
  samples: number;
}

export type RecorderEvent =
  | { type: 'REQUEST_START' }
  | { type: 'IMPORT_START' }
  | { type: 'IMPORT_READY'; samples: number }
  | { type: 'RECORDING_STARTED' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'STOP_REQUESTED' }
  | { type: 'STOPPED'; samples: number }
  | { type: 'CHUNK'; samples: number }
  | { type: 'FAIL'; message: string }
  | { type: 'RESET' };

export interface AudioSourceData {
  source: 'recorder' | 'upload';
  /** PCM mono float32 a 16 kHz en [-1, 1]. */
  audio: Float32Array;
  durationSec: number;
  fileName?: string;
  /** WAV 16 kHz reproducible para el elemento <audio>. */
  playbackUrl?: string;
}

export interface MicrophoneDevice {
  deviceId: string;
  label: string;
}
