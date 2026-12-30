import { cn } from '../../lib/cn';
import {
  formatMs,
  formatRtf,
  formatSeconds,
} from '../../lib/format';
import { realtimeFactor } from '../../lib/metrics';
import type { TimestampedWord, TranscriptionMetrics } from '../../types/transcription';

export interface MetricsPanelProps {
  metrics: TranscriptionMetrics;
  words?: readonly TimestampedWord[];
  className?: string;
  compact?: boolean;
}

interface MetricItem {
  label: string;
  value: string;
  hint: string;
  testId?: string;
  accent?: boolean;
}

export function MetricsPanel({ metrics, words, className, compact = false }: MetricsPanelProps) {
  const speed = realtimeFactor(metrics.rtf);
  const items: MetricItem[] = [
    {
      label: 'Duración del audio',
      value: formatSeconds(metrics.audioDurationSec, 2),
      hint: 'PCM mono · 16 kHz',
      testId: 'metric-duration',
    },
    {
      label: 'Inicialización WASM',
      value: formatMs(metrics.wasmInitMs),
      hint: 'fetch + compilación + instancia',
      testId: 'metric-wasm-init',
    },
    {
      label: 'Carga del modelo',
      value: formatMs(metrics.modelLoadMs),
      hint:
        metrics.modelFetchMs !== null
          ? `tinyasr_load · descarga+descompresión ${formatMs(metrics.modelFetchMs)}`
          : 'tinyasr_load',
      testId: 'metric-model-load',
    },
    {
      label: 'Inferencia',
      value: formatMs(metrics.inferenceMs),
      hint: 'file_new → file_free',
      testId: 'metric-inference',
      accent: true,
    },
    {
      label: 'RTF',
      value: formatRtf(metrics.rtf),
      hint: 'inferencia / duración',
      testId: 'metric-rtf',
      accent: true,
    },
    {
      label: 'Velocidad',
      value: speed === null ? '—' : `${speed.toFixed(1)}×`,
      hint: 'veces más rápido que tiempo real',
      testId: 'metric-speed',
    },
  ];

  return (
    <div className={cn('space-y-4', className)}>
      <div className={cn('grid gap-3', compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 xl:grid-cols-3')}>
        {items.map((item) => (
          <div
            key={item.label}
            data-testid={item.testId}
            className={cn(
              'rounded-xl border px-3.5 py-3',
              item.accent
                ? 'border-accent/20 bg-accent/[0.06]'
                : 'border-line bg-canvas/45',
            )}
          >
            <p className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-faint">
              {item.label}
            </p>
            <p
              className={cn(
                'mt-1.5 text-lg font-semibold tracking-tight tabular-nums',
                item.accent ? 'text-accent' : 'text-ink',
              )}
            >
              {item.value}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-faint">{item.hint}</p>
          </div>
        ))}
      </div>

      {words && words.length > 0 ? (
        <details className="group rounded-xl border border-line bg-canvas/40">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs text-muted transition-colors hover:text-ink">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em]">
              Timestamps de TinyASR · {words.length} unidades
            </span>
            <span className="font-mono text-[10px] text-faint group-open:hidden">Mostrar</span>
            <span className="hidden font-mono text-[10px] text-faint group-open:inline">Ocultar</span>
          </summary>
          <div className="max-h-52 overflow-y-auto border-t border-line/70 px-4 py-3">
            <div className="flex flex-wrap gap-1.5">
              {words.map((word, index) => (
                <span
                  key={`${index}-${word.start}-${word.text}`}
                  className="inline-flex items-baseline gap-1.5 rounded-md border border-line bg-panel-2/70 px-2 py-1 text-xs text-ink"
                >
                  <span>{word.text === '\n' ? '¶' : word.text}</span>
                  <span className="font-mono text-[9px] text-faint tabular-nums">
                    {word.start.toFixed(2)}–{word.end.toFixed(2)}s
                  </span>
                </span>
              ))}
            </div>
          </div>
        </details>
      ) : null}
    </div>
  );
}
