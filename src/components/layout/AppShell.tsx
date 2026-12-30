import { useEffect, useState, type ReactNode } from 'react';
import type { SectionId } from '../../app/navigation';
import { Icon } from '../common/Icon';
import { BrandMark, Sidebar } from './Sidebar';

export interface AppShellProps {
  section: SectionId;
  children: ReactNode;
}

export function AppShell({ section, children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [section]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] border-r border-line/80 bg-panel/70 backdrop-blur-xl lg:block">
        <Sidebar active={section} />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line/80 bg-canvas/90 px-4 backdrop-blur-xl lg:hidden">
        <a href="#/dashboard" aria-label="Local Voice AI Lab — Dashboard">
          <BrandMark compact />
        </a>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Abrir menú de navegación"
          aria-expanded={drawerOpen}
          className="flex size-9 items-center justify-center rounded-xl border border-line-strong bg-panel-2 text-muted hover:text-ink"
        >
          <Icon name="menu" size={18} />
        </button>
      </header>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Cerrar menú"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Navegación principal"
            className="absolute inset-y-0 left-0 w-[282px] max-w-[86vw] border-r border-line bg-panel shadow-2xl"
          >
            <Sidebar active={section} onNavigate={() => setDrawerOpen(false)} showClose />
          </aside>
        </div>
      ) : null}

      <main className="relative lg:pl-[260px]">
        <div
          aria-hidden="true"
          className="lab-grid-bg pointer-events-none absolute inset-0 -z-10 opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent_42%)]"
        />
        <div className="mx-auto w-full max-w-[1460px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          {children}
        </div>
      </main>
    </div>
  );
}
