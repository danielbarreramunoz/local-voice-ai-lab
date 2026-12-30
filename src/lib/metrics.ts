/**
 * RTF (Real Time Factor) = tiempo de inferencia / duración del audio.
 * Ambos tiempos en la misma unidad. Devuelve null si la duración no es válida.
 */
export function computeRtf(inferenceMs: number, audioDurationSec: number): number | null {
  if (!Number.isFinite(inferenceMs) || inferenceMs < 0) return null;
  if (!Number.isFinite(audioDurationSec) || audioDurationSec <= 0) return null;
  return inferenceMs / (audioDurationSec * 1000);
}

/** RTF calculado a partir de milisegundos de audio (útil en tests y utilidades). */
export function computeRtfFromAudioMs(inferenceMs: number, audioDurationMs: number): number | null {
  return computeRtf(inferenceMs, audioDurationMs / 1000);
}

export function average(values: readonly number[]): number | null {
  const valid = values.filter((value) => Number.isFinite(value));
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

/** Veces más rápido que tiempo real (1 / RTF). */
export function realtimeFactor(rtf: number | null): number | null {
  if (rtf === null || !Number.isFinite(rtf) || rtf <= 0) return null;
  return 1 / rtf;
}
