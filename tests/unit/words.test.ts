import { describe, expect, it } from 'vitest';
import { joinWords, sanitizeWords } from '../../src/lib/words';
import { encodeWav } from '../../src/infrastructure/audio/wav';
import { computeRtf } from '../../src/lib/metrics';

describe('joinWords', () => {
  it('une palabras con espacios y respeta join=true', () => {
    const text = joinWords([
      { text: 'Hola', start: 0, end: 0.2 },
      { text: ',', start: 0.2, end: 0.25, join: true },
      { text: 'mundo', start: 0.3, end: 0.6 },
    ]);
    expect(text).toBe('Hola, mundo');
  });

  it('maneja saltos de línea sin dejar espacios sobrantes', () => {
    const text = joinWords([
      { text: 'Primera', start: 0, end: 0.2 },
      { text: '\n', start: 0.2, end: 0.2 },
      { text: 'Segunda', start: 0.3, end: 0.5 },
    ]);
    expect(text).toBe('Primera\nSegunda');
  });

  it('devuelve cadena vacía sin palabras', () => {
    expect(joinWords([])).toBe('');
  });
});

describe('sanitizeWords', () => {
  it('descarta elementos inválidos y normaliza timestamps', () => {
    const words = sanitizeWords([
      { text: 'Hola', start: 0.5, end: 0.8 },
      null,
      { start: 1 },
      { text: 'mundo', start: 'x', end: Number.NaN },
      { text: 'fin', start: 1, end: 2, join: true },
    ]);
    expect(words).toEqual([
      { text: 'Hola', start: 0.5, end: 0.8 },
      { text: 'mundo', start: 0, end: 0 },
      { text: 'fin', start: 1, end: 2, join: true },
    ]);
  });

  it('devuelve arreglo vacío si la entrada no es un arreglo', () => {
    expect(sanitizeWords(undefined)).toEqual([]);
    expect(sanitizeWords({ text: 'x' })).toEqual([]);
  });
});

describe('encodeWav', () => {
  it('genera una cabecera RIFF/WAVE PCM mono 16 kHz coherente', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const buffer = encodeWav(samples);
    const view = new DataView(buffer);
    const ascii = (offset: number, length: number): string =>
      String.fromCharCode(...new Uint8Array(buffer, offset, length));

    expect(ascii(0, 4)).toBe('RIFF');
    expect(ascii(8, 4)).toBe('WAVE');
    expect(ascii(12, 4)).toBe('fmt ');
    expect(ascii(36, 4)).toBe('data');
    expect(view.getUint32(4, true)).toBe(36 + samples.length * 2);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(28, true)).toBe(32000);
    expect(view.getUint16(32, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(Math.round(0.5 * 32767));
    expect(view.getInt16(48, true)).toBe(Math.round(-0.5 * 32768));
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
    // RTF de una inferencia de 0,5 s sobre estas 5 muestras no es representativo,
    // pero confirma que las utilidades son componibles.
    expect(computeRtf(500, samples.length / 16000)).toBeCloseTo(1600, 6);
  });
});
