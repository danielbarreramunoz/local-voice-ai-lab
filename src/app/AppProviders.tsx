import type { ReactNode } from 'react';
import { SettingsProvider } from '../features/settings/SettingsProvider';
import { HistoryProvider } from '../features/transcription/HistoryProvider';
import { TinyAsrProvider } from '../features/transcription/TinyAsrProvider';

/**
 * Orden de dependencias:
 * Settings → TinyAsr (lee idioma/beam) → History (independiente del motor).
 */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <SettingsProvider>
      <TinyAsrProvider>
        <HistoryProvider>{children}</HistoryProvider>
      </TinyAsrProvider>
    </SettingsProvider>
  );
}
