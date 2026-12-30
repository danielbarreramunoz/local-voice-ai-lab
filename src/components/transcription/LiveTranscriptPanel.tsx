import { Alert } from '../common/Alert';
import { Badge, type BadgeTone } from '../common/Badge';
import { Button } from '../common/Button';
import { Card } from '../common/Card';
import { Icon } from '../common/Icon';
import { ProgressBar } from '../common/ProgressBar';
import { getLiveTranscriptText } from '../../features/transcription/liveTranscript';
import { formatBytes } from '../../lib/format';
import { cn } from '../../lib/cn';
import type { EngineState } from '../../types/engine';
import type { LivePhase, LiveTranscriptState } from '../../types/live';

export interface LiveTranscriptPanelProps {
  phase: LivePhase;
  transcript: LiveTranscriptState;
  error: string | null;
  engine: EngineState;
  hasRecordedAudio: boolean;
  onFinalize: () => void;
}

const phaseMeta: Record<
  LivePhase,
  { label: string; tone: BadgeTone; dot: boolean; pulse: boolean }
> = {
  idle: { label: 'En espera', tone: 'neutral', dot: false, pulse: false },
  starting: { label: 'Preparando sesión', tone: 'amber', dot: true, pulse: true },
  streaming: { label: 'En vivo', tone: 'rose', dot: true, pulse: true },
  paused: { label: 'En pausa', tone: 'amber', dot: true, pulse: false },
  finishing: { label: 'Finalizando', tone: 'blue', dot: true, pulse: true },
  error: { label: 'Error', tone: 'danger', dot: true, pulse: false },
};

export function LiveTranscriptPanel({
  phase,
  transcript,
  error,
  engine,
  hasRecordedAudio,
  onFinalize,
}: LiveTranscriptPanelProps) {
  const meta = phaseMeta[phase];
  const text = getLiveTranscriptText(transcript);
  const starting = phase === 'starting';

  return (
    <Card
      title="Transcripción en vivo"
      subtitle="TinyASR Session API · eventos parciales y commits en tiempo real dentro del Web Worker."
      icon={<Icon name="activity" size={18} />}
      actions={
        <Badge tone={meta.tone} dot={meta.dot} pulse={meta.pulse} testId="live-status">
          {meta.label}
        </Badge>
      }
    >
      <div className="space-y-4" data-testid="live-panel-body">
        {starting ? (
          <div className="flex flex-col items-center gap-3 py-3 text-center" data-testid="live-starting">
            <span className="flex size-11 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent">
              <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            </span>
            <div>
              <p className="text-sm font-medium text-ink">Preparando la sesión en vivo de TinyASR…</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Se inicializa el motor WASM, se carga el modelo si hace falta y se abre la sesión de streaming.
                El micrófono se abrirá cuando la sesión esté lista.
              </p>
            </div>
            {engine.modelStatus === 'downloading' ? (
              <ProgressBar
                className="w-full max-w-md"
                value={engine.download?.percent ?? null}
                label={
                  engine.download
                    ? `Modelo ${formatBytes(engine.download.loadedBytes)} / ${formatBytes(engine.download.totalBytes)}`
                    : 'Descargando modelo'
                }
              />
            ) : null}
            {engine.modelStatus === 'loading' ? (
              <ProgressBar className="w-full max-w-md" value={null} label="Cargando modelo en memoria WASM" />
            ) : null}
            {engine.engineStatus === 'initializing' ? (
              <ProgressBar className="w-full max-w-md" value={null} label="Inicializando motor WASM" />
            ) : null}
          </div>
        ) : null}

        {phase === 'error' && error ? (
          <Alert
            tone="error"
            title="La transcripción en vivo se detuvo"
            action={
              hasRecordedAudio ? (
                <Button size="sm" variant="secondary" icon="refresh" onClick={onFinalize}>
                  Consolidar con full-context
                </Button>
              ) : null
            }
          >
            {error}
          </Alert>
        ) : null}

        {!starting ? (
          <>
            <div
              data-testid="live-transcript"
              aria-live="polite"
              className={cn(
                'min-h-[112px] whitespace-pre-wrap break-words rounded-xl border border-line bg-canvas/55 p-4 text-base leading-relaxed',
                phase === 'error' && 'border-danger/25',
              )}
            >
              {text.hasContent ? (
                <>
                  {text.committedText ? (
                    <span data-testid="live-committed" className="text-ink">
                      {text.committedText}
                    </span>
                  ) : null}
                  {text.committedText && text.openText ? ' ' : null}
                  {text.openText ? (
                    <span data-testid="live-partial" className="text-muted">
                      {text.openText}
                    </span>
                  ) : null}
                  {(text.committedText || text.openText) && text.tailText ? ' ' : null}
                  {text.tailText ? (
                    <span data-testid="live-tail" className="text-faint">
                      {text.tailText}
                    </span>
                  ) : null}
                </>
              ) : (
                <span className="text-faint">
                  {phase === 'paused'
                    ? 'En pausa. Reanuda para seguir enviando audio a TinyASR.'
                    : phase === 'finishing'
                      ? 'Cerrando la sesión en vivo y drenando los eventos finales…'
                      : phase === 'error'
                        ? 'No se recibió texto antes del error.'
                        : 'Escuchando… habla y el texto aparecerá aquí en tiempo real.'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] leading-relaxed text-faint">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-ink/80" /> consolidado (commit)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-muted/70" /> parcial (puede cambiar)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-faint/60" /> cola de baja confianza
                </span>
              </div>
              {transcript.eou ? (
                <span className="font-mono">
                  fin de turno detectado · {transcript.eou.at.toFixed(1)} s · p={transcript.eou.p.toFixed(2)}
                </span>
              ) : null}
            </div>

            {phase === 'finishing' ? (
              <p className="flex items-center gap-2 text-xs text-muted">
                <span className="size-3.5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                Finalizando la sesión en vivo; después se ejecutará la pasada full-context de consolidación.
              </p>
            ) : null}

            {phase !== 'error' ? (
              <p className="text-[10px] leading-relaxed text-faint">
                El texto en vivo usa el pase streaming (greedy). Al detener, el audio completo se transcribe con
                la pasada full-context de TinyASR para obtener el resultado definitivo, los timestamps y las
                métricas RTF.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </Card>
  );
}
