import { useMemo } from 'react';
import { Alert } from '../../components/common/Alert';
import { Badge, type BadgeTone } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { Icon } from '../../components/common/Icon';
import { LinkButton } from '../../components/common/LinkButton';
import { MetricCard } from '../../components/common/MetricCard';
import { PageHeader } from '../../components/common/PageHeader';
import { ProgressBar } from '../../components/common/ProgressBar';
import { TINYASR_MODEL } from '../../infrastructure/tinyasr/tinyasrAssets';
import { cn } from '../../lib/cn';
import {
  formatBytes,
  formatDateTime,
  formatLanguage,
  formatMs,
  formatRtf,
  formatSeconds,
  formatWer,
  truncate,
} from '../../lib/format';
import { average } from '../../lib/metrics';
import { categoryLabel } from '../benchmark/benchmarkCatalog';
import { useHistory } from '../transcription/HistoryProvider';
import {
  ENGINE_STATUS_LABELS,
  MODEL_STATUS_LABELS,
} from '../transcription/engineState';
import { useTinyAsr } from '../transcription/TinyAsrProvider';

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

function werTone(wer: number | null | undefined): string {
  if (wer === null || wer === undefined || !Number.isFinite(wer)) return 'text-muted';
  if (wer <= 0.1) return 'text-accent';
  if (wer <= 0.25) return 'text-amber';
  return 'text-rose';
}

export function DashboardPage() {
  const { state: engine, initEngine, loadModel } = useTinyAsr();
  const { records, loading, error, refresh } = useHistory();

  const summary = useMemo(() => {
    const rtfValues = records
      .map((record) => record.metrics.rtf)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const lastWerRecord = records.find(
      (record) => typeof record.wer?.wer === 'number' && Number.isFinite(record.wer.wer),
    );
    return {
      total: records.length,
      benchmarkCount: records.filter((record) => record.kind === 'benchmark').length,
      averageInferenceMs: average(records.map((record) => record.metrics.inferenceMs)),
      averageRtf: average(rtfValues),
      lastWerRecord,
      latest: records[0] ?? null,
      recent: records.slice(0, 5),
    };
  }, [records]);

  const engineReady = engine.engineStatus === 'ready';
  const modelBusy = engine.modelStatus === 'downloading' || engine.modelStatus === 'loading';
  const latest = summary.latest;
  const latestText = latest
    ? latest.kind === 'benchmark'
      ? latest.originalText
      : latest.editedText || latest.originalText
    : '';

  return (
    <div>
      <PageHeader
        eyebrow="01 · Panel de control"
        title="Dashboard"
        description="Estado en tiempo real del motor TinyASR, del modelo local y de las evaluaciones guardadas en IndexedDB. Sin backend y sin servicios externos."
        actions={
          <>
            <LinkButton href="#/recorder" variant="primary" icon="mic">
              Nueva grabación
            </LinkButton>
            <LinkButton href="#/benchmark" variant="secondary" icon="benchmark">
              Abrir benchmark
            </LinkButton>
          </>
        }
      />

      {error ? (
        <Alert
          tone="error"
          title="No se pudo leer el historial local"
          className="mb-5"
          action={
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => void refresh()}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Estado del motor"
          subtitle="TinyASR WebAssembly en un Web Worker dedicado (single-thread)."
          icon={<Icon name="cpu" size={18} />}
          actions={
            <Badge
              tone={engineTone[engine.engineStatus] ?? 'neutral'}
              dot
              pulse={engine.engineStatus === 'initializing'}
              testId="engine-status"
            >
              {ENGINE_STATUS_LABELS[engine.engineStatus]}
            </Badge>
          }
        >
          <div className="flex items-start gap-3">
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-xl border',
                engine.engineStatus === 'ready'
                  ? 'border-accent/25 bg-accent/10 text-accent'
                  : engine.engineStatus === 'error'
                    ? 'border-rose/30 bg-rose/10 text-rose'
                    : 'border-line-strong bg-panel-2 text-muted',
              )}
            >
              {engine.engineStatus === 'initializing' ? (
                <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <Icon name="cpu" size={19} />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">
                {engine.engineStatus === 'ready'
                  ? 'Motor listo para inferir'
                  : engine.engineStatus === 'initializing'
                    ? 'Inicializando WebAssembly…'
                    : engine.engineStatus === 'error'
                      ? 'El motor no pudo inicializarse'
                      : 'Motor en espera'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {engine.engineStatus === 'ready'
                  ? 'El binario oficial está instanciado y esperando peticiones. La UI nunca se bloquea durante la inferencia.'
                  : engine.engineStatus === 'initializing'
                    ? 'Se descarga, valida y compila el módulo WASM; relaxed SIMD se usa si el navegador lo soporta.'
                    : engine.engineStatus === 'error'
                      ? (engine.error?.message ?? 'Error desconocido al inicializar TinyASR.')
                      : 'El motor se inicializa automáticamente al cargar la aplicación.'}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">API TinyASR</p>
              <p className="mt-1 text-sm font-semibold text-ink">
                {engine.apiVersion !== null ? `v${engine.apiVersion}` : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Build WASM</p>
              <p className="mt-1 text-sm font-semibold text-ink">{engine.wasmVariant ?? '—'}</p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Hilos</p>
              <p className="mt-1 text-sm font-semibold text-ink">{engine.threads}</p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Init WASM</p>
              <p className="mt-1 text-sm font-semibold text-ink">{formatMs(engine.wasmInitMs)}</p>
            </div>
          </div>

          {engine.engineStatus === 'error' ? (
            <div className="mt-4">
              <Button
                size="sm"
                variant="secondary"
                icon="refresh"
                onClick={() => void initEngine().catch(() => undefined)}
              >
                Reintentar inicialización
              </Button>
            </div>
          ) : (
            <p className="mt-3 flex items-start gap-2 text-[10px] leading-relaxed text-faint">
              <Icon name="shield" size={13} className="mt-0.5 shrink-0 text-accent/60" />
              El binario WASM y el modelo se sirven desde este mismo origen. No hay peticiones a servicios de
              reconocimiento.
            </p>
          )}
        </Card>

        <Card
          title="Estado del modelo"
          subtitle={`${TINYASR_MODEL.name} · ${TINYASR_MODEL.file} · Silero VAD · tinypar`}
          icon={<Icon name="chip" size={18} />}
          actions={
            <Badge
              tone={modelTone[engine.modelStatus] ?? 'neutral'}
              dot
              pulse={modelBusy}
              testId="model-status"
            >
              {MODEL_STATUS_LABELS[engine.modelStatus]}
            </Badge>
          }
        >
          <div className="flex items-start gap-3">
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-xl border',
                engine.modelStatus === 'ready'
                  ? 'border-accent/25 bg-accent/10 text-accent'
                  : engine.modelStatus === 'error'
                    ? 'border-rose/30 bg-rose/10 text-rose'
                    : 'border-line-strong bg-panel-2 text-muted',
              )}
            >
              {modelBusy ? (
                <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <Icon name="chip" size={19} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">
                {engine.modelStatus === 'ready'
                  ? 'Modelo cargado en memoria WASM'
                  : engine.modelStatus === 'downloading'
                    ? 'Descargando y descomprimiendo activos…'
                    : engine.modelStatus === 'loading'
                      ? 'tinyasr_load: empaquetando el modelo…'
                      : engine.modelStatus === 'error'
                        ? 'El modelo no pudo cargarse'
                        : 'Modelo sin cargar'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {engine.modelStatus === 'ready'
                  ? `Idiomas del binario: ${engine.modelLangs.join(', ')}. La carga ocurre una sola vez por sesión del Worker.`
                  : engine.modelStatus === 'error'
                    ? (engine.error?.message ?? 'Error desconocido al cargar el modelo.')
                    : `Se descarga bajo demanda (${formatBytes(TINYASR_MODEL.expectedBytes)} gzip) y se carga en memoria WASM. La primera transcripción lo hace automáticamente.`}
              </p>
            </div>
          </div>

          {engine.modelStatus === 'downloading' ? (
            <ProgressBar
              className="mt-4"
              value={engine.download?.percent ?? null}
              label={
                engine.download
                  ? `Modelo ${formatBytes(engine.download.loadedBytes)} / ${formatBytes(engine.download.totalBytes)}`
                  : 'Descargando modelo'
              }
            />
          ) : null}
          {engine.modelStatus === 'loading' ? (
            <ProgressBar className="mt-4" value={null} label="Cargando en memoria WASM" />
          ) : null}

          {engine.modelStatus === 'ready' ? (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Modelo en WASM</p>
                <p className="mt-1 text-sm font-semibold text-ink">{formatBytes(engine.modelBytes)}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">tinyasr_load</p>
                <p className="mt-1 text-sm font-semibold text-ink">{formatMs(engine.modelLoadMs)}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Fetch + gunzip</p>
                <p className="mt-1 text-sm font-semibold text-ink">{formatMs(engine.modelFetchMs)}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">tinypar</p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {engine.paraEnabled ? 'Activo' : 'Inactivo'}
                </p>
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {engine.modelStatus === 'idle' ? (
              <Button
                size="sm"
                variant="secondary"
                icon="download"
                disabled={!engineReady}
                onClick={() => void loadModel().catch(() => undefined)}
              >
                Cargar modelo ahora
              </Button>
            ) : null}
            {engine.modelStatus === 'error' ? (
              <Button
                size="sm"
                variant="secondary"
                icon="refresh"
                disabled={!engineReady}
                onClick={() => void loadModel().catch(() => undefined)}
              >
                Reintentar carga
              </Button>
            ) : null}
            <Badge tone="neutral">Apache-2.0</Badge>
            <Badge tone="neutral">es · it · pt</Badge>
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total de transcripciones"
          value={loading && records.length === 0 ? '…' : summary.total}
          hint={
            summary.total > 0
              ? `${summary.benchmarkCount} de benchmark · ${summary.total - summary.benchmarkCount} de grabador`
              : 'Aún no hay ejecuciones guardadas'
          }
          icon={<Icon name="transcript" size={16} />}
          tone="blue"
          testId="metric-total-transcriptions"
        />
        <MetricCard
          label="Tiempo promedio de inferencia"
          value={formatMs(summary.averageInferenceMs)}
          hint={
            summary.averageRtf !== null
              ? `RTF promedio ${formatRtf(summary.averageRtf)} · ${(1 / Math.max(summary.averageRtf, 0.0001)).toFixed(1)}× tiempo real`
              : 'Sin ejecuciones todavía'
          }
          icon={<Icon name="activity" size={16} />}
          tone="accent"
          testId="metric-avg-inference"
        />
        <MetricCard
          label="Último resultado WER"
          value={formatWer(summary.lastWerRecord?.wer?.wer)}
          hint={
            summary.lastWerRecord
              ? `${summary.lastWerRecord.name ?? 'Transcripción'} · ${formatDateTime(summary.lastWerRecord.createdAt)}`
              : 'El WER aparece al ejecutar una prueba de benchmark'
          }
          icon={<Icon name="target" size={16} />}
          tone="amber"
          testId="metric-last-wer"
        />
        <MetricCard
          label="RTF promedio"
          value={formatRtf(summary.averageRtf)}
          hint="tiempo de inferencia / duración del audio"
          icon={<Icon name="clock" size={16} />}
          tone="rose"
          testId="metric-avg-rtf"
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)]">
        <Card
          title="Última transcripción"
          subtitle="El registro más reciente almacenado en IndexedDB (sin audio)."
          icon={<Icon name="wave" size={18} />}
          actions={
            <LinkButton href="#/transcriptions" variant="ghost" size="sm" icon="transcript">
              Ver historial
            </LinkButton>
          }
        >
          {latest ? (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={latest.kind === 'benchmark' ? 'violet' : 'accent'} dot>
                  {latest.kind === 'benchmark' ? 'Benchmark' : 'Grabación'}
                </Badge>
                {latest.kind === 'benchmark' ? (
                  <Badge tone="neutral">{categoryLabel(latest.category)}</Badge>
                ) : null}
                <Badge tone="neutral">{formatLanguage(latest.language)}</Badge>
                <span className="ml-auto text-xs text-faint">{formatDateTime(latest.createdAt)}</span>
              </div>
              {latest.name ? (
                <h3 className="mt-3 text-base font-semibold tracking-tight text-ink">{latest.name}</h3>
              ) : null}
              <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm leading-relaxed text-ink/90">
                {latestText || '(sin texto)'}
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-line bg-canvas/45 px-2.5 py-2">
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">Duración</dt>
                  <dd className="mt-1 font-mono text-xs font-medium text-ink">
                    {formatSeconds(latest.metrics.audioDurationSec, 1)}
                  </dd>
                </div>
                <div className="rounded-lg border border-line bg-canvas/45 px-2.5 py-2">
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">Inferencia</dt>
                  <dd className="mt-1 font-mono text-xs font-medium text-ink">
                    {formatMs(latest.metrics.inferenceMs)}
                  </dd>
                </div>
                <div className="rounded-lg border border-line bg-canvas/45 px-2.5 py-2">
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">RTF</dt>
                  <dd className="mt-1 font-mono text-xs font-medium text-ink">
                    {formatRtf(latest.metrics.rtf)}
                  </dd>
                </div>
                <div className="rounded-lg border border-line bg-canvas/45 px-2.5 py-2">
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">WER</dt>
                  <dd className={cn('mt-1 font-mono text-xs font-semibold', werTone(latest.wer?.wer))}>
                    {latest.wer ? formatWer(latest.wer.wer) : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <EmptyState
              icon="mic"
              title="Todavía no hay transcripciones"
              description="Graba tu primera frase con el micrófono. TinyASR la transcribirá localmente y el resultado aparecerá aquí y en el historial."
              action={
                <LinkButton href="#/recorder" variant="primary" size="sm" icon="mic">
                  Ir al grabador
                </LinkButton>
              }
            />
          )}
        </Card>

        <Card
          title="Actividad reciente"
          subtitle="Últimos cinco registros del laboratorio."
          icon={<Icon name="clock" size={18} />}
          bodyClassName="p-0"
          actions={
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              loading={loading}
              onClick={() => void refresh()}
            >
              Actualizar
            </Button>
          }
        >
          {summary.recent.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon="benchmark"
                title="Sin actividad aún"
                description="Cuando grabes o ejecutes pruebas de benchmark, verás aquí el resumen de cada ejecución."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-canvas/40 font-mono text-[10px] uppercase tracking-[0.12em] text-faint">
                    <th scope="col" className="px-4 py-2.5 font-medium">Tipo</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Texto</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Inferencia</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">WER</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recent.map((record) => {
                    const text =
                      record.kind === 'benchmark'
                        ? record.originalText
                        : record.editedText || record.originalText;
                    return (
                      <tr key={record.id} className="border-b border-line/60 last:border-b-0 hover:bg-panel-2/40">
                        <td className="px-4 py-3">
                          <Badge tone={record.kind === 'benchmark' ? 'violet' : 'accent'}>
                            {record.kind === 'benchmark' ? 'Benchmark' : 'Grabación'}
                          </Badge>
                        </td>
                        <td className="max-w-[260px] px-4 py-3">
                          <a
                            href="#/transcriptions"
                            className="block truncate text-xs text-ink hover:text-accent"
                            title={text}
                          >
                            {record.name ? `${record.name} — ` : ''}
                            {truncate(text || '(sin texto)', 64)}
                          </a>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted tabular-nums">
                          {formatMs(record.metrics.inferenceMs)}
                        </td>
                        <td className={cn('px-4 py-3 font-mono text-xs font-semibold tabular-nums', werTone(record.wer?.wer))}>
                          {record.wer ? formatWer(record.wer.wer) : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted">{formatDateTime(record.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
