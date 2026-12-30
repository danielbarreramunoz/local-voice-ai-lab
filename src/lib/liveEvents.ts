import type { LiveEvent } from '../types/live';
import { sanitizeWords } from './words';

/**
 * Sanea la salida de eventos de la sesión TinyASR:
 *   commit/replace → words[]
 *   partial        → open[] + tail[]
 *   eou            → at + p
 * Cualquier elemento desconocido se descarta sin romper la sesión.
 */
export function sanitizeLiveEvents(value: unknown): LiveEvent[] {
  if (!Array.isArray(value)) return [];
  const events: LiveEvent[] = [];

  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const candidate = item as Record<string, unknown>;
    const type = candidate.type;

    if (type === 'commit' || type === 'replace') {
      events.push({ type, words: sanitizeWords(candidate.words) });
    } else if (type === 'partial') {
      events.push({
        type: 'partial',
        open: sanitizeWords(candidate.open),
        tail: sanitizeWords(candidate.tail),
      });
    } else if (type === 'eou') {
      const at =
        typeof candidate.at === 'number' && Number.isFinite(candidate.at) ? candidate.at : 0;
      const p = typeof candidate.p === 'number' && Number.isFinite(candidate.p) ? candidate.p : 0;
      events.push({ type: 'eou', at, p });
    }
  }

  return events;
}
