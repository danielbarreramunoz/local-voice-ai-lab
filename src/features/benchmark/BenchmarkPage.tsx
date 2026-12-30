import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { Alert } from '../../components/common/Alert';
import { Badge, type BadgeTone } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { Icon } from '../../components/common/Icon';
import { MetricCard } from '../../components/common/MetricCard';
import { PageHeader } from '../../components/common/PageHeader';
import { ProgressBar } from '../../components/common/ProgressBar';
import { Toggle } from '../../components/common/Toggle';
import {
  inputClass,
  labelClass,
  selectClass,
  textareaClass,
} from '../../components/common/formStyles';
import { MetricsPanel } from '../../components/transcription/MetricsPanel';
import { WerDiffView } from '../../components/benchmark/WerDiffView';
import { useRecorder } from '../../hooks/useRecorder';
import { decodeAudioFileToMono16k } from '../../infrastructure/audio/decodeAudio';
import { createWavBlob } from '../../infrastructure/audio/wav';
import { enhanceVoiceAudio } from '../../infrastructure/audio/voiceEnhancement';
import { cn } from '../../lib/cn';
import {
  formatDateTime,
  formatDuration,
  formatMs,
  formatRtf,
  formatSeconds,
  formatWer,
  formatLanguage,
} from '../../lib/format';
import { average } from '../../lib/metrics';
import { calculateWer } from '../../lib/wer';
import {
  BENCHMARK_CATEGORIES,
  BENCHMARK_TEMPLATES,
  categoryLabel,
  categoryTone,
} from './benchmarkCatalog';
import type { BenchmarkCategoryId } from '../../types/benchmark';
import type { RecorderPhase } from '../../types/recorder';
import type { TranscriptionRecord } from '../../types/transcription';
import { useSettings } from '../settings/SettingsProvider';
import { useHistory } from '../transcription/HistoryProvider';
import { createBenchmarkRecord } from '../transcription/recordBuilders';
import { useTinyAsr } from '../transcription/TinyAsrProvider';

type AudioMode = 'record' | 'upload';

interface PendingAudio {
  source: 'recorder' | 'upload';
  audio: Float32Array;
  durationSec: number;
  fileName?: string;
  playbackUrl: string;
  /** Ganancia de normalización aplicada al audio, si corresponde. */
  gainDb?: number | null;
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function werColor(wer: number | null | undefined): string {
  if (wer === null || wer === undefined || !Number.isFinite(wer)) return 'text-muted';
  if (wer <= 0.1) return 'text-accent';
  if (wer <= 0.25) return 'text-amber';
  return 'text-rose';
}

function werBadgeTone(wer: number | null | undefined): BadgeTone {
  if (wer === null || wer === undefined || !Number.isFinite(wer)) return 'neutral';
  if (wer <= 0.1) return 'accent';
  if (wer <= 0.25) return 'amber';
  return 'rose';
}

const recorderPhaseLabel: Record<RecorderPhase, string> = {
  idle: 'Sin grabar',
  requesting: 'Solicitando micrófono',
  importing: 'Importando audio',
  recording: 'Grabando',
  paused: 'En pausa',
  stopping: 'Procesando audio',
  ready: 'Grabación lista',
  error: 'Error de captura',
};

const recorderPhaseTone: Record<RecorderPhase, BadgeTone> = {
  idle: 'neutral',
  requesting: 'amber',
  importing: 'amber',
  recording: 'rose',
  paused: 'amber',
  stopping: 'blue',
  ready: 'accent',
  error: 'danger',
};

export function BenchmarkPage() {
  const { settings, setNormalization } = useSettings();
  const { state: engine, transcribe } = useTinyAsr();
  const { records, addRecord, deleteRecord } = useHistory();
  const recorder = useRecorder();

  // --- Formulario de prueba ---
  const [name, setName] = useState('');
  const [category, setCategory] = useState<BenchmarkCategoryId>('es-neutral');
  const [expectedText, setExpectedText] = useState('');
  const [audioMode, setAudioMode] = useState<AudioMode>('record');
  const [pendingAudio, setPendingAudio] = useState<PendingAudio | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [latestRecord, setLatestRecord] = useState<TranscriptionRecord | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const pendingUrlRef = useRef<string | null>(null);
  const recorderWantedRef = useRef(false);
  const runIdRef = useRef(0);
  const mountedRef = useRef(true);

  const replacePendingAudio = useCallback((next: PendingAudio | null): void => {
    if (pendingUrlRef.current) URL.revokeObjectURL(pendingUrlRef.current);
    pendingUrlRef.current = next?.playbackUrl ?? null;
    setPendingAudio(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      if (pendingUrlRef.current) {
        URL.revokeObjectURL(pendingUrlRef.current);
        pendingUrlRef.current = null;
      }
    };
  }, []);

  const template = BENCHMARK_TEMPLATES[category];
  const recorderActive =
    recorder.phase === 'requesting' ||
    recorder.phase === 'recording' ||
    recorder.phase === 'paused' ||
    recorder.phase === 'stopping';

  // Al terminar una grabación del benchmark, se convierte en el audio pendiente.
  useEffect(() => {
    if (recorder.phase === 'error') {
      recorderWantedRef.current = false;
      return;
    }
    if (!recorderWantedRef.current || recorder.phase !== 'ready' || !recorder.audio) return;
    recorderWantedRef.current = false;
    const url = URL.createObjectURL(createWavBlob(recorder.audio));
    replacePendingAudio({
      source: 'recorder',
      audio: recorder.audio,
      durationSec: recorder.audio.length / 16000,
      playbackUrl: url,
      gainDb: recorder.enhancement?.gainDb ?? null,
    });
  }, [recorder.phase, recorder.audio, recorder.enhancement, replacePendingAudio]);

  const benchmarkRecords = useMemo(
    () => records.filter((record) => record.kind === 'benchmark'),
    [records],
  );

  const tableRecords = useMemo(() => {
    const saved = benchmarkRecords;
    if (latestRecord && !saved.some((record) => record.id === latestRecord.id)) {
      return [latestRecord, ...saved].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return saved;
  }, [benchmarkRecords, latestRecord]);

  const stats = useMemo(() => {
    const werValues = tableRecords
      .map((record) => record.wer?.wer)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const rtfValues = tableRecords
      .map((record) => record.metrics.rtf)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    return {
      total: tableRecords.length,
      averageWer: average(werValues),
      bestWer: werValues.length > 0 ? Math.min(...werValues) : null,
      averageRtf: average(rtfValues),
    };
  }, [tableRecords]);

  const selectedRecord = useMemo(
    () => tableRecords.find((record) => record.id === selectedId) ?? null,
    [tableRecords, selectedId],
  );

  const selectedWer = useMemo(() => {
    if (!selectedRecord || selectedRecord.kind !== 'benchmark') return null;
    if (selectedRecord.referenceText === undefined) return null;
    return calculateWer(
      selectedRecord.referenceText,
      selectedRecord.originalText,
      selectedRecord.wer?.normalization ?? settings.normalization,
    );
  }, [selectedRecord, settings.normalization]);

  const handleRecordStart = (): void => {
    if (recorderActive) return;
    recorderWantedRef.current = true;
    setAudioError(null);
    replacePendingAudio(null);
    void recorder.start();
  };

  const handleRecordStop = (): void => {
    recorderWantedRef.current = true;
    void recorder.stop();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    setAudioError(null);
    setDecoding(true);
    try {
      const rawPcm = await decodeAudioFileToMono16k(file);
      if (rawPcm.length < 800) {
        throw new Error('El audio es demasiado corto (menos de 0,05 s). Carga una grabación con voz.');
      }
      const enhanced = enhanceVoiceAudio(rawPcm, { enabled: settings.normalizeVolume });
      const pcm = enhanced.audio;
      const url = URL.createObjectURL(createWavBlob(pcm));
      replacePendingAudio({
        source: 'upload',
        audio: pcm,
        durationSec: pcm.length / 16000,
        fileName: file.name,
        playbackUrl: url,
        gainDb: enhanced.applied ? enhanced.gainDb : null,
      });
    } catch (error) {
      setAudioError(toMessage(error));
    } finally {
      if (mountedRef.current) setDecoding(false);
    }
  };

  const handleUseTemplate = (): void => {
    setExpectedText(template.text);
    setFormError(null);
  };

  const handleRun = async (): Promise<void> => {
    const trimmedName = name.trim();
    const trimmedExpected = expectedText.trim();

    if (decoding) {
      setFormError('Espera a que termine la decodificación del audio antes de ejecutar.');
      return;
    }
    if (!trimmedName) {
      setFormError('Escribe un nombre para la prueba (por ejemplo, «Chileno · modismos 01»).');
      return;
    }
    if (!trimmedExpected) {
      setFormError('Escribe el texto esperado: es la referencia contra la que se calcula el WER.');
      return;
    }
    if (!pendingAudio) {
      setFormError('Añade audio antes de ejecutar: graba con el micrófono o carga un archivo.');
      return;
    }
    if (running) return;

    const runId = ++runIdRef.current;
    const audioToUse = pendingAudio;
    setFormError(null);
    setRunError(null);
    setSaveError(null);
    setRunning(true);

    try {
      const completed = await transcribe(audioToUse.audio, {
        language: settings.language,
        beam: settings.beam,
      });
      if (runId !== runIdRef.current || !mountedRef.current) return;

      const werResult = calculateWer(trimmedExpected, completed.text, settings.normalization);
      const record = createBenchmarkRecord({
        name: trimmedName,
        category,
        referenceText: trimmedExpected,
        wer: werResult,
        completed,
        source: audioToUse.source,
        fileName: audioToUse.fileName,
      });

      setLatestRecord(record);
      setSelectedId(record.id);

      try {
        await addRecord(record);
      } catch (error) {
        if (runId === runIdRef.current && mountedRef.current) setSaveError(toMessage(error));
      }
    } catch (error) {
      if (runId === runIdRef.current && mountedRef.current) setRunError(toMessage(error));
    } finally {
      if (runId === runIdRef.current && mountedRef.current) setRunning(false);
    }
  };

  const handleDelete = async (id: string): Promise<void> => {
    try {
      await deleteRecord(id);
      if (selectedId === id) setSelectedId(null);
      if (latestRecord?.id === id) setLatestRecord(null);
    } catch (error) {
      setRunError(toMessage(error));
    }
  };

  const isEngineBusy =
    engine.engineStatus === 'initializing' ||
    engine.modelStatus === 'downloading' ||
    engine.modelStatus === 'loading';
  const runLabel = !running
    ? 'Ejecutar benchmark'
    : engine.modelStatus === 'downloading'
      ? 'Descargando modelo…'
      : engine.modelStatus === 'loading' || engine.engineStatus === 'initializing'
        ? 'Cargando modelo…'
        : 'Transcribiendo…';

  return (
    <div>
      <PageHeader
        eyebrow="04 · Evaluación WER"
        title="Benchmark Laboratory"
        description="Crea pruebas con texto de referencia, ejecuta TinyASR real sobre audios grabados o cargados y compara la hipótesis con la referencia usando WER configurable, RTF y métricas separadas."
        actions={
          <>
            <Badge tone="accent" dot>
              TinyASR real · WASM local
            </Badge>
            <Badge tone="neutral">{BENCHMARK_CATEGORIES.length} categorías</Badge>
          </>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Pruebas ejecutadas"
          value={stats.total}
          hint="Resultados persistidos en IndexedDB"
          icon={<Icon name="benchmark" size={16} />}
          tone="blue"
          testId="benchmark-total"
        />
        <MetricCard
          label="WER promedio"
          value={formatWer(stats.averageWer)}
          hint="Media de pruebas con N > 0"
          icon={<Icon name="target" size={16} />}
          tone="amber"
          testId="benchmark-avg-wer"
        />
        <MetricCard
          label="Mejor WER"
          value={formatWer(stats.bestWer)}
          hint="Mínimo observado en el conjunto"
          icon={<Icon name="check" size={16} />}
          tone="accent"
          testId="benchmark-best-wer"
        />
        <MetricCard
          label="RTF promedio"
          value={formatRtf(stats.averageRtf)}
          hint="Inferencia / duración del audio"
          icon={<Icon name="activity" size={16} />}
          tone="rose"
          testId="benchmark-avg-rtf"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <Card
          title="Nueva prueba"
          subtitle="Define nombre, categoría y referencia. Luego graba o carga el audio de la prueba."
          icon={<Icon name="benchmark" size={18} />}
          actions={<Badge tone="neutral">{formatLanguage(settings.language)} · beam {settings.beam}</Badge>}
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleRun();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
              <div>
                <label htmlFor="benchmark-name" className={labelClass}>
                  Nombre de la prueba
                </label>
                <input
                  id="benchmark-name"
                  data-testid="benchmark-name"
                  className={inputClass}
                  type="text"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setFormError(null);
                  }}
                  placeholder="Ej. Chileno · modismos 01"
                  autoComplete="off"
                />
              </div>
              <div>
                <label htmlFor="benchmark-category" className={labelClass}>
                  Categoría
                </label>
                <div className="relative">
                  <select
                    id="benchmark-category"
                    data-testid="benchmark-category"
                    className={selectClass}
                    value={category}
                    onChange={(event) => setCategory(event.target.value as BenchmarkCategoryId)}
                  >
                    {BENCHMARK_CATEGORIES.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <Icon
                    name="chevronRight"
                    size={15}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-faint"
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="benchmark-reference" className={cn(labelClass, 'mb-0')}>
                  Texto esperado (referencia)
                </label>
                <Button size="sm" variant="ghost" icon="transcript" onClick={handleUseTemplate}>
                  Usar frase de ejemplo
                </Button>
              </div>
              <textarea
                id="benchmark-reference"
                data-testid="benchmark-reference"
                className={textareaClass}
                rows={3}
                value={expectedText}
                onChange={(event) => {
                  setExpectedText(event.target.value);
                  setFormError(null);
                }}
                placeholder="Escribe exactamente lo que se dice en el audio de la prueba…"
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                <span className="text-faint">Tip · {categoryLabel(category)}:</span> {template.tip}
              </p>
            </div>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className={cn(labelClass, 'mb-0')}>Audio de la prueba</span>
                <div
                  role="tablist"
                  aria-label="Origen del audio"
                  className="inline-flex rounded-xl border border-line bg-canvas/60 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={audioMode === 'record'}
                    onClick={() => setAudioMode('record')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                      audioMode === 'record'
                        ? 'bg-accent/15 text-accent'
                        : 'text-muted hover:text-ink',
                    )}
                  >
                    <Icon name="mic" size={13} />
                    Grabar
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={audioMode === 'upload'}
                    disabled={recorderActive}
                    onClick={() => setAudioMode('upload')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                      audioMode === 'upload'
                        ? 'bg-accent/15 text-accent'
                        : 'text-muted hover:text-ink',
                    )}
                  >
                    <Icon name="upload" size={13} />
                    Cargar archivo
                  </button>
                </div>
              </div>

              {audioMode === 'record' ? (
                <div className="rounded-xl border border-line bg-canvas/45 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Badge
                        tone={recorderPhaseTone[recorder.phase]}
                        dot
                        pulse={recorder.phase === 'recording'}
                      >
                        {recorderPhaseLabel[recorder.phase]}
                      </Badge>
                      <span
                        data-testid="benchmark-recording-timer"
                        className="font-mono text-lg font-semibold tabular-nums text-ink"
                      >
                        {formatDuration(recorder.durationSec)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {recorder.permissionState !== 'granted' &&
                      recorder.phase !== 'recording' &&
                      recorder.phase !== 'paused' ? (
                        <Button
                          size="sm"
                          variant="subtle"
                          icon="shield"
                          loading={recorder.permissionState === 'requesting'}
                          disabled={!recorder.isSupported}
                          onClick={() => void recorder.requestPermission()}
                        >
                          Permiso de micrófono
                        </Button>
                      ) : null}
                      {recorder.phase === 'idle' ||
                      recorder.phase === 'ready' ||
                      recorder.phase === 'error' ||
                      recorder.phase === 'requesting' ? (
                        <Button
                          data-testid="benchmark-record-button"
                          size="sm"
                          variant="primary"
                          icon="mic"
                          loading={recorder.phase === 'requesting'}
                          disabled={!recorder.isSupported || recorder.phase === 'requesting'}
                          onClick={handleRecordStart}
                        >
                          Grabar
                        </Button>
                      ) : null}
                      {recorder.phase === 'recording' ? (
                        <>
                          <Button size="sm" icon="pause" onClick={() => void recorder.pause()}>
                            Pausar
                          </Button>
                          <Button
                            data-testid="benchmark-stop-button"
                            size="sm"
                            variant="primary"
                            icon="stop"
                            iconFilled
                            onClick={handleRecordStop}
                          >
                            Detener
                          </Button>
                        </>
                      ) : null}
                      {recorder.phase === 'paused' ? (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            icon="play"
                            iconFilled
                            onClick={() => void recorder.resume()}
                          >
                            Reanudar
                          </Button>
                          <Button
                            data-testid="benchmark-stop-button"
                            size="sm"
                            variant="danger"
                            icon="stop"
                            iconFilled
                            onClick={handleRecordStop}
                          >
                            Detener
                          </Button>
                        </>
                      ) : null}
                      {recorder.phase === 'stopping' ? (
                        <Button size="sm" loading disabled>
                          Procesando audio…
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <Icon name="info" size={13} className="text-faint" />
                    <span>
                      Graba la frase de la prueba y pulsa Detener. El audio quedará listo abajo; aún no se
                      ejecuta TinyASR hasta que solicites el benchmark.
                    </span>
                  </div>
                  {!recorder.isSupported ? (
                    <p className="mt-2 text-xs text-rose">
                      Este navegador no soporta captura de micrófono; usa la pestaña «Cargar archivo».
                    </p>
                  ) : null}
                  {recorder.error ? (
                    <Alert tone="error" className="mt-3">
                      {recorder.error}
                    </Alert>
                  ) : null}
                </div>
              ) : (
                <label
                  className={cn(
                    'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-canvas/45 px-4 py-7 text-center transition-colors hover:border-accent/50',
                    decoding && 'pointer-events-none opacity-60',
                  )}
                >
                  <input
                    type="file"
                    accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.webm"
                    className="sr-only"
                    aria-label="Archivo de audio"
                    disabled={decoding}
                    onChange={(event) => void handleFileChange(event)}
                  />
                  {decoding ? (
                    <span className="size-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                  ) : (
                    <Icon name="upload" size={22} className="text-accent" />
                  )}
                  <span className="text-sm font-medium text-ink">
                    {decoding ? 'Decodificando audio…' : 'Seleccionar archivo de audio'}
                  </span>
                  <span className="text-xs leading-relaxed text-muted">
                    WAV, MP3, OGG, M4A… El navegador lo decodifica y convierte a mono 16 kHz.
                  </span>
                </label>
              )}

              {audioError ? (
                <Alert tone="error" className="mt-3" title="No se pudo preparar el audio">
                  {audioError}
                </Alert>
              ) : null}

              {pendingAudio ? (
                <div
                  data-testid="pending-audio"
                  className="mt-3 rounded-xl border border-accent/25 bg-accent/[0.05] p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-2 text-sm font-medium text-ink">
                        <Icon name="check" size={15} className="text-accent" />
                        Audio listo para evaluar
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {pendingAudio.source === 'upload'
                          ? `Archivo: ${pendingAudio.fileName ?? 'audio'}`
                          : 'Grabación de micrófono'}{' '}
                        · <span className="text-ink">{formatSeconds(pendingAudio.durationSec, 2)}</span> · PCM
                        mono 16 kHz
                        {pendingAudio.gainDb !== null && pendingAudio.gainDb !== undefined ? (
                          <>
                            {' '}
                            ·{' '}
                            <span className="text-accent">
                              volumen {pendingAudio.gainDb >= 0 ? '+' : ''}
                              {pendingAudio.gainDb.toFixed(1)} dB
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="trash"
                      disabled={running}
                      onClick={() => replacePendingAudio(null)}
                    >
                      Quitar audio
                    </Button>
                  </div>
                  <audio controls src={pendingAudio.playbackUrl} className="mt-2 h-9 w-full" />
                </div>
              ) : null}
            </div>

            {formError ? (
              <Alert tone="warning" title="Falta completar la prueba">
                {formError}
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 border-t border-line/70 pt-4">
              <Button
                data-testid="run-benchmark"
                type="submit"
                variant="primary"
                icon="play"
                iconFilled
                loading={running}
                disabled={running}
              >
                {runLabel}
              </Button>
              <span className="text-xs leading-relaxed text-muted">
                {running
                  ? isEngineBusy
                    ? 'Preparando el modelo TinyASR (solo ocurre la primera vez en esta sesión).'
                    : 'TinyASR está transcribiendo el audio en el Web Worker.'
                  : 'Ejecuta TinyASR real, calcula el WER y guarda la prueba en IndexedDB.'}
              </span>
            </div>

            {running && isEngineBusy ? (
              <div className="rounded-xl border border-line bg-canvas/45 p-3.5">
                {engine.engineStatus === 'initializing' ? (
                  <ProgressBar value={null} label="Inicializando motor WASM" />
                ) : engine.modelStatus === 'downloading' ? (
                  <ProgressBar
                    value={engine.download?.percent ?? null}
                    label={
                      engine.download
                        ? `Descargando modelo ${Math.round(engine.download.percent ?? 0)}%`
                        : 'Descargando modelo'
                    }
                  />
                ) : (
                  <ProgressBar value={null} label="Cargando modelo en memoria WASM" />
                )}
              </div>
            ) : null}

            {runError ? (
              <Alert tone="error" title="La ejecución del benchmark falló">
                {runError}
              </Alert>
            ) : null}
          </form>
        </Card>

        <div className="space-y-5">
          <Card
            title="Normalización del WER"
            subtitle="Se aplica antes de tokenizar referencia e hipótesis. Los cambios afectan las próximas ejecuciones."
            icon={<Icon name="settings" size={18} />}
          >
            <div className="space-y-1.5">
              <Toggle
                label="Minúsculas"
                description="«Hola» y «hola» son la misma palabra."
                checked={settings.normalization.lowercase}
                onChange={(checked) => setNormalization({ lowercase: checked })}
              />
              <Toggle
                label="Quitar puntuación"
                description="Elimina signos Unicode: ¿ ¡ . , ; : « » …"
                checked={settings.normalization.removePunctuation}
                onChange={(checked) => setNormalization({ removePunctuation: checked })}
              />
              <Toggle
                label="Colapsar espacios"
                description="Reduce espacios y saltos de línea a un separador."
                checked={settings.normalization.collapseWhitespace}
                onChange={(checked) => setNormalization({ collapseWhitespace: checked })}
              />
              <Toggle
                label="Quitar acentos"
                description="Normaliza diacríticos: «cachái» → «cachai», «ñ» → «n»."
                checked={settings.normalization.removeAccents}
                onChange={(checked) => setNormalization({ removeAccents: checked })}
              />
            </div>
            <p className="mt-3 border-t border-line/70 pt-3 text-[10px] leading-relaxed text-faint">
              Cada prueba guarda la normalización usada al ejecutarse. Cambiar estos interruptores no reescribe
              resultados anteriores: vuelve a ejecutar la prueba para recalcular su WER.
            </p>
          </Card>

          <Card
            title="Metodología express"
            subtitle="Dos métricas distintas para dos preguntas distintas."
            icon={<Icon name="target" size={18} />}
          >
            <div className="space-y-4">
              <div>
                <p className="font-mono text-sm text-accent">WER = (S + D + I) / N</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Distancia de edición a nivel de palabras entre referencia e hipótesis. S: sustituciones, D:
                  eliminaciones, I: inserciones, N: palabras de referencia.
                </p>
              </div>
              <div>
                <p className="font-mono text-sm text-accent">RTF = t_inferencia / t_audio</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Tiempo de la pasada de transcripción dividido por la duración del audio. Un RTF de 0,10
                  equivale a 10× tiempo real.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/45 p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                  Configuración activa de TinyASR
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone="neutral">idioma {settings.language}</Badge>
                  <Badge tone="neutral">beam {settings.beam}</Badge>
                  <Badge tone="neutral">modelo en-es-it-pt</Badge>
                </div>
                <a
                  href="#/settings"
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-strong"
                >
                  Cambiar idioma o beam en Settings
                  <Icon name="arrowRight" size={13} />
                </a>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-6">
        <Card
          title={selectedRecord ? selectedRecord.name ?? 'Comparación y errores' : 'Comparación y errores'}
          subtitle={
            selectedRecord
              ? `${categoryLabel(selectedRecord.category)} · ${formatDateTime(selectedRecord.createdAt)} · idioma ${selectedRecord.language} · beam ${selectedRecord.beam} · fuente ${
                  selectedRecord.source === 'upload' ? 'archivo' : 'micrófono'
                }`
              : 'Ejecuta una prueba o selecciona una fila de la tabla para ver el alineamiento y las métricas.'
          }
          icon={<Icon name="target" size={18} />}
          actions={
            selectedRecord ? (
              <>
                <Badge tone={werBadgeTone(selectedRecord.wer?.wer)}>
                  WER {formatWer(selectedRecord.wer?.wer)}
                </Badge>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="trash"
                  onClick={() => void handleDelete(selectedRecord.id)}
                >
                  Eliminar
                </Button>
              </>
            ) : null
          }
        >
          {selectedRecord && selectedWer ? (
            <div className="space-y-5" data-testid="benchmark-detail">
              {saveError && selectedRecord.id === latestRecord?.id ? (
                <Alert tone="warning" title="Resultado visible pero no persistido">
                  {saveError}
                </Alert>
              ) : null}

              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                    Texto esperado (original)
                  </p>
                  <div className="min-h-[60px] whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 text-sm leading-relaxed text-ink">
                    {selectedRecord.referenceText}
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                    Texto reconocido por TinyASR (original)
                  </p>
                  <div
                    data-testid="selected-recognized"
                    className="min-h-[60px] whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 text-sm leading-relaxed text-ink"
                  >
                    {selectedRecord.originalText || '(TinyASR no devolvió texto para este audio)'}
                  </div>
                </div>
              </div>

              <WerDiffView result={selectedWer} />

              <div className="border-t border-line/70 pt-4">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                  Métricas de la ejecución
                </p>
                <MetricsPanel metrics={selectedRecord.metrics} words={selectedRecord.words} compact />
              </div>
            </div>
          ) : (
            <EmptyState
              icon="target"
              title="Sin prueba seleccionada"
              description="Completa el formulario y pulsa «Ejecutar benchmark». El resultado mostrará la comparación palabra por palabra, los errores S/D/I y las métricas de TinyASR."
            />
          )}
        </Card>
      </div>

      <div className="mt-6">
        <Card
          title="Resultados del benchmark"
          subtitle="Cada fila corresponde a una ejecución real de TinyASR; no hay resultados simulados."
          icon={<Icon name="transcript" size={18} />}
          actions={<Badge tone="neutral">{tableRecords.length} prueba{tableRecords.length === 1 ? '' : 's'}</Badge>}
          bodyClassName="p-0"
        >
          {tableRecords.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon="benchmark"
                title="Todavía no hay pruebas ejecutadas"
                description="Crea tu primera prueba arriba. Puedes usar una frase de ejemplo por categoría o escribir tu propia referencia."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-canvas/40 font-mono text-[10px] uppercase tracking-[0.12em] text-faint">
                    <th scope="col" className="px-4 py-3 font-medium">Prueba</th>
                    <th scope="col" className="px-4 py-3 font-medium">Categoría</th>
                    <th scope="col" className="px-4 py-3 font-medium">WER</th>
                    <th scope="col" className="px-4 py-3 font-medium">Duración</th>
                    <th scope="col" className="px-4 py-3 font-medium">Inferencia</th>
                    <th scope="col" className="px-4 py-3 font-medium">RTF</th>
                    <th scope="col" className="px-4 py-3 font-medium">Fecha</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRecords.map((record) => (
                    <tr
                      key={record.id}
                      data-testid="benchmark-row"
                      className={cn(
                        'border-b border-line/60 transition-colors last:border-b-0',
                        selectedId === record.id ? 'bg-accent/[0.06]' : 'hover:bg-panel-2/40',
                      )}
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedId(record.id)}
                          className="text-left"
                        >
                          <span className="block font-medium text-ink">{record.name ?? 'Sin nombre'}</span>
                          <span className="mt-0.5 block font-mono text-[10px] text-faint">
                            {record.language} · beam {record.beam}
                            {record.source === 'upload' && record.fileName ? ` · ${record.fileName}` : ''}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={categoryTone(record.category)}>{categoryLabel(record.category)}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          data-testid="benchmark-row-wer"
                          className={cn('font-mono text-sm font-semibold tabular-nums', werColor(record.wer?.wer))}
                        >
                          {formatWer(record.wer?.wer)}
                        </span>
                        {record.wer ? (
                          <span className="mt-0.5 block font-mono text-[9px] text-faint">
                            S{record.wer.substitutions} · D{record.wer.deletions} · I{record.wer.insertions}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted tabular-nums">
                        {formatSeconds(record.metrics.audioDurationSec, 2)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted tabular-nums">
                        {formatMs(record.metrics.inferenceMs)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted tabular-nums">
                        {formatRtf(record.metrics.rtf)}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted">{formatDateTime(record.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedId(record.id)}
                            aria-label={`Ver detalle de ${record.name ?? 'prueba'}`}
                          >
                            Ver
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="trash"
                            className="px-2"
                            aria-label={`Eliminar prueba ${record.name ?? ''}`}
                            title="Eliminar prueba"
                            onClick={() => void handleDelete(record.id)}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
