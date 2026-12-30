export interface NormalizationOptions {
  lowercase: boolean;
  removePunctuation: boolean;
  collapseWhitespace: boolean;
  removeAccents: boolean;
}

export type WerOperationType = 'correct' | 'substitution' | 'deletion' | 'insertion';

export interface WerOperation {
  type: WerOperationType;
  ref?: string;
  hyp?: string;
  refIndex?: number;
  hypIndex?: number;
}

/**
 * Resumen serializable de WER. `wer` es `null` cuando la referencia no tiene
 * palabras (la métrica no está definida, N = 0).
 */
export interface WerSummary {
  wer: number | null;
  substitutions: number;
  deletions: number;
  insertions: number;
  errorCount: number;
  referenceWords: number;
  hypothesisWords: number;
  referenceNormalized: string;
  hypothesisNormalized: string;
  normalization: NormalizationOptions;
}

export interface WerResult extends WerSummary {
  operations: WerOperation[];
}
