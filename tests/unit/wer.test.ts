import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NORMALIZATION,
  calculateWer,
  normalizeText,
  summarizeWer,
  tokenize,
} from '../../src/lib/wer';
import type { NormalizationOptions } from '../../src/types/wer';

const rawOptions: NormalizationOptions = {
  lowercase: false,
  removePunctuation: false,
  collapseWhitespace: false,
  removeAccents: false,
};

describe('normalizeText', () => {
  it('aplica la normalización por defecto: minúsculas, sin puntuación, espacios colapsados y sin acentos', () => {
    expect(normalizeText('  ¡Hola,   MUNDO! ¿Cómo estás?  ')).toBe('hola mundo como estas');
  });

  it('elimina diacríticos y conserva la ñ como n cuando removeAccents está activo', () => {
    expect(normalizeText('Cachái ñandú pingüino')).toBe('cachai nandu pinguino');
  });

  it('respeta cada opción desactivada', () => {
    expect(normalizeText('Hola, Mundo', { ...DEFAULT_NORMALIZATION, lowercase: false })).toBe(
      'Hola Mundo',
    );
    expect(
      normalizeText('Hola, Mundo', { ...DEFAULT_NORMALIZATION, removePunctuation: false }),
    ).toBe('hola, mundo');
    expect(normalizeText('Cachái', { ...DEFAULT_NORMALIZATION, removeAccents: false })).toBe(
      'cachái',
    );
    expect(
      normalizeText('A    B', { ...DEFAULT_NORMALIZATION, collapseWhitespace: false }),
    ).toBe('a    b');
    expect(normalizeText('  Hola,   Mundo  ', rawOptions)).toBe('Hola,   Mundo');
  });

  it('conserva signos de apertura si no se elimina puntuación', () => {
    expect(normalizeText('¿Cachai?', rawOptions)).toBe('¿Cachai?');
    expect(normalizeText('¿Cachai?')).toBe('cachai');
  });
});

describe('tokenize', () => {
  it('separa por cualquier espacio y descarta tokens vacíos', () => {
    expect(tokenize('  hola \n mundo\tcruel  ')).toEqual(['hola', 'mundo', 'cruel']);
    expect(tokenize('   ')).toEqual([]);
  });
});

describe('calculateWer', () => {
  it('devuelve WER 0 para textos idénticos', () => {
    const result = calculateWer('Hola mundo', 'Hola mundo');
    expect(result.wer).toBe(0);
    expect(result.substitutions).toBe(0);
    expect(result.deletions).toBe(0);
    expect(result.insertions).toBe(0);
    expect(result.errorCount).toBe(0);
    expect(result.referenceWords).toBe(2);
    expect(result.operations.every((operation) => operation.type === 'correct')).toBe(true);
  });

  it('cuenta sustituciones: WER = S / N', () => {
    const result = calculateWer('hola mundo', 'hola tierra');
    expect(result.substitutions).toBe(1);
    expect(result.deletions).toBe(0);
    expect(result.insertions).toBe(0);
    expect(result.referenceWords).toBe(2);
    expect(result.wer).toBe(0.5);
    expect(result.operations.map((operation) => operation.type)).toEqual([
      'correct',
      'substitution',
    ]);
    const substitution = result.operations[1];
    expect(substitution).toMatchObject({ ref: 'mundo', hyp: 'tierra' });
  });

  it('cuenta eliminaciones: WER = D / N', () => {
    const result = calculateWer('el gato duerme', 'el gato');
    expect(result.substitutions).toBe(0);
    expect(result.deletions).toBe(1);
    expect(result.insertions).toBe(0);
    expect(result.wer).toBeCloseTo(1 / 3, 12);
    expect(result.operations.map((operation) => operation.type)).toEqual([
      'correct',
      'correct',
      'deletion',
    ]);
    expect(result.operations[2]?.ref).toBe('duerme');
  });

  it('cuenta inserciones: WER = I / N', () => {
    const result = calculateWer('el gato duerme', 'el gato negro duerme');
    expect(result.substitutions).toBe(0);
    expect(result.deletions).toBe(0);
    expect(result.insertions).toBe(1);
    expect(result.wer).toBeCloseTo(1 / 3, 12);
    expect(result.operations.map((operation) => operation.type)).toEqual([
      'correct',
      'correct',
      'insertion',
      'correct',
    ]);
    expect(result.operations[2]?.hyp).toBe('negro');
  });

  it('combina S, D e I y aplica (S + D + I) / N', () => {
    // ref: uno dos tres cuatro cinco (N=5)
    // hyp: uno tres cuatro equis seis
    // Alineación óptima: uno ✓, dos −(D), tres ✓, cuatro ✓, cinco→equis (S), +seis (I)
    const result = calculateWer('uno dos tres cuatro cinco', 'uno tres cuatro equis seis');
    expect(result.referenceWords).toBe(5);
    expect(result.substitutions).toBe(1);
    expect(result.deletions).toBe(1);
    expect(result.insertions).toBe(1);
    expect(result.errorCount).toBe(3);
    expect(result.wer).toBeCloseTo(3 / 5, 12);
    const errorOps = result.operations.filter((operation) => operation.type !== 'correct');
    expect(errorOps).toHaveLength(3);
    // Alineación óptima elegida por el backtrace: +equis (I) y luego cinco→seis (S).
    expect(result.operations.map((operation) => operation.type)).toEqual([
      'correct',
      'deletion',
      'correct',
      'correct',
      'insertion',
      'substitution',
    ]);
  });

  it('calcula errores en un ejemplo real de español chileno', () => {
    const reference = '¿Cachai que el micro se escucha súper bien?';
    const hypothesis = 'Cachay que el micro se escucha super bien';
    const result = calculateWer(reference, hypothesis);
    expect(result.referenceWords).toBe(8);
    expect(result.substitutions).toBe(1);
    expect(result.deletions).toBe(0);
    expect(result.insertions).toBe(0);
    expect(result.wer).toBe(0.125);
    expect(result.operations[0]).toMatchObject({ type: 'substitution', ref: 'cachai', hyp: 'cachay' });
    expect(result.referenceNormalized).toBe('cachai que el micro se escucha super bien');
  });

  it('ignora mayúsculas, puntuación y acentos con la configuración por defecto', () => {
    expect(calculateWer('¿Cómo estás, ñato?', 'como estas nato').wer).toBe(0);
    expect(calculateWer('¡HOLA, MUNDO!', 'hola mundo').wer).toBe(0);
  });

  it('penaliza acentos cuando removeAccents está desactivado', () => {
    const result = calculateWer('¿Cómo estás, amigo?', 'como estas amigo', {
      ...DEFAULT_NORMALIZATION,
      removeAccents: false,
    });
    expect(result.referenceWords).toBe(3);
    expect(result.substitutions).toBe(2);
    expect(result.wer).toBeCloseTo(2 / 3, 12);
  });

  it('penaliza puntuación cuando removePunctuation está desactivado', () => {
    expect(calculateWer('Hola, mundo', 'Hola mundo').wer).toBe(0);
    const strict = calculateWer('Hola, mundo', 'Hola mundo', {
      ...DEFAULT_NORMALIZATION,
      removePunctuation: false,
    });
    expect(strict.substitutions).toBe(1);
    expect(strict.wer).toBe(0.5);
  });

  it('respeta la opción lowercase', () => {
    const result = calculateWer('Hola Mundo', 'hola mundo', {
      ...DEFAULT_NORMALIZATION,
      lowercase: false,
    });
    expect(result.substitutions).toBe(2);
    expect(result.wer).toBe(1);
  });

  it('devuelve wer null cuando la referencia no tiene palabras (N = 0)', () => {
    const onlyInsertions = calculateWer('', 'hola mundo');
    expect(onlyInsertions.wer).toBeNull();
    expect(onlyInsertions.referenceWords).toBe(0);
    expect(onlyInsertions.hypothesisWords).toBe(2);
    expect(onlyInsertions.insertions).toBe(2);
    expect(onlyInsertions.errorCount).toBe(2);
    expect(onlyInsertions.operations.map((operation) => operation.type)).toEqual([
      'insertion',
      'insertion',
    ]);

    const bothEmpty = calculateWer('   ', '¡!');
    expect(bothEmpty.wer).toBeNull();
    expect(bothEmpty.referenceWords).toBe(0);
    expect(bothEmpty.errorCount).toBe(0);
    expect(bothEmpty.operations).toEqual([]);
  });

  it('marca todas las palabras de referencia como eliminadas si la hipótesis está vacía', () => {
    const result = calculateWer('hola mundo', '');
    expect(result.wer).toBe(1);
    expect(result.deletions).toBe(2);
    expect(result.insertions).toBe(0);
    expect(result.substitutions).toBe(0);
  });

  it('puede superar WER = 1 cuando hay más errores que palabras de referencia', () => {
    const result = calculateWer('hola', 'hola mundo cruel');
    expect(result.insertions).toBe(2);
    expect(result.wer).toBe(2);
  });

  it('conserva la alineación completa y la normalización usada', () => {
    const options: NormalizationOptions = {
      lowercase: true,
      removePunctuation: true,
      collapseWhitespace: true,
      removeAccents: false,
    };
    const result = calculateWer('Cachái bien', 'cachai bien', options);
    expect(result.normalization).toEqual(options);
    expect(result.operations).toHaveLength(2);
    expect(result.operations[0]?.type).toBe('substitution');
    expect(result.operations[1]?.type).toBe('correct');
  });

  it('summarizeWer elimina la alineación pero conserva el resumen', () => {
    const result = calculateWer('hola mundo', 'hola tierra');
    const summary = summarizeWer(result);
    expect(summary).not.toHaveProperty('operations');
    expect(summary.wer).toBe(0.5);
    expect(summary.substitutions).toBe(1);
    expect(summary.normalization).toEqual(DEFAULT_NORMALIZATION);
  });
});
