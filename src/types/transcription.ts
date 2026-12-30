import type { WerSummary } from './wer';

export interface TimestampedWord {
  text: string;
  /** Segundos desde el inicio del audio. */
  start: number;
  /** Segundos desde el inicio del audio. */
  end: number;
  /** Si es true, la palabra se une a la anterior sin espacio (p. ej. signos). */
  join?: boolean;
}

export interface TranscriptionMetrics {
  audioDurationSec: number;
  /** Fetch + compilación + instanciación del módulo WASM (solo la primera vez). */
  wasmInitMs: number | null;
  /** Descarga y descompresión de modelo + VAD + tinypar. */
  modelFetchMs: number | null;
  /** Tiempo de `tinyasr_load` (construcción del modelo en memoria). */
  modelLoadMs: number | null;
  /** Tiempo de la pasada de transcripción (file_new → file_free). */
  inferenceMs: number;
  /** inferenceMs / (audioDurationSec * 1000). */
  rtf: number | null;
}

export type RecordKind = 'transcription' | 'benchmark';

export type AudioSourceKind = 'recorder' | 'upload';

export interface TranscriptionRecord {
  id: string;
  kind: RecordKind;
  createdAt: string;
  updatedAt: string;
  source: AudioSourceKind;
  fileName?: string;
  language: string;
  beam: number;
  modelId: string;
  /** Texto devuelto por TinyASR; nunca se sobrescribe al editar. */
  originalText: string;
  /** Texto editable por el usuario. Inicialmente igual a originalText. */
  editedText: string;
  words: TimestampedWord[];
  metrics: TranscriptionMetrics;
  /** Campos de benchmark (solo cuando kind === 'benchmark'). */
  name?: string;
  category?: string;
  referenceText?: string;
  wer?: WerSummary | null;
}

export interface TranscribeResult {
  text: string;
  words: TimestampedWord[];
  inferenceMs: number;
  audioDurationSec: number;
  language: string;
  beam: number;
}

export interface CompletedTranscription extends TranscribeResult {
  wasmInitMs: number;
  modelFetchMs: number;
  modelLoadMs: number;
  rtf: number | null;
}
