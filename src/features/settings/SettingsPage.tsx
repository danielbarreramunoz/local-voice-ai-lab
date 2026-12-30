import { useState } from 'react';
import { Alert } from '../../components/common/Alert';
import { Badge, type BadgeTone } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Icon } from '../../components/common/Icon';
import { PageHeader } from '../../components/common/PageHeader';
import { ProgressBar } from '../../components/common/ProgressBar';
import { Toggle } from '../../components/common/Toggle';
import { labelClass, selectClass } from '../../components/common/formStyles';
import {
  MAX_ENHANCEMENT_GAIN_DB,
  SPEECH_TARGET_RMS_DBFS,
  VOICE_HIGH_PASS_HZ,
} from '../../infrastructure/audio/voiceEnhancement';
import {
  TINYASR_ASSETS,
  TINYASR_MODEL,
} from '../../infrastructure/tinyasr/tinyasrAssets';
import {
  formatBytes,
  formatMs,
} from '../../lib/format';
import { normalizeText } from '../../lib/wer';
import {
  BEAM_OPTIONS,
  MODEL_LANGUAGES,
  type ModelLanguage,
} from '../../types/settings';
import { useHistory } from '../transcription/HistoryProvider';
import {
  ENGINE_STATUS_LABELS,
  MODEL_STATUS_LABELS,
} from '../transcription/engineState';
import { useTinyAsr } from '../transcription/TinyAsrProvider';
import { useSettings } from './SettingsProvider';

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

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const NORMALIZATION_EXAMPLE = '¿Cachái que el WER quedó filete, o no?';

export function SettingsPage() {
  const {
    settings,
    setLanguage,
    setBeam,
    setNormalization,
    setAutoGainControl,
    setNormalizeVolume,
    resetSettings,
  } = useSettings();
  const { records, clearHistory } = useHistory();
  const { state: engine, initEngine, loadModel } = useTinyAsr();

  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const selectedBeam = BEAM_OPTIONS.find((option) => option.value === settings.beam);
  const modelBusy = engine.modelStatus === 'downloading' || engine.modelStatus === 'loading';

  const handleClearHistory = async (): Promise<void> => {
    setClearing(true);
    setActionError(null);
    try {
      await clearHistory();
      setConfirmClear(false);
    } catch (error) {
      setActionError(toMessage(error));
    } finally {
      setClearing(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="05 · Configuración"
        title="Settings"
        description="Idioma de reconocimiento, ancho de beam, normalización WER, privacidad y diagnóstico del motor. Todo se guarda en este navegador."
        actions={
          <>
            <Badge tone="accent" dot>
              Guardado automático
            </Badge>
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onClick={resetSettings}
              data-testid="reset-settings"
            >
              Restablecer configuración
            </Button>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <Card
          title="Modelo y decodificación"
          subtitle="TinyASR reconoce un único idioma por ejecución (API v10). El modelo en-es-it-pt contiene inglés, español, italiano y portugués."
          icon={<Icon name="chip" size={18} />}
        >
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="settings-language" className={labelClass}>
                  Idioma de reconocimiento
                </label>
                <div className="relative">
                  <select
                    id="settings-language"
                    data-testid="settings-language"
                    className={selectClass}
                    value={settings.language}
                    onChange={(event) => setLanguage(event.target.value as ModelLanguage)}
                  >
                    {MODEL_LANGUAGES.map((language) => (
                      <option key={language.id} value={language.id}>
                        {language.label}
                      </option>
                    ))}
                  </select>
                  <Icon
                    name="chevronRight"
                    size={15}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-faint"
                  />
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  Se pasa como código de idioma a <code className="font-mono">tinyasr_file_new</code>.
                </p>
              </div>
              <div>
                <label htmlFor="settings-beam" className={labelClass}>
                  Beam width (full-context)
                </label>
                <div className="relative">
                  <select
                    id="settings-beam"
                    data-testid="settings-beam"
                    className={selectClass}
                    value={settings.beam}
                    onChange={(event) => setBeam(Number(event.target.value))}
                  >
                    {BEAM_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <Icon
                    name="chevronRight"
                    size={15}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-faint"
                  />
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  {selectedBeam?.hint ?? 'Ancho de búsqueda del decodificador.'} Valores mayores mejoran la
                  precisión a costa de más tiempo de inferencia.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-canvas/45 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-ink">{TINYASR_MODEL.name}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-faint">
                    {TINYASR_MODEL.file} · {formatBytes(TINYASR_MODEL.expectedBytes)} gzip ·{' '}
                    {TINYASR_MODEL.license}
                  </p>
                </div>
                <Badge tone="accent">Oficial</Badge>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">Idiomas</dt>
                  <dd className="mt-1 text-muted">en · es · it · pt</dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">VAD</dt>
                  <dd className="mt-1 text-muted">Silero VAD v5/v6 (ONNX)</dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">Párrafos</dt>
                  <dd className="mt-1 text-muted">tinypar opcional</dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">Entrada</dt>
                  <dd className="mt-1 text-muted">PCM mono float32 · 16 kHz</dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-3 border-t border-line/70 pt-3 text-xs">
                <a
                  href={TINYASR_MODEL.upstreamUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-accent hover:text-accent-strong"
                >
                  Repositorio oficial
                  <Icon name="arrowRight" size={12} />
                </a>
                <a
                  href={TINYASR_MODEL.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-accent hover:text-accent-strong"
                >
                  Modelo en Hugging Face
                  <Icon name="arrowRight" size={12} />
                </a>
              </div>
            </div>

            <p className="text-[10px] leading-relaxed text-faint">
              Activos servidos localmente: <span className="font-mono">{TINYASR_ASSETS.wasmRelaxed}</span>,{' '}
              <span className="font-mono">{TINYASR_ASSETS.wasmStandard}</span>,{' '}
              <span className="font-mono">{TINYASR_ASSETS.model}</span>,{' '}
              <span className="font-mono">{TINYASR_ASSETS.vad}</span> y{' '}
              <span className="font-mono">{TINYASR_ASSETS.para}</span>.
            </p>
          </div>
        </Card>

        <Card
          title="Audio de entrada y volumen"
          subtitle="Corrige el nivel bajo del micrófono antes de TinyASR y de generar el WAV reproducible. No es una ecualización de estudio ni un supresor de ruido."
          icon={<Icon name="mic" size={18} />}
        >
          <div className="space-y-1.5">
            <Toggle
              label="Ganancia automática del navegador (AGC)"
              description="Pide autoGainControl al abrir el micrófono para subir señales lejanas en tiempo real. Mantiene desactivadas la cancelación de eco y la supresión de ruido."
              checked={settings.autoGainControl}
              onChange={setAutoGainControl}
            />
            <Toggle
              label="Normalizar volumen de la grabación"
              description={`Aplica un pasa-altos de ${VOICE_HIGH_PASS_HZ} Hz (elimina DC y retumbe) y ajusta la ganancia para llevar la voz a ${SPEECH_TARGET_RMS_DBFS} dBFS, con máximo +${MAX_ENHANCEMENT_GAIN_DB} dB y pico ≤ -0,5 dBFS. Se usa el mismo audio mejorado para TinyASR y para la reproducción.`}
              checked={settings.normalizeVolume}
              onChange={setNormalizeVolume}
            />
          </div>
          <div className="mt-4 rounded-xl border border-line bg-canvas/50 p-3.5">
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Qué esperar</p>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
              <li>
                <span className="text-ink">Micrófono lejano o bajo:</span> la voz se escucha y transcribe con un
                nivel estable; verás «Volumen mejorado +X dB» junto a la grabación.
              </li>
              <li>
                <span className="text-ink">Grabación ya fuerte:</span> la ganancia se reduce si hace falta para
                evitar saturación (pico máximo 0,94).
              </li>
              <li>
                <span className="text-ink">Ruido de fondo:</span> la normalización también sube algo el ruido
                durante las pausas; si tu micrófono ya tiene buen nivel, puedes desactivarla para conservar el
                audio crudo.
              </li>
              <li>
                <span className="text-ink">Benchmark:</span> la misma etapa se aplica a los audios cargados y
                grabados; desactívala si quieres evaluar el nivel crudo del archivo.
              </li>
            </ul>
          </div>
        </Card>

        <Card
          title="Normalización WER"
          subtitle="Afecta el cálculo de las próximas pruebas de benchmark. Los resultados guardados conservan la normalización con la que se ejecutaron."
          icon={<Icon name="target" size={18} />}
        >
          <div className="space-y-1.5">
            <Toggle
              label="Minúsculas"
              description="Convierte todo el texto a minúsculas antes de tokenizar."
              checked={settings.normalization.lowercase}
              onChange={(checked) => setNormalization({ lowercase: checked })}
            />
            <Toggle
              label="Quitar puntuación"
              description="Elimina signos de puntuación Unicode (¿ ¡ . , ; : « » …)."
              checked={settings.normalization.removePunctuation}
              onChange={(checked) => setNormalization({ removePunctuation: checked })}
            />
            <Toggle
              label="Colapsar espacios"
              description="Reduce espacios y saltos de línea a un único separador."
              checked={settings.normalization.collapseWhitespace}
              onChange={(checked) => setNormalization({ collapseWhitespace: checked })}
            />
            <Toggle
              label="Quitar acentos"
              description="Elimina diacríticos tras descomponer Unicode NFD (ñ → n, á → a, ü → u)."
              checked={settings.normalization.removeAccents}
              onChange={(checked) => setNormalization({ removeAccents: checked })}
            />
          </div>

          <div className="mt-4 rounded-xl border border-line bg-canvas/50 p-3.5">
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
              Vista previa de normalización
            </p>
            <p className="mt-2 text-xs text-muted">Original: {NORMALIZATION_EXAMPLE}</p>
            <p
              data-testid="normalization-preview"
              className="mt-1.5 break-words font-mono text-xs text-accent"
            >
              {normalizeText(NORMALIZATION_EXAMPLE, settings.normalization)}
            </p>
          </div>
          <p className="mt-3 text-[10px] leading-relaxed text-faint">
            Los espacios siempre actúan como separador de palabras; «Colapsar espacios» además normaliza la
            representación del texto normalizado. Con «Quitar puntuación» activo, «Node.js» se convierte en
            «nodejs».
          </p>
        </Card>

        <Card
          title="Privacidad y almacenamiento"
          subtitle="Sin backend, sin cuentas y sin APIs comerciales de reconocimiento."
          icon={<Icon name="shield" size={18} />}
        >
          <ul className="space-y-2.5 text-sm">
            <li className="flex items-start gap-2.5">
              <Icon name="check" size={15} className="mt-0.5 shrink-0 text-accent" />
              <span className="text-muted">
                <span className="text-ink">El audio no se guarda automáticamente.</span> Las grabaciones viven
                como blobs en memoria y se descartan al salir o eliminarlas.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="check" size={15} className="mt-0.5 shrink-0 text-accent" />
              <span className="text-muted">
                <span className="text-ink">Textos, referencias, WER y métricas</span> se guardan en IndexedDB
                (<span className="font-mono text-xs">local-voice-ai-lab → records</span>).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="check" size={15} className="mt-0.5 shrink-0 text-accent" />
              <span className="text-muted">
                <span className="text-ink">La configuración</span> (idioma, beam, normalización y micrófono)
                vive en localStorage.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="check" size={15} className="mt-0.5 shrink-0 text-accent" />
              <span className="text-muted">
                <span className="text-ink">TinyASR y los archivos del modelo</span> se sirven desde este mismo
                origen; no hay llamadas a servicios de reconocimiento.
              </span>
            </li>
          </ul>

          {actionError ? (
            <Alert tone="warning" className="mt-4" title="No se pudo vaciar el historial">
              {actionError}
            </Alert>
          ) : null}

          <div className="mt-4 rounded-xl border border-line bg-canvas/45 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">Historial local</p>
                <p className="mt-0.5 text-xs text-muted">
                  {records.length} registro{records.length === 1 ? '' : 's'} en IndexedDB
                </p>
              </div>
              {!confirmClear ? (
                <Button
                  variant="danger"
                  size="sm"
                  icon="trash"
                  disabled={records.length === 0}
                  onClick={() => setConfirmClear(true)}
                  data-testid="clear-history-button"
                >
                  Vaciar historial
                </Button>
              ) : null}
            </div>
            {confirmClear ? (
              <Alert
                tone="warning"
                className="mt-3"
                title="¿Vaciar todo el historial?"
                action={
                  <div className="flex gap-2">
                    <Button
                      variant="danger"
                      size="sm"
                      loading={clearing}
                      onClick={() => void handleClearHistory()}
                      data-testid="confirm-clear-history"
                    >
                      Confirmar
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={clearing}
                      onClick={() => setConfirmClear(false)}
                    >
                      Cancelar
                    </Button>
                  </div>
                }
              >
                Se eliminarán {records.length} registro{records.length === 1 ? '' : 's'} de forma permanente.
              </Alert>
            ) : null}
          </div>
        </Card>

        <Card
          title="Diagnóstico del motor"
          subtitle="Estado y tiempos de la sesión actual del Worker. Los tiempos de inicialización y carga no se confunden con la inferencia."
          icon={<Icon name="cpu" size={18} />}
          actions={
            <Badge
              tone={engineTone[engine.engineStatus] ?? 'neutral'}
              dot
              pulse={engine.engineStatus === 'initializing'}
            >
              Motor: {ENGINE_STATUS_LABELS[engine.engineStatus]}
            </Badge>
          }
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['API TinyASR', engine.apiVersion !== null ? `v${engine.apiVersion}` : '—'],
              ['Build WASM', engine.wasmVariant ?? '—'],
              ['Hilos', String(engine.threads)],
              ['Init WASM', formatMs(engine.wasmInitMs)],
              ['Modelo', formatBytes(engine.modelBytes)],
              ['tinyasr_load', formatMs(engine.modelLoadMs)],
              ['Fetch + gunzip', formatMs(engine.modelFetchMs)],
              ['tinypar', engine.modelStatus === 'ready' ? (engine.paraEnabled ? 'Activo' : 'Inactivo') : '—'],
              ['Idiomas binario', engine.modelLangs.length > 0 ? engine.modelLangs.join(', ') : '—'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line bg-canvas/45 px-3 py-2.5">
                <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">{label}</p>
                <p className="mt-1 text-sm font-medium text-ink">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-muted">Modelo</span>
              <div className="flex items-center gap-2">
                <Badge
                  tone={modelTone[engine.modelStatus] ?? 'neutral'}
                  dot
                  pulse={modelBusy}
                >
                  {MODEL_STATUS_LABELS[engine.modelStatus]}
                </Badge>
                {engine.modelStatus === 'idle' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="download"
                    onClick={() => void loadModel().catch(() => undefined)}
                  >
                    Cargar modelo
                  </Button>
                ) : null}
                {engine.modelStatus === 'error' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="refresh"
                    onClick={() => void loadModel().catch(() => undefined)}
                  >
                    Reintentar
                  </Button>
                ) : null}
              </div>
            </div>

            {engine.modelStatus === 'downloading' ? (
              <ProgressBar
                value={engine.download?.percent ?? null}
                label={
                  engine.download
                    ? `Descargando modelo ${formatBytes(engine.download.loadedBytes)} / ${formatBytes(engine.download.totalBytes)}`
                    : 'Descargando modelo'
                }
              />
            ) : null}
            {engine.modelStatus === 'loading' ? (
              <ProgressBar value={null} label="Cargando modelo en memoria WASM" />
            ) : null}

            {engine.error ? (
              <Alert
                tone="error"
                title="Error del motor"
                action={
                  engine.engineStatus === 'error' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="refresh"
                      onClick={() => void initEngine().catch(() => undefined)}
                    >
                      Reintentar
                    </Button>
                  ) : null
                }
              >
                {engine.error.message}
              </Alert>
            ) : null}

            <p className="text-[10px] leading-relaxed text-faint">
              El motor usa el build single-thread oficial en un Web Worker. No requiere SharedArrayBuffer ni
              cabeceras COOP/COEP; el aislamiento y la liberación de memoria se documentan en{' '}
              <span className="font-mono">docs/tinyasr-integration.md</span>.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
