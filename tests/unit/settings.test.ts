import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
} from '../../src/features/settings/settingsStorage';
import { DEFAULT_NORMALIZATION } from '../../src/lib/wer';

describe('sanitizeSettings', () => {
  it('devuelve los valores por defecto para entradas inválidas', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('texto')).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({})).toMatchObject({
      language: 'es',
      beam: 4,
      microphoneId: null,
      normalization: DEFAULT_NORMALIZATION,
    });
  });

  it('acepta configuración válida y descarta campos inválidos', () => {
    const result = sanitizeSettings({
      language: 'pt',
      beam: 6,
      microphoneId: 'mic-123',
      autoGainControl: false,
      normalizeVolume: false,
      normalization: {
        lowercase: false,
        removePunctuation: false,
        collapseWhitespace: true,
        removeAccents: false,
      },
      extra: 'ignorado',
    });
    expect(result).toEqual({
      language: 'pt',
      beam: 6,
      microphoneId: 'mic-123',
      autoGainControl: false,
      normalizeVolume: false,
      normalization: {
        lowercase: false,
        removePunctuation: false,
        collapseWhitespace: true,
        removeAccents: false,
      },
    });
  });

  it('activa AGC y normalización de volumen por defecto si faltan o son inválidos', () => {
    expect(sanitizeSettings({ language: 'es', beam: 4 })).toMatchObject({
      autoGainControl: true,
      normalizeVolume: true,
    });
    expect(sanitizeSettings({ autoGainControl: 'sí', normalizeVolume: 0 })).toMatchObject({
      autoGainControl: true,
      normalizeVolume: true,
    });
    expect(sanitizeSettings({ autoGainControl: false, normalizeVolume: false })).toMatchObject({
      autoGainControl: false,
      normalizeVolume: false,
    });
  });

  it('rechaza idioma, beam y micrófono no válidos', () => {
    expect(sanitizeSettings({ language: 'fr', beam: 99, microphoneId: '' })).toMatchObject({
      language: 'es',
      beam: 4,
      microphoneId: null,
    });
  });
});
