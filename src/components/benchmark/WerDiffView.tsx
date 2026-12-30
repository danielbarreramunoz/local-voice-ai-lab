import type { ReactNode } from 'react';
import { formatWer } from '../../lib/format';
import type { WerOperation, WerResult } from '../../types/wer';

export interface WerDiffViewProps {
  result: WerResult;
}

function operationChip(operation: WerOperation, index: number): ReactNode {
  if (operation.type === 'correct') {
    return (
      <span
        key={index}
        data-op="correct"
        title="Acierto"
        className="inline-flex items-center rounded-md border border-line bg-panel-2 px-2 py-1 text-xs text-ink"
      >
        {operation.ref}
      </span>
    );
  }
  if (operation.type === 'substitution') {
    return (
      <span
        key={index}
        data-op="substitution"
        title={`Sustitución: ${operation.ref ?? ''} → ${operation.hyp ?? ''}`}
        className="inline-flex items-center gap-1 rounded-md border border-rose/35 bg-rose/10 px-2 py-1 text-xs"
      >
        <span className="text-rose line-through decoration-rose/70">{operation.ref}</span>
        <span className="text-faint">→</span>
        <span className="font-medium text-ink">{operation.hyp}</span>
      </span>
    );
  }
  if (operation.type === 'deletion') {
    return (
      <span
        key={index}
        data-op="deletion"
        title={`Eliminación: falta «${operation.ref ?? ''}»`}
        className="inline-flex items-center gap-1 rounded-md border border-amber/35 bg-amber/10 px-2 py-1 text-xs text-amber"
      >
        <span aria-hidden="true" className="font-mono text-[10px] opacity-70">−</span>
        <span className="line-through decoration-amber/70">{operation.ref}</span>
      </span>
    );
  }
  return (
    <span
      key={index}
      data-op="insertion"
      title={`Inserción: sobra «${operation.hyp ?? ''}»`}
      className="inline-flex items-center gap-1 rounded-md border border-accent/35 bg-accent/10 px-2 py-1 text-xs text-accent"
    >
      <span aria-hidden="true" className="font-mono text-[10px] opacity-80">+</span>
      <span>{operation.hyp}</span>
    </span>
  );
}

function SummaryStat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
      <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">{label}</p>
      <p className={`mt-1 text-base font-semibold tabular-nums ${accent ?? 'text-ink'}`}>{value}</p>
    </div>
  );
}

export function WerDiffView({ result }: WerDiffViewProps) {
  const errorsOnly = result.operations.filter((operation) => operation.type !== 'correct');
  const hasReference = result.referenceWords > 0;

  return (
    <div className="space-y-5" data-testid="wer-diff">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-accent/25 bg-accent/[0.07] px-3 py-2.5">
          <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-accent/80">WER</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-accent tabular-nums" data-testid="latest-wer">
            {formatWer(result.wer)}
          </p>
        </div>
        <SummaryStat label="Sustituciones (S)" value={String(result.substitutions)} accent="text-rose" />
        <SummaryStat label="Eliminaciones (D)" value={String(result.deletions)} accent="text-amber" />
        <SummaryStat label="Inserciones (I)" value={String(result.insertions)} accent="text-accent" />
        <SummaryStat label="Palabras ref. (N)" value={String(result.referenceWords)} />
        <SummaryStat label="Palabras hip." value={String(result.hypothesisWords)} />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
            Referencia normalizada
          </p>
          <div className="min-h-[56px] whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 font-mono text-xs leading-relaxed text-muted">
            {result.referenceNormalized || '(vacía)'}
          </div>
        </div>
        <div>
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
            Reconocido normalizado
          </p>
          <div className="min-h-[56px] whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 font-mono text-xs leading-relaxed text-muted">
            {result.hypothesisNormalized || '(vacío)'}
          </div>
        </div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
            Alineamiento a nivel de palabra
          </p>
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-faint">
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-sm border border-line bg-panel-2" /> acierto
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-sm border border-rose/50 bg-rose/20" /> sustitución
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-sm border border-amber/50 bg-amber/20" /> eliminación
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-sm border border-accent/50 bg-accent/20" /> inserción
            </span>
          </div>
        </div>

        {!hasReference ? (
          <div className="rounded-xl border border-amber/30 bg-amber/10 px-3.5 py-3 text-xs leading-relaxed text-amber">
            La referencia no contiene palabras tras la normalización. El WER no está definido porque N = 0
            {result.insertions > 0
              ? `; hay ${result.insertions} inserción${result.insertions === 1 ? '' : 'es'} en el texto reconocido.`
              : '.'}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-line bg-canvas/40 p-3.5">
          {result.operations.map((operation, index) => operationChip(operation, index))}
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-faint">
          {errorsOnly.length === 0
            ? 'Sin errores: la hipótesis coincide palabra por palabra con la referencia normalizada.'
            : `${errorsOnly.length} error${errorsOnly.length === 1 ? '' : 'es'} identificado${errorsOnly.length === 1 ? '' : 's'}: ${result.substitutions} sustituciones, ${result.deletions} eliminaciones y ${result.insertions} inserciones.`}{' '}
          Fórmula aplicada: WER = (S + D + I) / N = ({result.substitutions} + {result.deletions} +{' '}
          {result.insertions}) / {result.referenceWords}.
        </p>
      </div>
    </div>
  );
}
