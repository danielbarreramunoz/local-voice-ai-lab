import { NAV_SECTIONS, type SectionId } from '../../app/navigation';
import {
  ENGINE_STATUS_LABELS,
  MODEL_STATUS_LABELS,
} from '../../features/transcription/engineState';
import { useTinyAsr } from '../../features/transcription/TinyAsrProvider';
import { cn } from '../../lib/cn';
import { Badge, type BadgeTone } from '../common/Badge';
import { Icon } from '../common/Icon';

const engineTone: Record<string, BadgeTone> = {
  idle: 'neutral',
  initializing: 'amber',
  ready: 'accent',
  error: 'danger',
};

const modelTone: Record<string, BadgeTone> = {
  idle: 'neutral',
  downloading: 'amber',
  loading: 'amber',
  ready: 'accent',
  error: 'danger',
};

export interface SidebarProps {
  active: SectionId;
  onNavigate?: () => void;
  showClose?: boolean;
}

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-accent/30 bg-gradient-to-br from-accent/20 to-blue/5 text-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        <Icon name="wave" size={19} />
      </span>
      <span className="min-w-0">
        <span className="block font-mono text-[9px] font-semibold uppercase tracking-[0.28em] text-accent/90">
          Local Voice
        </span>
        <span
          className={cn(
            'block font-semibold tracking-[0.2em] text-ink',
            compact ? 'text-xs' : 'text-sm',
          )}
        >
          AI LAB
        </span>
      </span>
    </div>
  );
}

export function Sidebar({ active, onNavigate, showClose = false }: SidebarProps) {
  const { state } = useTinyAsr();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 px-5 pb-5 pt-6">
        <a href="#/dashboard" onClick={onNavigate} className="rounded-lg" aria-label="Local Voice AI Lab — Dashboard">
          <BrandMark />
        </a>
        {showClose ? (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Cerrar menú"
            className="flex size-8 items-center justify-center rounded-lg border border-line text-muted hover:bg-panel-2 hover:text-ink"
          >
            <Icon name="close" size={16} />
          </button>
        ) : null}
      </div>

      <div className="mx-5 mb-4 h-px bg-gradient-to-r from-transparent via-line-strong to-transparent" />

      <nav aria-label="Navegación principal" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3">
        <p className="px-3 pb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-faint">
          Laboratorio
        </p>
        {NAV_SECTIONS.map((item) => {
          const isActive = active === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.path}`}
              onClick={onNavigate}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors duration-150',
                isActive
                  ? 'bg-accent/10 font-medium text-ink'
                  : 'text-muted hover:bg-panel-2/80 hover:text-ink',
              )}
            >
              {isActive ? (
                <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-accent" />
              ) : null}
              <Icon
                name={item.icon}
                size={17}
                className={cn(
                  'shrink-0 transition-colors',
                  isActive ? 'text-accent' : 'text-faint group-hover:text-muted',
                )}
              />
              <span className="truncate">{item.label}</span>
            </a>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-line/80 p-4">
        <div className="rounded-xl border border-line bg-canvas/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">Motor WASM</span>
            <Badge tone={engineTone[state.engineStatus] ?? 'neutral'} dot pulse={state.engineStatus === 'initializing'}>
              {ENGINE_STATUS_LABELS[state.engineStatus]}
            </Badge>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">Modelo</span>
            <Badge tone={modelTone[state.modelStatus] ?? 'neutral'} dot pulse={state.modelStatus === 'downloading' || state.modelStatus === 'loading'}>
              {MODEL_STATUS_LABELS[state.modelStatus]}
            </Badge>
          </div>
          <div className="mt-3 flex items-center justify-between font-mono text-[9px] text-faint">
            <span>{state.apiVersion ? `API v${state.apiVersion}` : 'TinyASR'}</span>
            <span>{state.threads} hilo{state.threads === 1 ? '' : 's'}</span>
          </div>
        </div>
        <div className="flex items-start gap-2 px-1 text-[10px] leading-relaxed text-faint">
          <Icon name="shield" size={13} className="mt-0.5 shrink-0 text-accent/60" />
          <span>Audio, texto e historial permanecen en este navegador. Sin backend.</span>
        </div>
      </div>
    </div>
  );
}
