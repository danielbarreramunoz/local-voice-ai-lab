import type { NormalizationOptions } from './wer';

export type ModelLanguage = 'es' | 'it' | 'pt';

export interface AppSettings {
  language: ModelLanguage;
  /** Beam width del pase full-context (1 = greedy, 4 = por defecto en TinyASR). */
  beam: number;
  normalization: NormalizationOptions;
  microphoneId: string | null;
  /** Pide autoGainControl al navegador al abrir el micrófono. */
  autoGainControl: boolean;
  /** Aplica pasa-altos + normalización de volumen al PCM antes de TinyASR y del WAV. */
  normalizeVolume: boolean;
}

export const MODEL_LANGUAGES: ReadonlyArray<{ id: ModelLanguage; label: string }> = [
  { id: 'es', label: 'Español (es)' },
  { id: 'it', label: 'Italiano (it)' },
  { id: 'pt', label: 'Portugués (pt)' },
];

export const BEAM_OPTIONS: ReadonlyArray<{ value: number; label: string; hint: string }> = [
  { value: 1, label: '1 · greedy', hint: 'Más rápido, menor precisión' },
  { value: 2, label: '2', hint: 'Intermedio' },
  { value: 4, label: '4 · recomendado', hint: 'Valor por defecto de TinyASR' },
  { value: 6, label: '6', hint: 'Más preciso, más lento' },
];
