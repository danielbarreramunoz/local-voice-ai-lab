import type {
  NormalizationOptions,
  WerOperation,
  WerResult,
  WerSummary,
} from '../types/wer';

export const DEFAULT_NORMALIZATION: NormalizationOptions = {
  lowercase: true,
  removePunctuation: true,
  collapseWhitespace: true,
  removeAccents: true,
};

/**
 * Normaliza texto para evaluación WER.
 *
 * Los espacios (y cualquier whitespace) son siempre separadores de palabras;
 * `collapseWhitespace` controla además que la representación normalizada se
 * muestre con un único espacio entre tokens.
 */
export function normalizeText(
  text: string,
  options: NormalizationOptions = DEFAULT_NORMALIZATION,
): string {
  let result = text;

  if (options.lowercase) {
    result = result.toLowerCase();
  }

  if (options.removePunctuation) {
    // \p{P} cubre puntuación Unicode: .,;:!?¡¿, comillas, paréntesis, guiones…
    result = result.replace(/\p{P}/gu, '');
  }

  if (options.removeAccents) {
    result = result.normalize('NFD').replace(/\p{M}/gu, '');
  }

  if (options.collapseWhitespace) {
    result = result.replace(/\s+/gu, ' ').trim();
  } else {
    result = result.trim();
  }

  return result;
}

export function tokenize(text: string): string[] {
  return text.split(/\s+/u).filter((token) => token.length > 0);
}

/**
 * Distancia de edición a nivel de palabras (Levenshtein).
 *
 * WER = (S + D + I) / N, con N = número de palabras de referencia.
 * Si N = 0 la métrica no está definida y `wer` es `null`.
 */
export function calculateWer(
  reference: string,
  hypothesis: string,
  options: NormalizationOptions = DEFAULT_NORMALIZATION,
): WerResult {
  const referenceNormalized = normalizeText(reference, options);
  const hypothesisNormalized = normalizeText(hypothesis, options);
  const ref = tokenize(referenceNormalized);
  const hyp = tokenize(hypothesisNormalized);

  const n = ref.length;
  const m = hyp.length;
  const cols = m + 1;
  const dp = new Uint32Array((n + 1) * cols);

  const get = (i: number, j: number): number => dp[i * cols + j] ?? 0;
  const set = (i: number, j: number, value: number): void => {
    dp[i * cols + j] = value;
  };

  for (let i = 0; i <= n; i += 1) set(i, 0, i);
  for (let j = 0; j <= m; j += 1) set(0, j, j);

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      const substitution = get(i - 1, j - 1) + cost;
      const deletion = get(i - 1, j) + 1;
      const insertion = get(i, j - 1) + 1;
      set(i, j, Math.min(substitution, deletion, insertion));
    }
  }

  const reversed: WerOperation[] = [];
  let i = n;
  let j = m;

  while (i > 0 || j > 0) {
    const current = get(i, j);

    if (i > 0 && j > 0) {
      const refToken = ref[i - 1]!;
      const hypToken = hyp[j - 1]!;
      const cost = refToken === hypToken ? 0 : 1;
      if (current === get(i - 1, j - 1) + cost) {
        reversed.push(
          cost === 0
            ? {
                type: 'correct',
                ref: refToken,
                hyp: hypToken,
                refIndex: i - 1,
                hypIndex: j - 1,
              }
            : {
                type: 'substitution',
                ref: refToken,
                hyp: hypToken,
                refIndex: i - 1,
                hypIndex: j - 1,
              },
        );
        i -= 1;
        j -= 1;
        continue;
      }
    }

    if (i > 0 && current === get(i - 1, j) + 1) {
      reversed.push({
        type: 'deletion',
        ref: ref[i - 1]!,
        refIndex: i - 1,
      });
      i -= 1;
      continue;
    }

    if (j > 0 && current === get(i, j - 1) + 1) {
      reversed.push({
        type: 'insertion',
        hyp: hyp[j - 1]!,
        hypIndex: j - 1,
      });
      j -= 1;
      continue;
    }

    // Inalcanzable si la matriz DP es consistente; evita un bucle infinito.
    break;
  }

  const operations = reversed.reverse();
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;

  for (const operation of operations) {
    if (operation.type === 'substitution') substitutions += 1;
    else if (operation.type === 'deletion') deletions += 1;
    else if (operation.type === 'insertion') insertions += 1;
  }

  const errorCount = substitutions + deletions + insertions;

  return {
    wer: n > 0 ? errorCount / n : null,
    substitutions,
    deletions,
    insertions,
    errorCount,
    referenceWords: n,
    hypothesisWords: m,
    referenceNormalized,
    hypothesisNormalized,
    normalization: { ...options },
    operations,
  };
}

/** Extrae la parte serializable de un resultado WER (sin la alineación). */
export function summarizeWer(result: WerResult): WerSummary {
  const { operations: _operations, ...summary } = result;
  return summary;
}

export function countWords(text: string): number {
  return tokenize(text).length;
}
