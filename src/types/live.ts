import type { TimestampedWord } from './transcription';

/** Eventos JSON que devuelve la API de sesión en vivo de TinyASR (API v10). */
export type LiveEvent =
  | { type: 'commit'; words: TimestampedWord[] }
  | { type: 'replace'; words: TimestampedWord[] }
  | { type: 'partial'; open: TimestampedWord[]; tail: TimestampedWord[] }
  | { type: 'eou'; at: number; p: number };

export interface LiveTranscriptState {
  /** Palabras ya consolidadas por eventos commit/replace. */
  committed: TimestampedWord[];
  /** Palabras abiertas del turno actual (texto parcial reemplazable). */
  open: TimestampedWord[];
  /** Cola parcial de baja confianza. */
  tail: TimestampedWord[];
  /** Último evento end-of-turn detectado por TinyASR. */
  eou: { at: number; p: number } | null;
}

export type LivePhase = 'idle' | 'starting' | 'streaming' | 'paused' | 'finishing' | 'error';
