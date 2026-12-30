import type { IconName } from '../components/common/Icon';

export const SECTION_IDS = ['dashboard', 'recorder', 'transcriptions', 'benchmark', 'settings'] as const;

export type SectionId = (typeof SECTION_IDS)[number];

export interface NavSection {
  id: SectionId;
  path: string;
  label: string;
  shortLabel: string;
  icon: IconName;
  eyebrow: string;
}

export const NAV_SECTIONS: readonly NavSection[] = [
  {
    id: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    shortLabel: 'Dashboard',
    icon: 'dashboard',
    eyebrow: '01 · Panel de control',
  },
  {
    id: 'recorder',
    path: '/recorder',
    label: 'Voice Recorder',
    shortLabel: 'Grabador',
    icon: 'mic',
    eyebrow: '02 · Captura y transcripción',
  },
  {
    id: 'transcriptions',
    path: '/transcriptions',
    label: 'Transcriptions',
    shortLabel: 'Transcripciones',
    icon: 'transcript',
    eyebrow: '03 · Historial local',
  },
  {
    id: 'benchmark',
    path: '/benchmark',
    label: 'Benchmark Laboratory',
    shortLabel: 'Benchmark',
    icon: 'benchmark',
    eyebrow: '04 · Evaluación WER',
  },
  {
    id: 'settings',
    path: '/settings',
    label: 'Settings',
    shortLabel: 'Settings',
    icon: 'settings',
    eyebrow: '05 · Configuración',
  },
];

export const DEFAULT_SECTION: SectionId = 'dashboard';

export function parseSectionHash(hash: string): SectionId {
  const cleaned = hash.replace(/^#/u, '').replace(/^\/+/u, '').split(/[/?#]/u)[0] ?? '';
  const match = NAV_SECTIONS.find((section) => section.id === cleaned || section.path.slice(1) === cleaned);
  return match?.id ?? DEFAULT_SECTION;
}

export function getSection(id: SectionId): NavSection {
  return NAV_SECTIONS.find((section) => section.id === id) ?? NAV_SECTIONS[0]!;
}
