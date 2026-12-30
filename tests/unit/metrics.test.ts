import { describe, expect, it } from 'vitest';
import {
  average,
  computeRtf,
  computeRtfFromAudioMs,
  realtimeFactor,
} from '../../src/lib/metrics';

describe('computeRtf', () => {
  it('calcula RTF = tiempo de inferencia / duración del audio', () => {
    expect(computeRtf(1000, 10)).toBeCloseTo(0.1, 12);
    expect(computeRtf(500, 2)).toBeCloseTo(0.25, 12);
    expect(computeRtf(725, 8.5)).toBeCloseTo(725 / 8500, 12);
  });

  it('un audio de 1 segundo con 100 ms de inferencia tiene RTF 0,1', () => {
    expect(computeRtf(100, 1)).toBe(0.1);
  });

  it('acepta inferencia de 0 ms como RTF 0', () => {
    expect(computeRtf(0, 4)).toBe(0);
  });

  it('devuelve null si la duración no es positiva o no es finita', () => {
    expect(computeRtf(500, 0)).toBeNull();
    expect(computeRtf(500, -1)).toBeNull();
    expect(computeRtf(500, Number.NaN)).toBeNull();
    expect(computeRtf(500, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('devuelve null si el tiempo de inferencia es negativo o no es finito', () => {
    expect(computeRtf(-1, 2)).toBeNull();
    expect(computeRtf(Number.NaN, 2)).toBeNull();
    expect(computeRtf(Number.POSITIVE_INFINITY, 2)).toBeNull();
  });

  it('computeRtfFromAudioMs usa milisegundos de audio', () => {
    expect(computeRtfFromAudioMs(750, 5000)).toBeCloseTo(0.15, 12);
    expect(computeRtfFromAudioMs(750, 0)).toBeNull();
  });
});

describe('average', () => {
  it('promedia valores finitos e ignora NaN/Infinity', () => {
    expect(average([1, 2, 3])).toBe(2);
    expect(average([0.5, Number.NaN, 1.5, Number.POSITIVE_INFINITY])).toBe(1);
  });

  it('devuelve null para una lista vacía', () => {
    expect(average([])).toBeNull();
  });
});

describe('realtimeFactor', () => {
  it('es el inverso del RTF', () => {
    expect(realtimeFactor(0.1)).toBeCloseTo(10, 12);
    expect(realtimeFactor(0.25)).toBe(4);
  });

  it('devuelve null para RTF nulo, no positivo o no finito', () => {
    expect(realtimeFactor(null)).toBeNull();
    expect(realtimeFactor(0)).toBeNull();
    expect(realtimeFactor(-0.2)).toBeNull();
    expect(realtimeFactor(Number.NaN)).toBeNull();
  });
});
