import { describe, expect, it } from 'vitest';
import { sanitizeLiveEvents } from '../../src/lib/liveEvents';
import {
  EMPTY_LIVE_TRANSCRIPT,
  applyLiveEvents,
  getLiveTranscriptText,
} from '../../src/features/transcription/liveTranscript';
import type { LiveEvent } from '../../src/types/live';

const word = (text: string, start: number, end: number, join?: boolean) => ({
  text,
  start,
  end,
  ...(join ? { join: true } : {}),
});

describe('sanitizeLiveEvents', () => {
  it('sanea commit, replace, partial y eou; descarta basura', () => {
    const events = sanitizeLiveEvents([
      { type: 'commit', words: [{ text: 'Hola,', start: 0.1, end: 0.3 }, { text: 'mundo', start: 0.4, end: 0.7 }] },
      { type: 'partial', open: [{ text: 'cómo', start: 0.8, end: 1 }], tail: [{ text: 'estás', start: 1, end: 1.2 }] },
      { type: 'eou', at: 2.5, p: 0.91 },
      { type: 'replace', words: [{ text: 'Hola, mundo.', start: 0.1, end: 0.9 }] },
      { type: 'commit', words: 'no-es-array' },
      { type: 'partial', open: null, tail: undefined },
      { type: 'eou', at: 'x', p: null },
      { type: 'desconocido', words: [] },
      null,
      'texto',
    ]);

    expect(events).toEqual([
      { type: 'commit', words: [word('Hola,', 0.1, 0.3), word('mundo', 0.4, 0.7)] },
      { type: 'partial', open: [word('cómo', 0.8, 1)], tail: [word('estás', 1, 1.2)] },
      { type: 'eou', at: 2.5, p: 0.91 },
      { type: 'replace', words: [word('Hola, mundo.', 0.1, 0.9)] },
      { type: 'commit', words: [] },
      { type: 'partial', open: [], tail: [] },
      { type: 'eou', at: 0, p: 0 },
    ]);
  });

  it('devuelve arreglo vacío si la entrada no es un arreglo', () => {
    expect(sanitizeLiveEvents(null)).toEqual([]);
    expect(sanitizeLiveEvents({ type: 'commit', words: [] })).toEqual([]);
  });
});

describe('applyLiveEvents', () => {
  it('reemplaza el parcial y consolida con commit limpiando open/tail', () => {
    let state = { ...EMPTY_LIVE_TRANSCRIPT };

    state = applyLiveEvents(state, [
      {
        type: 'partial',
        open: [word('Hola', 0, 0.4)],
        tail: [word('bien', 0.4, 0.6)],
      },
    ]);
    expect(state.open.map((item) => item.text)).toEqual(['Hola']);
    expect(state.tail.map((item) => item.text)).toEqual(['bien']);
    expect(state.committed).toEqual([]);

    // Un partial posterior reemplaza al anterior, no lo acumula.
    state = applyLiveEvents(state, [
      {
        type: 'partial',
        open: [word('Hola,', 0, 0.4), word('bienvenidos', 0.4, 0.9)],
        tail: [],
      },
    ]);
    expect(state.open.map((item) => item.text)).toEqual(['Hola,', 'bienvenidos']);
    expect(state.tail).toEqual([]);

    state = applyLiveEvents(state, [
      {
        type: 'commit',
        words: [word('Hola,', 0, 0.4), word('bienvenidos', 0.4, 0.9)],
      },
    ]);
    expect(state.committed.map((item) => item.text)).toEqual(['Hola,', 'bienvenidos']);
    expect(state.open).toEqual([]);
    expect(state.tail).toEqual([]);
  });

  it('acumula commits sucesivos y registra eou', () => {
    const events: LiveEvent[] = [
      { type: 'commit', words: [word('Hola,', 0, 0.4)] },
      { type: 'eou', at: 0.8, p: 0.93 },
      { type: 'commit', words: [word('¿cómo', 1, 1.3), word('estás?', 1.3, 1.6)] },
      { type: 'partial', open: [word('Bien', 2, 2.3)], tail: [] },
    ];
    const state = applyLiveEvents({ ...EMPTY_LIVE_TRANSCRIPT }, events);
    expect(state.committed.map((item) => item.text)).toEqual(['Hola,', '¿cómo', 'estás?']);
    expect(state.open.map((item) => item.text)).toEqual(['Bien']);
    expect(state.eou).toEqual({ at: 0.8, p: 0.93 });
  });

  it('replace sustituye todas las palabras consolidadas (tinypar / re-decode)', () => {
    let state = applyLiveEvents({ ...EMPTY_LIVE_TRANSCRIPT }, [
      { type: 'commit', words: [word('Hola', 0, 0.3), word('mundo', 0.3, 0.6)] },
      { type: 'partial', open: [word('parcial', 0.7, 0.9)], tail: [] },
    ]);
    state = applyLiveEvents(state, [
      {
        type: 'replace',
        words: [word('Hola', 0, 0.3), word('mundo.', 0.3, 0.6), word('\n', 0.6, 0.6), word('Nueva', 1, 1.2)],
      },
    ]);
    expect(state.open).toEqual([]);
    expect(state.tail).toEqual([]);
    expect(getLiveTranscriptText(state).committedText).toBe('Hola mundo.\nNueva');
  });

  it('no muta el estado anterior', () => {
    const initial = { ...EMPTY_LIVE_TRANSCRIPT };
    const next = applyLiveEvents(initial, [
      { type: 'commit', words: [word('Hola', 0, 0.3)] },
    ]);
    expect(initial.committed).toEqual([]);
    expect(next.committed).toHaveLength(1);
  });
});

describe('getLiveTranscriptText', () => {
  it('une committed, open y tail respetando join', () => {
    const state = applyLiveEvents({ ...EMPTY_LIVE_TRANSCRIPT }, [
      { type: 'commit', words: [word('Hola,', 0, 0.3)] },
      { type: 'partial', open: [word('¿cómo', 0.5, 0.8)], tail: [word('estás?', 0.8, 1)] },
    ]);
    expect(getLiveTranscriptText(state)).toEqual({
      committedText: 'Hola,',
      openText: '¿cómo',
      tailText: 'estás?',
      hasContent: true,
    });
  });

  it('marca hasContent=false cuando todo está vacío', () => {
    expect(getLiveTranscriptText(EMPTY_LIVE_TRANSCRIPT)).toEqual({
      committedText: '',
      openText: '',
      tailText: '',
      hasContent: false,
    });
  });
});
