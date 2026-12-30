import { AppShell } from '../components/layout/AppShell';
import { BenchmarkPage } from '../features/benchmark/BenchmarkPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { RecorderPage } from '../features/recorder/RecorderPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { TranscriptionsPage } from '../features/transcription/TranscriptionsPage';
import { useHashRoute } from '../hooks/useHashRoute';
import { AppProviders } from './AppProviders';

function AppContent() {
  const { section } = useHashRoute();

  let page;
  switch (section) {
    case 'recorder':
      page = <RecorderPage />;
      break;
    case 'transcriptions':
      page = <TranscriptionsPage />;
      break;
    case 'benchmark':
      page = <BenchmarkPage />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'dashboard':
    default:
      page = <DashboardPage />;
      break;
  }

  return <AppShell section={section}>{page}</AppShell>;
}

export function App() {
  return (
    <AppProviders>
      <AppContent />
    </AppProviders>
  );
}
