import type { TimestampedWord } from '../types/transcription';

/**
 * Une palabras con timestamps respetando el flag `join` (unidades que no se
 * separan con espacio, como puntuación o sílabas de escrituras sin espacios).
 */
export function joinWords(words: readonly TimestampedWord[]): string {
  let output = '';

  for (const word of words) {
    if (word.text === '\n' || word.text === '\n\n') {
      output = `${output.replace(/ +$/u, '')}${word.text}`;
      continue;
    }

    if (output.length === 0 || output.endsWith('\n')) {
      output += word.text;
    } else if (word.join === true) {
      output += word.text;
    } else {
      output += ` ${word.text}`;
    }
  }

  return output.trim();
}

export function sanitizeWords(value: unknown): TimestampedWord[] {
  if (!Array.isArray(value)) return [];

  const words: TimestampedWord[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.text !== 'string') continue;
    const start = typeof candidate.start === 'number' && Number.isFinite(candidate.start) ? candidate.start : 0;
    const end = typeof candidate.end === 'number' && Number.isFinite(candidate.end) ? candidate.end : start;
    const word: TimestampedWord = { text: candidate.text, start, end };
    if (candidate.join === true) word.join = true;
    words.push(word);
  }

  return words;
}
