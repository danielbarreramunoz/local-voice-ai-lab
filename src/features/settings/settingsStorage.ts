import { DEFAULT_NORMALIZATION } from '../../lib/wer';
import {
  BEAM_OPTIONS,
  MODEL_LANGUAGES,
  type AppSettings,
  type ModelLanguage,
} from '../../types/settings';

export const SETTINGS_STORAGE_KEY = 'local-voice-ai-lab.settings.v1';

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'es',
  beam: 4,
  normalization: { ...DEFAULT_NORMALIZATION },
  microphoneId: null,
  autoGainControl: true,
  normalizeVolume: true,
};

function isModelLanguage(value: unknown): value is ModelLanguage {
  return MODEL_LANGUAGES.some((language) => language.id === value);
}

export function sanitizeSettings(raw: unknown): AppSettings {
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_SETTINGS, normalization: { ...DEFAULT_NORMALIZATION } };
  const candidate = raw as Record<string, unknown>;
  const normalizationRaw =
    typeof candidate.normalization === 'object' && candidate.normalization !== null
      ? (candidate.normalization as Record<string, unknown>)
      : {};

  const beam = BEAM_OPTIONS.some((option) => option.value === candidate.beam)
    ? (candidate.beam as number)
    : DEFAULT_SETTINGS.beam;

  return {
    language: isModelLanguage(candidate.language) ? candidate.language : DEFAULT_SETTINGS.language,
    beam,
    normalization: {
      lowercase:
        typeof normalizationRaw.lowercase === 'boolean'
          ? normalizationRaw.lowercase
          : DEFAULT_NORMALIZATION.lowercase,
      removePunctuation:
        typeof normalizationRaw.removePunctuation === 'boolean'
          ? normalizationRaw.removePunctuation
          : DEFAULT_NORMALIZATION.removePunctuation,
      collapseWhitespace:
        typeof normalizationRaw.collapseWhitespace === 'boolean'
          ? normalizationRaw.collapseWhitespace
          : DEFAULT_NORMALIZATION.collapseWhitespace,
      removeAccents:
        typeof normalizationRaw.removeAccents === 'boolean'
          ? normalizationRaw.removeAccents
          : DEFAULT_NORMALIZATION.removeAccents,
    },
    microphoneId:
      typeof candidate.microphoneId === 'string' && candidate.microphoneId.length > 0
        ? candidate.microphoneId
        : null,
    // Los ajustes de audio son opt-out: si faltan (p. ej. settings guardados
    // por una versión anterior), se activan para mejorar el volumen capturado.
    autoGainControl:
      typeof candidate.autoGainControl === 'boolean'
        ? candidate.autoGainControl
        : DEFAULT_SETTINGS.autoGainControl,
    normalizeVolume:
      typeof candidate.normalizeVolume === 'boolean'
        ? candidate.normalizeVolume
        : DEFAULT_SETTINGS.normalizeVolume,
  };
}

export function loadSettings(): AppSettings {
  try {
    if (typeof localStorage === 'undefined') return sanitizeSettings(null);
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return sanitizeSettings(null);
    return sanitizeSettings(JSON.parse(raw) as unknown);
  } catch {
    return sanitizeSettings(null);
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // localStorage puede estar deshabilitado; la configuración sigue en memoria.
  }
}
