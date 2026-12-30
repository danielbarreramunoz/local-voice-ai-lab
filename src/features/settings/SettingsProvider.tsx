import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AppSettings, ModelLanguage } from '../../types/settings';
import type { NormalizationOptions } from '../../types/wer';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  sanitizeSettings,
  saveSettings,
} from './settingsStorage';

interface SettingsContextValue {
  settings: AppSettings;
  setLanguage: (language: ModelLanguage) => void;
  setBeam: (beam: number) => void;
  setMicrophoneId: (microphoneId: string | null) => void;
  setNormalization: (patch: Partial<NormalizationOptions>) => void;
  setAutoGainControl: (enabled: boolean) => void;
  setNormalizeVolume: (enabled: boolean) => void;
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const setLanguage = useCallback((language: ModelLanguage): void => {
    setSettings((current) => sanitizeSettings({ ...current, language }));
  }, []);

  const setBeam = useCallback((beam: number): void => {
    setSettings((current) => sanitizeSettings({ ...current, beam }));
  }, []);

  const setMicrophoneId = useCallback((microphoneId: string | null): void => {
    setSettings((current) => ({ ...current, microphoneId }));
  }, []);

  const setNormalization = useCallback((patch: Partial<NormalizationOptions>): void => {
    setSettings((current) =>
      sanitizeSettings({
        ...current,
        normalization: { ...current.normalization, ...patch },
      }),
    );
  }, []);

  const setAutoGainControl = useCallback((autoGainControl: boolean): void => {
    setSettings((current) => sanitizeSettings({ ...current, autoGainControl }));
  }, []);

  const setNormalizeVolume = useCallback((normalizeVolume: boolean): void => {
    setSettings((current) => sanitizeSettings({ ...current, normalizeVolume }));
  }, []);

  const resetSettings = useCallback((): void => {
    setSettings(sanitizeSettings(DEFAULT_SETTINGS));
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      setLanguage,
      setBeam,
      setMicrophoneId,
      setNormalization,
      setAutoGainControl,
      setNormalizeVolume,
      resetSettings,
    }),
    [
      settings,
      setLanguage,
      setBeam,
      setMicrophoneId,
      setNormalization,
      setAutoGainControl,
      setNormalizeVolume,
      resetSettings,
    ],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings debe usarse dentro de <SettingsProvider>.');
  }
  return context;
}
