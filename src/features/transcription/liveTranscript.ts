import { joinWords } from '../../lib/words';
import type { LiveEvent, LiveTranscriptState } from '../../types/live';

export const EMPTY_LIVE_TRANSCRIPT: LiveTranscriptState = {
  committed: [],
  open: [],
  tail: [],
  eou: null,
};

/**
 * Reduce los eventos de streaming de TinyASR al estado visible:
 *  - commit: añade palabras finales y limpia el parcial abierto.
 *  - replace: sustituye todas las palabras consolidadas (tinypar / re-decode).
 *  - partial: reemplaza open/tail del turno abierto.
 *  - eou: registra el último fin de turno detectado.
 */
export function applyLiveEvents(
  state: LiveTranscriptState,
  events: readonly LiveEvent[],
): LiveTranscriptState {
  let committed = state.committed;
  let open = state.open;
  let tail = state.tail;
  let eou = state.eou;

  for (const event of events) {
    if (event.type === 'commit') {
      committed = [...committed, ...event.words];
      open = [];
      tail = [];
    } else if (event.type === 'replace') {
      committed = [...event.words];
      open = [];
      tail = [];
    } else if (event.type === 'partial') {
      open = [...event.open];
      tail = [...event.tail];
    } else if (event.type === 'eou') {
      eou = { at: event.at, p: event.p };
    }
  }

  return { committed, open, tail, eou };
}

export interface LiveTranscriptText {
  committedText: string;
  openText: string;
  tailText: string;
  hasContent: boolean;
}

export function getLiveTranscriptText(state: LiveTranscriptState): LiveTranscriptText {
  const committedText = joinWords(state.committed);
  const openText = joinWords(state.open);
  const tailText = joinWords(state.tail);
  return {
    committedText,
    openText,
    tailText,
    hasContent: committedText.length > 0 || openText.length > 0 || tailText.length > 0,
  };
}
