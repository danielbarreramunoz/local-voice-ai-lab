import { useCallback, useEffect, useState } from 'react';
import { parseSectionHash, type SectionId } from '../app/navigation';

export function useHashRoute(): { section: SectionId; navigate: (section: SectionId) => void } {
  const [section, setSection] = useState<SectionId>(() =>
    typeof window === 'undefined' ? 'dashboard' : parseSectionHash(window.location.hash),
  );

  useEffect(() => {
    const sync = (): void => setSection(parseSectionHash(window.location.hash));
    window.addEventListener('hashchange', sync);

    if (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/dashboard`);
      setSection('dashboard');
    }

    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const navigate = useCallback((next: SectionId): void => {
    window.location.hash = `/${next}`;
  }, []);

  return { section, navigate };
}
