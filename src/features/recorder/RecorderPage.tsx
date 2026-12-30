import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Alert } from '../../components/common/Alert';
import { Badge, type BadgeTone } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { Icon } from '../../components/common/Icon';
import { PageHeader } from '../../components/common/PageHeader';
import { ProgressBar } from '../../components/common/ProgressBar';
import { labelClass, selectClass, textareaClass } from '../../components/common/formStyles';
import { WaveBars } from '../../components/audio/WaveBars';
import { MetricsPanel } from '../../components/transcription/MetricsPanel';
import { LiveTranscriptPanel } from '../../components/transcription/LiveTranscriptPanel';
import { useRecorder } from '../../hooks/useRecorder';
import { TINYASR_MODEL } from '../../infrastructure/tinyasr/tinyasrAssets';
import { downloadText } from '../../infrastructure/audio/wav';
import { formatBytes, formatDuration, formatMs, formatSeconds } from '../../lib/format';
import { cn } from '../../lib/cn';
import type { CompletedTranscription } from '../../types/transcription';
import type { RecorderPhase } from '../../types/recorder';
import type { LivePhase, LiveTranscriptState } from '../../types/live';
import { useSettings } from '../settings/SettingsProvider';
import { useHistory } from '../transcription/HistoryProvider';
import {
  ENGINE_STATUS_LABELS,
  MODEL_STATUS_LABELS,
} from '../transcription/engineState';
import {
  EMPTY_LIVE_TRANSCRIPT,
  applyLiveEvents,
  getLiveTranscriptText,
} from '../transcription/liveTranscript';
import {
  createTranscriptionRecord,
  metricsFromCompleted,
} from '../transcription/recordBuilders';
import { useTinyAsr } from '../transcription/TinyAsrProvider';

type TranscriptionStatus = 'idle' | 'preparing' | 'transcribing' | 'saving' | 'done' | 'error';
type CaptureMode = 'batch' | 'live';

interface CurrentTranscription {
  id: string;
  createdAt: string;
  completed: CompletedTranscription;
  originalText: string;
  editedText: string;
  savedEditedText: string;
  saved: boolean;
}

const phaseLabels: Record<RecorderPhase, string> = {
  idle: 'Listo para grabar',
  requesting: 'Solicitando micrófono',
  importing: 'Importando audio',
  recording: 'Grabando',
  paused: 'En pausa',
  stopping: 'Procesando audio',
  ready: 'Audio listo',
  error: 'Error de captura',
};

const phaseTones: Record<RecorderPhase, BadgeTone> = {
  idle: 'neutral',
  requesting: 'amber',
  importing: 'amber',
  recording: 'rose',
  paused: 'amber',
  stopping: 'blue',
  ready: 'accent',
  error: 'danger',
};

const livePhaseLabels: Record<LivePhase, string> = {
  idle: 'En espera',
  starting: 'Preparando sesión',
  streaming: 'Transmitiendo en vivo',
  paused: 'Transmisión en pausa',
  finishing: 'Finalizando sesión',
  error: 'Sesión en vivo con error',
};

const liveBadgeTones: Record<LivePhase, BadgeTone> = {
  idle: 'neutral',
  starting: 'amber',
  streaming: 'rose',
  paused: 'amber',
  finishing: 'blue',
  error: 'danger',
};

const engineTones: Record<string, BadgeTone> = {
  idle: 'neutral',
  initializing: 'amber',
  ready: 'accent',
  error: 'danger',
};

const modelTones: Record<string, BadgeTone> = {
  idle: 'neutral',
  downloading: 'amber',
  loading: 'amber',
  ready: 'accent',
  error: 'danger',
};

const permissionCopy: Record<string, { label: string; tone: BadgeTone }> = {
  idle: { label: 'Permiso pendiente', tone: 'neutral' },
  requesting: { label: 'Solicitando permiso', tone: 'amber' },
  granted: { label: 'Permiso concedido', tone: 'accent' },
  denied: { label: 'Permiso denegado', tone: 'danger' },
  unsupported: { label: 'No soportado', tone: 'danger' },
};

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function RecorderPage() {
  const { settings } = useSettings();
  const {
    state: engine,
    loadModel,
    initEngine,
    transcribe,
    startLiveSession,
    pushLiveAudio,
    finishLiveSession,
    cancelLiveSession,
  } = useTinyAsr();
  const { addRecord, updateRecord } = useHistory();

  const liveActiveRef = useRef(false);
  const recorder = useRecorder({
    onChunk: (chunk) => {
      if (liveActiveRef.current) pushLiveAudio(chunk);
    },
  });

  const [current, setCurrent] = useState<CurrentTranscription | null>(null);
  const [status, setStatus] = useState<TranscriptionStatus>('idle');
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [copied, setCopied] = useState(false);

  // Modo en vivo (streaming) e importación de archivos
  const [captureMode, setCaptureMode] = useState<CaptureMode>('batch');
  const [livePhase, setLivePhase] = useState<LivePhase>('idle');
  const [liveTranscript, setLiveTranscript] = useState<LiveTranscriptState>(EMPTY_LIVE_TRANSCRIPT);
  const [liveError, setLiveError] = useState<string | null>(null);

  const runIdRef = useRef(0);
  const pendingAutoRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const liveErrorRef = useRef(false);
  const mountedRef = useRef(true);

  const isTranscribing = status === 'preparing' || status === 'transcribing';
  const isBusyTranscription = isTranscribing || status === 'saving';
  const isRecorderActive =
    recorder.phase === 'requesting' ||
    recorder.phase === 'importing' ||
    recorder.phase === 'recording' ||
    recorder.phase === 'paused';
  const isLiveBusy =
    livePhase === 'starting' ||
    livePhase === 'streaming' ||
    livePhase === 'paused' ||
    livePhase === 'finishing';
  const liveText = getLiveTranscriptText(liveTranscript);
  const livePanelVisible =
    captureMode === 'live' &&
    (livePhase === 'starting' ||
      livePhase === 'streaming' ||
      livePhase === 'paused' ||
      livePhase === 'finishing' ||
      livePhase === 'error' ||
      (livePhase === 'idle' && liveText.hasContent && !current && !isTranscribing && status === 'idle'));

  const runTranscription = async (audio: Float32Array): Promise<void> => {
    const runId = ++runIdRef.current;
    setCurrent(null);
    setTranscribeError(null);
    setSaveError(null);
    setActionError(null);
    setCopied(false);
    setStatus('transcribing');

    try {
      const completed = await transcribe(audio);
      if (runId !== runIdRef.current) return;

      const record = createTranscriptionRecord(
        completed,
        recorder.sourceKind,
        recorder.fileName ?? undefined,
      );
      setCurrent({
        id: record.id,
        createdAt: record.createdAt,
        completed,
        originalText: record.originalText,
        editedText: record.editedText,
        savedEditedText: record.editedText,
        saved: false,
      });
      setStatus('saving');

      try {
        await addRecord(record);
        if (runId !== runIdRef.current) return;
        setCurrent((previous) =>
          previous && previous.id === record.id ? { ...previous, saved: true } : previous,
        );
      } catch (error) {
        if (runId !== runIdRef.current) return;
        setSaveError(toMessage(error));
      }
      if (runId === runIdRef.current) setStatus('done');
    } catch (error) {
      if (runId !== runIdRef.current) return;
      setTranscribeError(toMessage(error));
      setStatus('error');
    }
  };

  useEffect(() => {
    if (recorder.phase !== 'ready' || !recorder.audio || !pendingAutoRef.current) return;
    pendingAutoRef.current = false;
    // runTranscription usa callbacks estables de los providers; solo debe
    // dispararse cuando aparece un audio nuevo al finalizar una grabación.
    void runTranscription(recorder.audio);
  }, [recorder.phase, recorder.audio]);

  // Si la sesión en vivo falla mientras el micrófono sigue activo, se detiene la captura.
  useEffect(() => {
    if (!liveError) return;
    liveActiveRef.current = false;
    if (livePhase === 'starting' || livePhase === 'streaming' || livePhase === 'paused') {
      setLivePhase('error');
    }
    if (recorder.phase === 'recording' || recorder.phase === 'paused') {
      void recorder.stop();
    }
  }, [liveError, livePhase, recorder.phase]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (liveActiveRef.current) {
        liveActiveRef.current = false;
        void cancelLiveSession();
      }
    };
  }, [cancelLiveSession]);

  const handleStart = (): void => {
    runIdRef.current += 1;
    pendingAutoRef.current = false;
    setCurrent(null);
    setStatus('idle');
    setTranscribeError(null);
    setSaveError(null);
    setActionError(null);
    setCopied(false);
    void recorder.start();
  };

  const handleStop = (): void => {
    pendingAutoRef.current = true;
    void recorder.stop();
  };

  const handleOpenFilePicker = (): void => {
    fileInputRef.current?.click();
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file || isLiveBusy || !recorder.canStart) return;

    runIdRef.current += 1;
    pendingAutoRef.current = true;
    setCurrent(null);
    setStatus('idle');
    setTranscribeError(null);
    setSaveError(null);
    setActionError(null);
    setCopied(false);

    const imported = await recorder.importAudio(file);
    if (!imported) pendingAutoRef.current = false;
  };

  const handleModeChange = (mode: CaptureMode): void => {
    if (mode === captureMode) return;
    if (isRecorderActive || isLiveBusy) return;
    setCaptureMode(mode);
  };

  const handleLiveStart = async (): Promise<void> => {
    if (isLiveBusy || isRecorderActive || !recorder.canStart) return;

    runIdRef.current += 1;
    pendingAutoRef.current = false;
    liveErrorRef.current = false;
    setCurrent(null);
    setStatus('idle');
    setTranscribeError(null);
    setSaveError(null);
    setActionError(null);
    setCopied(false);
    setLiveTranscript(EMPTY_LIVE_TRANSCRIPT);
    setLiveError(null);
    setLivePhase('starting');

    try {
      await startLiveSession({
        onEvents: (events) => {
          if (mountedRef.current) {
            setLiveTranscript((previous) => applyLiveEvents(previous, events));
          }
        },
        onError: (message) => {
          liveErrorRef.current = true;
          if (mountedRef.current) setLiveError(message);
        },
      });
    } catch (error) {
      liveActiveRef.current = false;
      if (mountedRef.current) {
        setLiveError(toMessage(error));
        setLivePhase('error');
      }
      return;
    }

    if (!mountedRef.current) {
      // La página se desmontó mientras se preparaba la sesión: liberarla.
      await cancelLiveSession();
      return;
    }
    if (liveErrorRef.current) return;

    liveActiveRef.current = true;
    const started = await recorder.start();
    if (!mountedRef.current) {
      liveActiveRef.current = false;
      await cancelLiveSession();
      return;
    }
    if (!started) {
      liveActiveRef.current = false;
      await cancelLiveSession();
      if (!liveErrorRef.current) setLivePhase('error');
      return;
    }
    if (!liveErrorRef.current) setLivePhase('streaming');
  };

  const handleLivePause = async (): Promise<void> => {
    if (livePhase !== 'streaming') return;
    await recorder.pause();
    if (mountedRef.current) setLivePhase('paused');
  };

  const handleLiveResume = async (): Promise<void> => {
    if (livePhase !== 'paused') return;
    await recorder.resume();
    if (mountedRef.current) setLivePhase('streaming');
  };

  const handleLiveStop = async (): Promise<void> => {
    if (livePhase !== 'streaming' && livePhase !== 'paused') return;
    setLivePhase('finishing');

    const pcm = await recorder.stop();
    liveActiveRef.current = false;
    if (!mountedRef.current) {
      await cancelLiveSession();
      return;
    }
    if (!pcm) {
      await cancelLiveSession();
      setLiveError('No se capturó audio. Revisa el micrófono e inténtalo de nuevo.');
      setLivePhase('error');
      return;
    }

    try {
      await finishLiveSession();
    } catch (error) {
      if (mountedRef.current) {
        setLiveError(toMessage(error));
        setLivePhase('error');
      }
      return;
    }

    if (!mountedRef.current) return;
    setLivePhase('idle');
    liveErrorRef.current = false;
    await runTranscription(pcm);
  };

  const handleFinalizeLiveAudio = (): void => {
    if (recorder.audio) void runTranscription(recorder.audio);
  };

  const handleDiscardRecording = (): void => {
    runIdRef.current += 1;
    pendingAutoRef.current = false;
    liveActiveRef.current = false;
    liveErrorRef.current = false;
    void cancelLiveSession();
    recorder.reset();
    setCurrent(null);
    setStatus('idle');
    setTranscribeError(null);
    setSaveError(null);
    setActionError(null);
    setCopied(false);
    setLivePhase('idle');
    setLiveTranscript(EMPTY_LIVE_TRANSCRIPT);
    setLiveError(null);
  };

  const handleRetryTranscription = (): void => {
    if (recorder.audio) void runTranscription(recorder.audio);
  };

  const buildCurrentRecord = (item: CurrentTranscription) => ({
    id: item.id,
    kind: 'transcription' as const,
    createdAt: item.createdAt,
    updatedAt: new Date().toISOString(),
    source: 'recorder' as const,
    language: item.completed.language,
    beam: item.completed.beam,
    modelId: TINYASR_MODEL.id,
    originalText: item.originalText,
    editedText: item.editedText,
    words: item.completed.words,
    metrics: metricsFromCompleted(item.completed),
  });

  const handleRetrySave = async (): Promise<void> => {
    if (!current || current.saved) return;
    const item = current;
    setSaveError(null);
    try {
      await addRecord(buildCurrentRecord(item));
      setCurrent((previous) =>
        previous && previous.id === item.id
          ? { ...previous, saved: true, savedEditedText: previous.editedText }
          : previous,
      );
    } catch (error) {
      setSaveError(toMessage(error));
    }
  };

  const handleSaveEdit = async (): Promise<void> => {
    if (!current || current.editedText === current.savedEditedText) return;
    const item = current;
    const textToSave = item.editedText;
    setSavingEdit(true);
    setSaveError(null);
    try {
      if (!item.saved) {
        await addRecord(buildCurrentRecord({ ...item, editedText: textToSave }));
        setCurrent((previous) =>
          previous && previous.id === item.id
            ? { ...previous, saved: true, savedEditedText: textToSave }
            : previous,
        );
      } else {
        await updateRecord(item.id, { editedText: textToSave });
        setCurrent((previous) =>
          previous && previous.id === item.id
            ? { ...previous, savedEditedText: textToSave }
            : previous,
        );
      }
    } catch (error) {
      setSaveError(toMessage(error));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCopy = async (): Promise<void> => {
    if (!current) return;
    setActionError(null);
    try {
      await navigator.clipboard.writeText(current.editedText);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch (error) {
      setActionError(`No se pudo copiar al portapapeles: ${toMessage(error)}`);
    }
  };

  const handleDownload = (): void => {
    if (!current) return;
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/gu, '-');
    downloadText(current.editedText, `local-voice-ai-lab-${stamp}.txt`);
  };

  const handleLoadModel = (): void => {
    void loadModel().catch(() => undefined);
  };

  const handleEngineRetry = (): void => {
    void initEngine().catch(() => undefined);
  };

  const handleModelRetry = (): void => {
    void loadModel().catch(() => undefined);
  };

  const isDirty = current !== null && current.editedText !== current.savedEditedText;
  const isEdited = current !== null && current.editedText !== current.originalText;
  const permission = permissionCopy[recorder.permissionState] ?? permissionCopy.idle!;
  const deviceSelectDisabled = isRecorderActive || recorder.phase === 'stopping' || isLiveBusy;
  const selectedKnown = recorder.devices.some((device) => device.deviceId === recorder.selectedDeviceId);

  const transcriptionProgressLabel =
    engine.engineStatus === 'initializing' || engine.engineStatus === 'idle'
      ? 'Inicializando motor WASM…'
      : engine.modelStatus === 'downloading'
        ? 'Descargando modelo TinyASR…'
        : engine.modelStatus === 'loading'
          ? 'Cargando modelo en memoria…'
          : captureMode === 'live' && liveText.hasContent
            ? 'Consolidando con TinyASR full-context…'
            : 'Transcribiendo con TinyASR…';

  const monitorText =
    captureMode === 'live'
      ? livePhase === 'starting'
        ? 'Preparando sesión en vivo'
        : livePhase === 'streaming'
          ? 'Transmitiendo en vivo a TinyASR'
          : livePhase === 'paused'
            ? 'Transmisión en pausa'
            : livePhase === 'finishing'
              ? 'Finalizando sesión en vivo'
              : livePhase === 'error'
                ? 'Sesión en vivo con error'
                : 'Monitor de duración'
      : recorder.phase === 'recording'
        ? 'Capturando en vivo'
        : recorder.phase === 'paused'
          ? 'Captura en pausa'
          : 'Monitor de duración';

  const entryBadgeTone =
    captureMode === 'live' && livePhase !== 'idle'
      ? liveBadgeTones[livePhase]
      : phaseTones[recorder.phase];
  const entryBadgeLabel =
    captureMode === 'live' && livePhase !== 'idle'
      ? livePhaseLabels[livePhase]
      : phaseLabels[recorder.phase];

  return (
    <div>
      <PageHeader
        eyebrow="02 · Captura y transcripción"
        title="Voice Recorder"
        description="Graba o importa un archivo de audio, transcribe al detener o activa el modo en vivo con streaming real de TinyASR. Todo ocurre localmente en un Web Worker; nada sale de tu navegador."
        actions={
          <>
            <Badge tone="accent" dot pulse={isTranscribing || livePhase === 'streaming'}>
              TinyASR real · WASM local
            </Badge>
            <Badge tone={captureMode === 'live' ? 'rose' : 'neutral'}>
              {captureMode === 'live' ? 'Modo en vivo' : '16 kHz · mono'}
            </Badge>
          </>
        }
      />

      {!recorder.isSupported ? (
        <Alert tone="warning" title="Captura de micrófono no disponible" className="mb-5">
          Este navegador no expone <code className="font-mono text-xs">navigator.mediaDevices.getUserMedia</code>.
          Puedes seguir usando <strong className="font-medium text-ink">Importar audio</strong> en el modo «Al detener»
          y el Benchmark Laboratory. Para grabar o usar el modo en vivo necesitas un navegador moderno en localhost o
          HTTPS.
        </Alert>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)]">
        <Card
          title="Captura, archivo o streaming"
          subtitle="Graba con el micrófono, importa un archivo o activa el modo en vivo. El AudioWorklet remuestrea a PCM mono de 16 kHz; el volumen se corrige con AGC y normalización."
          icon={<Icon name="mic" size={18} />}
          actions={
            <Badge
              tone={
                captureMode === 'live' && livePhase !== 'idle'
                  ? liveBadgeTones[livePhase]
                  : phaseTones[recorder.phase]
              }
              dot
              pulse={
                recorder.phase === 'recording' || livePhase === 'streaming' || livePhase === 'starting'
              }
            >
              {captureMode === 'live' && livePhase !== 'idle'
                ? livePhaseLabels[livePhase]
                : phaseLabels[recorder.phase]}
            </Badge>
          }
        >
          <div className="space-y-4">
            <div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <label htmlFor="microphone-select" className={labelClass}>
                    Micrófono de entrada
                  </label>
                  <div className="relative">
                    <select
                      id="microphone-select"
                      className={selectClass}
                      value={recorder.selectedDeviceId}
                      disabled={deviceSelectDisabled}
                      onChange={(event) => recorder.selectDevice(event.target.value)}
                    >
                      <option value="">Micrófono predeterminado</option>
                      {recorder.devices.map((device) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.label}
                        </option>
                      ))}
                      {recorder.selectedDeviceId && !selectedKnown ? (
                        <option value={recorder.selectedDeviceId}>Micrófono guardado (no disponible)</option>
                      ) : null}
                    </select>
                    <Icon
                      name="chevronRight"
                      size={15}
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-faint"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    icon="refresh"
                    onClick={() => void recorder.refreshDevices()}
                    disabled={deviceSelectDisabled}
                  >
                    Actualizar
                  </Button>
                  <Button
                    variant={recorder.permissionState === 'denied' ? 'danger' : 'secondary'}
                    icon="shield"
                    loading={recorder.permissionState === 'requesting'}
                    disabled={
                      recorder.permissionState === 'granted' ||
                      recorder.permissionState === 'requesting' ||
                      !recorder.isSupported
                    }
                    onClick={() => void recorder.requestPermission()}
                  >
                    {recorder.permissionState === 'granted' ? 'Permiso concedido' : 'Solicitar permiso'}
                  </Button>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                <Badge tone={permission.tone} dot pulse={recorder.permissionState === 'requesting'}>
                  {permission.label}
                </Badge>
                <span>
                  {recorder.permissionState === 'granted'
                    ? 'Puedes elegir cualquier micrófono detectado y grabar.'
                    : 'El navegador pedirá autorización la primera vez. También puedes pulsar Grabar directamente.'}
                </span>
              </div>
            </div>

            {recorder.error ? (
              <Alert tone="error" title="No se pudo preparar el audio">
                {recorder.error}
              </Alert>
            ) : null}

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.webm"
              className="sr-only"
              aria-label="Importar archivo de audio"
              onChange={(event) => void handleImportFile(event)}
            />

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Modo de transcripción"
                className="inline-flex w-fit rounded-xl border border-line bg-canvas/60 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={captureMode === 'batch'}
                  disabled={isRecorderActive || isLiveBusy}
                  onClick={() => handleModeChange('batch')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                    captureMode === 'batch'
                      ? 'bg-accent/15 text-accent'
                      : 'text-muted hover:text-ink',
                  )}
                >
                  <Icon name="transcript" size={14} />
                  Al detener
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={captureMode === 'live'}
                  disabled={isRecorderActive || isLiveBusy}
                  data-testid="mode-live-tab"
                  onClick={() => handleModeChange('live')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                    captureMode === 'live'
                      ? 'bg-rose/15 text-rose'
                      : 'text-muted hover:text-ink',
                  )}
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      captureMode === 'live' ? 'animate-pulse bg-rose' : 'bg-faint',
                    )}
                  />
                  En vivo
                </button>
              </div>

              {captureMode === 'batch' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon="upload"
                  data-testid="import-audio-button"
                  disabled={!recorder.canStart || isRecorderActive || recorder.phase === 'stopping'}
                  onClick={handleOpenFilePicker}
                >
                  Importar audio
                </Button>
              ) : (
                <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
                  TinyASR Session API · streaming real
                </span>
              )}
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-line bg-canvas/60 p-5 sm:p-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-70 [background:radial-gradient(420px_160px_at_50%_0%,rgba(110,240,194,0.08),transparent_70%)]"
              />
              <div className="relative flex flex-col items-center gap-3 text-center">
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-faint">
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      recorder.phase === 'recording' ||
                        (captureMode === 'live' && livePhase === 'streaming')
                        ? 'animate-pulse bg-rose'
                        : recorder.phase === 'paused' ||
                            (captureMode === 'live' && livePhase === 'paused')
                          ? 'bg-amber'
                          : captureMode === 'live' && livePhase === 'starting'
                            ? 'animate-pulse bg-amber'
                            : captureMode === 'live' && livePhase === 'finishing'
                              ? 'animate-pulse bg-blue'
                              : captureMode === 'live' && livePhase === 'error'
                                ? 'bg-danger'
                                : 'bg-line-strong',
                    )}
                  />
                  {monitorText}
                </div>
                <p
                  data-testid="recording-timer"
                  className="font-mono text-4xl font-semibold tracking-tight text-ink tabular-nums sm:text-5xl"
                >
                  {formatDuration(recorder.durationSec)}
                </p>
                <WaveBars active={recorder.phase === 'recording'} />
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                  {captureMode === 'batch' ? (
                    <>
                      {recorder.canStart || recorder.phase === 'requesting' ? (
                        <Button
                          data-testid="record-button"
                          variant="primary"
                          size="lg"
                          icon="mic"
                          loading={recorder.phase === 'requesting'}
                          disabled={!recorder.isSupported || recorder.phase === 'requesting'}
                          onClick={handleStart}
                        >
                          {recorder.phase === 'requesting' ? 'Solicitando micrófono…' : 'Grabar'}
                        </Button>
                      ) : null}

                      {recorder.phase === 'importing' ? (
                        <Button data-testid="importing-button" size="lg" loading disabled>
                          Importando y mejorando audio…
                        </Button>
                      ) : null}

                      {recorder.phase === 'recording' ? (
                        <>
                          <Button
                            data-testid="pause-button"
                            variant="secondary"
                            size="lg"
                            icon="pause"
                            onClick={() => void recorder.pause()}
                          >
                            Pausar
                          </Button>
                          <Button
                            data-testid="stop-button"
                            variant="primary"
                            size="lg"
                            icon="stop"
                            iconFilled
                            onClick={handleStop}
                          >
                            Detener
                          </Button>
                        </>
                      ) : null}

                      {recorder.phase === 'paused' ? (
                        <>
                          <Button
                            data-testid="resume-button"
                            variant="primary"
                            size="lg"
                            icon="play"
                            iconFilled
                            onClick={() => void recorder.resume()}
                          >
                            Reanudar
                          </Button>
                          <Button
                            data-testid="stop-button"
                            variant="danger"
                            size="lg"
                            icon="stop"
                            iconFilled
                            onClick={handleStop}
                          >
                            Detener
                          </Button>
                        </>
                      ) : null}

                      {recorder.phase === 'stopping' ? (
                        <Button size="lg" loading disabled>
                          Procesando audio…
                        </Button>
                      ) : null}
                    </>
                  ) : (
                    <>
                      {(livePhase === 'idle' || livePhase === 'error') && recorder.canStart ? (
                        <Button
                          data-testid="live-start-button"
                          variant="primary"
                          size="lg"
                          icon="activity"
                          loading={livePhase === 'idle' && isBusyTranscription}
                          disabled={
                            isRecorderActive || !recorder.isSupported || isBusyTranscription
                          }
                          onClick={() => void handleLiveStart()}
                        >
                          {livePhase === 'idle' && isBusyTranscription
                            ? 'Consolidando resultado…'
                            : livePhase === 'error'
                              ? 'Reintentar en vivo'
                              : 'Iniciar en vivo'}
                        </Button>
                      ) : null}

                      {livePhase === 'starting' ? (
                        <Button data-testid="live-starting-button" size="lg" loading disabled>
                          Preparando sesión en vivo…
                        </Button>
                      ) : null}

                      {livePhase === 'streaming' ? (
                        <>
                          <Button
                            data-testid="live-pause-button"
                            variant="secondary"
                            size="lg"
                            icon="pause"
                            onClick={() => void handleLivePause()}
                          >
                            Pausar
                          </Button>
                          <Button
                            data-testid="live-stop-button"
                            variant="primary"
                            size="lg"
                            icon="stop"
                            iconFilled
                            onClick={() => void handleLiveStop()}
                          >
                            Detener
                          </Button>
                        </>
                      ) : null}

                      {livePhase === 'paused' ? (
                        <>
                          <Button
                            data-testid="live-resume-button"
                            variant="primary"
                            size="lg"
                            icon="play"
                            iconFilled
                            onClick={() => void handleLiveResume()}
                          >
                            Reanudar
                          </Button>
                          <Button
                            data-testid="live-stop-button"
                            variant="danger"
                            size="lg"
                            icon="stop"
                            iconFilled
                            onClick={() => void handleLiveStop()}
                          >
                            Detener
                          </Button>
                        </>
                      ) : null}

                      {livePhase === 'finishing' ? (
                        <Button data-testid="live-finishing-button" size="lg" loading disabled>
                          Finalizando en vivo…
                        </Button>
                      ) : null}
                    </>
                  )}
                </div>
                <p className="max-w-md text-xs leading-relaxed text-muted">
                  {captureMode === 'batch'
                    ? recorder.phase === 'recording'
                      ? 'Al detener, el audio se envía automáticamente al Worker de TinyASR.'
                      : recorder.phase === 'paused'
                        ? 'La pausa no cuenta en la duración. Reanuda o detén la grabación.'
                        : recorder.phase === 'importing'
                          ? 'Decodificando el archivo, convirtiéndolo a mono 16 kHz y aplicando la mejora de volumen.'
                          : 'Puedes grabar o importar un archivo; el audio se mantiene en memoria y se transcribe automáticamente.'
                    : livePhase === 'starting'
                      ? 'Cargando motor y modelo si hacen falta y abriendo la sesión de streaming; el micrófono se abrirá al terminar.'
                      : livePhase === 'streaming'
                        ? 'El texto parcial aparece abajo en tiempo real. Al detener se consolida con una pasada full-context.'
                        : livePhase === 'paused'
                          ? 'La transmisión está en pausa: no se envían chunks al modelo.'
                          : livePhase === 'finishing'
                            ? 'Finalizando la sesión de TinyASR y preparando la pasada full-context de consolidación.'
                            : livePhase === 'error'
                              ? 'Revisa el error, reintenta la sesión en vivo o consolida el audio grabado con full-context.'
                              : 'Abre el micrófono y envía audio por chunks a TinyASR mediante su Session API (streaming real).'}
                </p>
              </div>
            </div>

            {recorder.playbackUrl ? (
              <div className="rounded-xl border border-line bg-canvas/45 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Icon name="wave" size={15} className="text-accent" />
                    <span>
                      {recorder.sourceKind === 'upload'
                        ? `Archivo importado${recorder.fileName ? `: ${recorder.fileName}` : ''}`
                        : 'Grabación lista'}{' '}
                      · <span className="text-ink">{formatSeconds(recorder.durationSec, 2)}</span> · PCM 16 kHz
                    </span>
                    {recorder.enhancement ? (
                      <Badge tone="accent" testId="volume-normalized">
                        Volumen mejorado{' '}
                        {recorder.enhancement.gainDb >= 0 ? '+' : ''}
                        {recorder.enhancement.gainDb.toFixed(1)} dB
                      </Badge>
                    ) : null}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    onClick={handleDiscardRecording}
                    disabled={recorder.phase === 'stopping'}
                  >
                    {recorder.sourceKind === 'upload' ? 'Eliminar audio' : 'Eliminar grabación'}
                  </Button>
                </div>
                <audio
                  data-testid="recording-player"
                  controls
                  src={recorder.playbackUrl}
                  className="mt-2 h-10 w-full"
                />
                <p className="mt-1.5 text-[10px] leading-relaxed text-faint">
                  El audio vive solo como blob URL en memoria. No se guarda en IndexedDB ni se envía a ningún servidor.
                </p>
              </div>
            ) : null}
          </div>
        </Card>

        <Card
          title="Pipeline local"
          subtitle="Cada etapa se ejecuta en este navegador y reporta su propio estado."
          icon={<Icon name="cpu" size={18} />}
        >
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-canvas/45 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <span className="flex size-6 items-center justify-center rounded-md border border-line-strong bg-panel-2 font-mono text-[10px] text-muted">
                    1
                  </span>
                  Entrada · audio o streaming
                </span>
                <Badge tone={entryBadgeTone}>{entryBadgeLabel}</Badge>
              </div>
              <p className="mt-2 pl-8 text-xs leading-relaxed text-muted">
                AudioWorklet a la tasa nativa (remuestreo a 16 kHz, chunks de 40 ms) o archivo decodificado a 16 kHz.
                En vivo, cada chunk se empuja a la sesión TinyASR. AGC del navegador{' '}
                {settings.autoGainControl ? 'activado' : 'desactivado'} · normalización de volumen{' '}
                {settings.normalizeVolume ? 'activa' : 'desactivada'} (Settings).
              </p>
            </div>

            <div className="rounded-xl border border-line bg-canvas/45 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <span className="flex size-6 items-center justify-center rounded-md border border-line-strong bg-panel-2 font-mono text-[10px] text-muted">
                    2
                  </span>
                  Motor · TinyASR WASM
                </span>
                <Badge
                  tone={engineTones[engine.engineStatus] ?? 'neutral'}
                  dot
                  pulse={engine.engineStatus === 'initializing'}
                >
                  {ENGINE_STATUS_LABELS[engine.engineStatus]}
                </Badge>
              </div>
              <p className="mt-2 pl-8 text-xs leading-relaxed text-muted">
                Worker dedicado · API v{engine.apiVersion ?? '—'} · build {engine.wasmVariant ?? '—'} ·{' '}
                {engine.threads} hilo{engine.threads === 1 ? '' : 's'}
                {engine.wasmInitMs !== null ? ` · init ${formatMs(engine.wasmInitMs)}` : ''}. En vivo usa
                tinyasr_session_push/finish; al detener, una pasada de archivo full-context consolida el resultado.
              </p>
              {engine.engineStatus === 'error' && engine.error ? (
                <Alert
                  tone="error"
                  className="mt-3"
                  action={
                    <Button size="sm" variant="secondary" icon="refresh" onClick={handleEngineRetry}>
                      Reintentar
                    </Button>
                  }
                >
                  {engine.error.message}
                </Alert>
              ) : null}
            </div>

            <div className="rounded-xl border border-line bg-canvas/45 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <span className="flex size-6 items-center justify-center rounded-md border border-line-strong bg-panel-2 font-mono text-[10px] text-muted">
                    3
                  </span>
                  Modelo · {TINYASR_MODEL.file}
                </span>
                <Badge
                  tone={modelTones[engine.modelStatus] ?? 'neutral'}
                  dot
                  pulse={engine.modelStatus === 'downloading' || engine.modelStatus === 'loading'}
                >
                  {MODEL_STATUS_LABELS[engine.modelStatus]}
                </Badge>
              </div>
              <p className="mt-2 pl-8 text-xs leading-relaxed text-muted">
                {TINYASR_MODEL.name} · {formatBytes(TINYASR_MODEL.expectedBytes)} gzip · idiomas: es, it, pt.
                Se carga bajo demanda.
              </p>

              {engine.modelStatus === 'downloading' ? (
                <ProgressBar
                  className="mt-3 pl-8"
                  value={engine.download?.percent ?? null}
                  label={
                    engine.download
                      ? `Descargando ${formatBytes(engine.download.loadedBytes)} / ${formatBytes(engine.download.totalBytes)}`
                      : 'Descargando modelo'
                  }
                />
              ) : null}
              {engine.modelStatus === 'loading' ? (
                <ProgressBar className="mt-3 pl-8" value={null} label="tinyasr_load: empaquetando en memoria" />
              ) : null}

              {engine.modelStatus === 'idle' ? (
                <div className="mt-3 pl-8">
                  <Button size="sm" variant="secondary" icon="download" onClick={handleLoadModel}>
                    Cargar modelo
                  </Button>
                </div>
              ) : null}

              {engine.modelStatus === 'ready' ? (
                <p className="mt-2 pl-8 font-mono text-[10px] leading-relaxed text-faint">
                  {formatBytes(engine.modelBytes)} de modelo en WASM · tinyasr_load {formatMs(engine.modelLoadMs)} · tinypar{' '}
                  {engine.paraEnabled ? 'activo' : 'no disponible'} · idiomas del binario:{' '}
                  {engine.modelLangs.join(', ')}
                </p>
              ) : null}

              {engine.modelStatus === 'error' && engine.error ? (
                <Alert
                  tone="error"
                  className="mt-3"
                  action={
                    <Button size="sm" variant="secondary" icon="refresh" onClick={handleModelRetry}>
                      Reintentar
                    </Button>
                  }
                >
                  {engine.error.message}
                </Alert>
              ) : null}
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-6 space-y-4">
        {livePanelVisible ? (
          <LiveTranscriptPanel
            phase={livePhase}
            transcript={liveTranscript}
            error={liveError}
            engine={engine}
            hasRecordedAudio={Boolean(recorder.audio)}
            onFinalize={handleFinalizeLiveAudio}
          />
        ) : null}

        {isTranscribing && !current ? (
          <Card
            title={captureMode === 'live' && liveText.hasContent ? 'Consolidando transcripción' : 'Transcripción en curso'}
            subtitle={
              captureMode === 'live' && liveText.hasContent
                ? 'La sesión en vivo terminó; TinyASR ejecuta la pasada full-context sobre el audio completo para el resultado definitivo.'
                : 'TinyASR se ejecuta en un Web Worker; la interfaz sigue respondiendo.'
            }
            icon={<Icon name="activity" size={18} />}
          >
            <div className="flex flex-col items-center gap-4 py-4 text-center" data-testid="transcribing-state">
              <span className="flex size-12 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent">
                <span className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              </span>
              <div>
                <p className="text-sm font-medium text-ink">{transcriptionProgressLabel}</p>
                <p className="mt-1 text-xs text-muted">
                  La primera vez se descarga y descomprime el modelo (~32 MB). Las siguientes ejecuciones usan el
                  modelo ya cargado en el Worker.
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
              {engine.modelStatus === 'ready' ? (
                <ProgressBar className="w-full max-w-md" value={null} label="Inferencia full-context (beam)" />
              ) : null}
            </div>
          </Card>
        ) : null}

        {status === 'error' && transcribeError ? (
          <Card title="La transcripción falló" icon={<Icon name="alert" size={18} />}>
            <Alert
              tone="error"
              title="TinyASR no pudo completar el reconocimiento"
              action={
                recorder.audio ? (
                  <Button size="sm" variant="secondary" icon="refresh" onClick={handleRetryTranscription}>
                    Reintentar
                  </Button>
                ) : null
              }
            >
              {transcribeError}
            </Alert>
          </Card>
        ) : null}

        {!livePanelVisible && !current && !isTranscribing && status !== 'error' ? (
          <Card bodyClassName="p-5">
            <EmptyState
              icon={captureMode === 'live' ? 'activity' : 'transcript'}
              title={
                captureMode === 'live'
                  ? 'Transcripción en vivo lista para empezar'
                  : 'Aún no hay transcripción'
              }
              description={
                captureMode === 'live'
                  ? 'Pulsa «Iniciar en vivo». TinyASR abrirá una sesión de streaming y mostrará el texto parcial mientras hablas; al detener se consolida con una pasada full-context.'
                  : 'Graba con el micrófono o importa un archivo de audio y pulsa Detener (o espera la importación). TinyASR procesará el audio automáticamente y verás el texto, los timestamps y las métricas de ejecución.'
              }
            />
          </Card>
        ) : null}

        {current ? (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]">
            <Card
              title="Transcripción"
              subtitle="El resultado original de TinyASR se conserva intacto; el texto editable se guarda por separado."
              icon={<Icon name="transcript" size={18} />}
              actions={
                <>
                  <Badge tone={current.saved ? 'accent' : 'amber'} dot pulse={status === 'saving'}>
                    {current.saved ? 'Guardado en IndexedDB' : status === 'saving' ? 'Guardando…' : 'Sin guardar'}
                  </Badge>
                  {isEdited ? <Badge tone="blue">Texto editado</Badge> : null}
                </>
              }
            >
              <div className="space-y-4">
                {actionError ? (
                  <Alert tone="warning" title="Acción no completada">
                    {actionError}
                  </Alert>
                ) : null}
                {saveError ? (
                  <Alert
                    tone="warning"
                    title="No se pudo guardar en el historial"
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="refresh"
                        onClick={() =>
                          current.saved ? void handleSaveEdit() : void handleRetrySave()
                        }
                      >
                        Reintentar
                      </Button>
                    }
                  >
                    {saveError}
                  </Alert>
                ) : null}

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className={cn(labelClass, 'mb-0')}>Resultado original · TinyASR</span>
                    <span className="font-mono text-[10px] text-faint">
                      {current.completed.words.length} tokens · {current.completed.language} · beam {current.completed.beam}
                    </span>
                  </div>
                  <div
                    data-testid="original-transcript"
                    className="min-h-[68px] whitespace-pre-wrap rounded-xl border border-line bg-canvas/55 px-3.5 py-3 text-sm leading-relaxed text-ink"
                  >
                    {current.originalText || '(TinyASR no devolvió texto para este audio)'}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="edited-transcript" className={cn(labelClass, 'mb-0')}>
                      Texto editable
                    </label>
                    <span
                      data-testid="edit-status"
                      className={cn(
                        'font-mono text-[10px] uppercase tracking-[0.12em]',
                        isDirty ? 'text-amber' : 'text-accent/80',
                      )}
                    >
                      {isDirty ? 'Cambios sin guardar' : 'Sin cambios pendientes'}
                    </span>
                  </div>
                  <textarea
                    id="edited-transcript"
                    data-testid="edited-transcript"
                    className={textareaClass}
                    rows={5}
                    value={current.editedText}
                    onChange={(event) =>
                      setCurrent((previous) =>
                        previous && previous.id === current.id
                          ? { ...previous, editedText: event.target.value }
                          : previous,
                      )
                    }
                  />
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      icon="save"
                      loading={savingEdit}
                      disabled={!isDirty || savingEdit}
                      onClick={() => void handleSaveEdit()}
                    >
                      Guardar edición
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="refresh"
                      disabled={current.editedText === current.originalText || savingEdit}
                      onClick={() =>
                        setCurrent((previous) =>
                          previous ? { ...previous, editedText: previous.originalText } : previous,
                        )
                      }
                    >
                      Restaurar original
                    </Button>
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="subtle" icon={copied ? 'check' : 'copy'} onClick={() => void handleCopy()}>
                        {copied ? 'Copiado' : 'Copiar'}
                      </Button>
                      <Button size="sm" variant="subtle" icon="download" onClick={handleDownload}>
                        Descargar TXT
                      </Button>
                      <Button
                        size="sm"
                        variant="subtle"
                        icon="refresh"
                        loading={isBusyTranscription}
                        disabled={!recorder.audio || isBusyTranscription}
                        onClick={handleRetryTranscription}
                      >
                        Repetir
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            <Card
              title="Métricas de ejecución"
              subtitle="Duración, inicialización, carga de modelo, inferencia y RTF se miden por separado."
              icon={<Icon name="activity" size={18} />}
            >
              <MetricsPanel metrics={metricsFromCompleted(current.completed)} words={current.completed.words} compact />
              <p className="mt-3 text-[10px] leading-relaxed text-faint">
                Registro <span className="font-mono text-muted">{current.id}</span> ·{' '}
                {current.saved ? 'persistido en IndexedDB (sin audio)' : 'pendiente de persistir'}.
              </p>
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
