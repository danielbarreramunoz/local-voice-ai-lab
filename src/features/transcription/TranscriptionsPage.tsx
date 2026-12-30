import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from '../../components/common/Alert';
import { Badge, type BadgeTone } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { Icon } from '../../components/common/Icon';
import { PageHeader } from '../../components/common/PageHeader';
import { labelClass, textareaClass } from '../../components/common/formStyles';
import { WerDiffView } from '../../components/benchmark/WerDiffView';
import { MetricsPanel } from '../../components/transcription/MetricsPanel';
import { downloadText } from '../../infrastructure/audio/wav';
import { cn } from '../../lib/cn';
import {
  formatDateTime,
  formatLanguage,
  formatWer,
  truncate,
} from '../../lib/format';
import { calculateWer } from '../../lib/wer';
import type { TranscriptionRecord } from '../../types/transcription';
import { categoryLabel } from '../benchmark/benchmarkCatalog';
import { useSettings } from '../settings/SettingsProvider';
import { useHistory } from './HistoryProvider';

function werTone(wer: number | null | undefined): BadgeTone {
  if (wer === null || wer === undefined || !Number.isFinite(wer)) return 'neutral';
  if (wer <= 0.1) return 'accent';
  if (wer <= 0.25) return 'amber';
  return 'rose';
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function recordTitle(record: TranscriptionRecord): string {
  return record.name ?? `Transcripción · ${formatLanguage(record.language)}`;
}

export function TranscriptionsPage() {
  const { records, loading, error, refresh, updateRecord, deleteRecord, clearHistory } = useHistory();
  const { settings } = useSettings();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const selectedRecord = useMemo(
    () => records.find((record) => record.id === selectedId) ?? null,
    [records, selectedId],
  );

  // Mantiene una selección válida cuando cambia el historial.
  useEffect(() => {
    if (records.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !records.some((record) => record.id === selectedId)) {
      setSelectedId(records[0]?.id ?? null);
    }
  }, [records, selectedId]);

  // Sincroniza el borrador con el registro seleccionado o su versión persistida.
  useEffect(() => {
    setDraft(selectedRecord?.editedText ?? '');
    setActionError(null);
    setCopied(false);
  }, [selectedRecord?.id, selectedRecord?.editedText]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const selectedWer = useMemo(() => {
    if (!selectedRecord || selectedRecord.kind !== 'benchmark') return null;
    if (selectedRecord.referenceText === undefined) return null;
    return calculateWer(
      selectedRecord.referenceText,
      selectedRecord.originalText,
      selectedRecord.wer?.normalization ?? settings.normalization,
    );
  }, [selectedRecord, settings.normalization]);

  const isDirty = selectedRecord !== null && draft !== selectedRecord.editedText;

  const handleSave = async (): Promise<void> => {
    if (!selectedRecord || !isDirty) return;
    setSaving(true);
    setActionError(null);
    try {
      await updateRecord(selectedRecord.id, { editedText: draft });
    } catch (caught) {
      setActionError(toMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (): Promise<void> => {
    if (!selectedRecord) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteRecord(selectedRecord.id);
      setSelectedId(null);
    } catch (caught) {
      setActionError(toMessage(caught));
    } finally {
      setDeleting(false);
    }
  };

  const handleCopy = async (): Promise<void> => {
    setActionError(null);
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch (caught) {
      setActionError(`No se pudo copiar al portapapeles: ${toMessage(caught)}`);
    }
  };

  const handleDownload = (): void => {
    if (!selectedRecord) return;
    downloadText(draft, `local-voice-ai-lab-${selectedRecord.id}.txt`);
  };

  const handleConfirmClear = async (): Promise<void> => {
    setClearing(true);
    setActionError(null);
    try {
      await clearHistory();
      setConfirmClear(false);
      setSelectedId(null);
      setDraft('');
    } catch (caught) {
      setActionError(toMessage(caught));
    } finally {
      setClearing(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="03 · Historial local"
        title="Transcriptions"
        description="Historial persistido en IndexedDB: textos originales, ediciones, referencias, WER y métricas. Las grabaciones de audio nunca se guardan automáticamente."
        actions={
          <>
            <Badge tone="neutral">{records.length} registro{records.length === 1 ? '' : 's'}</Badge>
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              loading={loading}
              onClick={() => void refresh()}
            >
              Actualizar
            </Button>
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Error de IndexedDB" className="mb-5">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.78fr)_minmax(0,1.3fr)]">
        <Card
          title="Historial local"
          subtitle="Transcripciones del grabador y ejecuciones de benchmark, de la más reciente a la más antigua."
          icon={<Icon name="transcript" size={18} />}
          actions={
            records.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                icon="trash"
                disabled={confirmClear || clearing}
                onClick={() => setConfirmClear(true)}
              >
                Vaciar historial
              </Button>
            ) : null
          }
        >
          {confirmClear ? (
            <Alert
              tone="warning"
              title="¿Vaciar todo el historial?"
              className="mb-4"
              action={
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    loading={clearing}
                    onClick={() => void handleConfirmClear()}
                    data-testid="confirm-clear-history"
                  >
                    Confirmar
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={clearing}
                    onClick={() => setConfirmClear(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              }
            >
              Se eliminarán {records.length} registro{records.length === 1 ? '' : 's'} de IndexedDB de forma
              permanente. No se puede deshacer.
            </Alert>
          ) : null}

          {actionError ? (
            <Alert tone="warning" className="mb-4" title="Acción no completada">
              {actionError}
            </Alert>
          ) : null}

          {loading && records.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
              <span className="size-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
              Leyendo IndexedDB…
            </div>
          ) : null}

          {!loading && records.length === 0 ? (
            <EmptyState
              icon="transcript"
              title="El historial está vacío"
              description="Graba una frase en Voice Recorder o ejecuta una prueba en Benchmark Laboratory. Los resultados aparecerán aquí."
            />
          ) : null}

          {records.length > 0 ? (
            <ul className="max-h-[720px] space-y-2 overflow-y-auto pr-1" data-testid="history-list">
              {records.map((record) => {
                const selected = record.id === selectedId;
                return (
                  <li key={record.id}>
                    <button
                      type="button"
                      data-testid="history-row"
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => setSelectedId(record.id)}
                      className={cn(
                        'w-full rounded-xl border px-3.5 py-3 text-left transition-colors duration-150',
                        selected
                          ? 'border-accent/40 bg-accent/[0.07]'
                          : 'border-line bg-canvas/35 hover:border-line-strong hover:bg-panel-2/55',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="truncate text-sm font-medium text-ink">
                          {recordTitle(record)}
                        </span>
                        <span className="shrink-0 font-mono text-[9px] text-faint">
                          {formatDateTime(record.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                        {truncate(record.originalText || '(sin texto)', 150)}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone={record.kind === 'benchmark' ? 'violet' : 'accent'}>
                          {record.kind === 'benchmark' ? 'Benchmark' : 'Grabación'}
                        </Badge>
                        {record.kind === 'benchmark' ? (
                          <Badge tone="neutral">{categoryLabel(record.category)}</Badge>
                        ) : null}
                        {record.wer ? (
                          <Badge tone={werTone(record.wer.wer)}>WER {formatWer(record.wer.wer)}</Badge>
                        ) : null}
                        {record.editedText !== record.originalText ? (
                          <Badge tone="blue">Editado</Badge>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </Card>

        <Card
          title={selectedRecord ? recordTitle(selectedRecord) : 'Detalle del registro'}
          subtitle={
            selectedRecord
              ? `${formatDateTime(selectedRecord.createdAt)} · ${formatLanguage(selectedRecord.language)} · beam ${selectedRecord.beam} · modelo ${selectedRecord.modelId} · fuente ${
                  selectedRecord.source === 'upload'
                    ? `archivo${selectedRecord.fileName ? ` (${selectedRecord.fileName})` : ''}`
                    : 'micrófono'
                }`
              : 'Selecciona un registro de la izquierda para ver su contenido y métricas.'
          }
          icon={<Icon name="edit" size={18} />}
          actions={
            selectedRecord ? (
              <>
                <Badge tone={selectedRecord.kind === 'benchmark' ? 'violet' : 'accent'}>
                  {selectedRecord.kind === 'benchmark' ? 'Benchmark' : 'Grabación'}
                </Badge>
                <Button
                  size="sm"
                  variant="danger"
                  icon="trash"
                  loading={deleting}
                  onClick={() => void handleDelete()}
                >
                  Eliminar registro
                </Button>
              </>
            ) : null
          }
        >
          {!selectedRecord ? (
            <EmptyState
              icon="transcript"
              title="Sin registro seleccionado"
              description="Cuando existan transcripciones o pruebas de benchmark, podrás revisar aquí el texto original, editarlo, descargarlo y ver sus métricas."
            />
          ) : (
            <div className="space-y-5" data-testid="history-detail">
              {actionError ? (
                <Alert tone="warning" title="Acción no completada">
                  {actionError}
                </Alert>
              ) : null}

              {selectedRecord.kind === 'benchmark' &&
              selectedRecord.referenceText !== undefined &&
              selectedWer ? (
                <div className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                        Texto esperado (referencia)
                      </p>
                      <div className="min-h-[56px] whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 text-sm leading-relaxed text-ink">
                        {selectedRecord.referenceText || '(referencia vacía)'}
                      </div>
                    </div>
                    <div>
                      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                        Texto reconocido original (TinyASR)
                      </p>
                      <div className="min-h-[56px] whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 text-sm leading-relaxed text-ink">
                        {selectedRecord.originalText || '(sin texto)'}
                      </div>
                    </div>
                  </div>
                  <WerDiffView result={selectedWer} />
                </div>
              ) : (
                <div>
                  <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                    Resultado original · TinyASR
                  </p>
                  <div
                    data-testid="history-original"
                    className="min-h-[60px] whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 text-sm leading-relaxed text-ink"
                  >
                    {selectedRecord.originalText || '(TinyASR no devolvió texto para este audio)'}
                  </div>
                </div>
              )}

              <div className="border-t border-line/70 pt-4">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="history-edited" className={cn(labelClass, 'mb-0')}>
                    {selectedRecord.kind === 'benchmark'
                      ? 'Texto reconocido editable (no modifica el WER guardado)'
                      : 'Texto editable'}
                  </label>
                  <span
                    className={cn(
                      'font-mono text-[10px] uppercase tracking-[0.12em]',
                      isDirty ? 'text-amber' : 'text-accent/80',
                    )}
                  >
                    {isDirty
                      ? 'Cambios sin guardar'
                      : selectedRecord.editedText !== selectedRecord.originalText
                        ? 'Editado y guardado'
                        : 'Igual al original'}
                  </span>
                </div>
                <textarea
                  id="history-edited"
                  data-testid="history-edited"
                  className={textareaClass}
                  rows={5}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    icon="save"
                    loading={saving}
                    disabled={!isDirty || saving}
                    onClick={() => void handleSave()}
                  >
                    Guardar edición
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="refresh"
                    disabled={!selectedRecord || draft === selectedRecord.originalText || saving}
                    onClick={() => setDraft(selectedRecord.originalText)}
                  >
                    Restaurar original
                  </Button>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="subtle"
                      icon={copied ? 'check' : 'copy'}
                      onClick={() => void handleCopy()}
                    >
                      {copied ? 'Copiado' : 'Copiar'}
                    </Button>
                    <Button size="sm" variant="subtle" icon="download" onClick={handleDownload}>
                      Descargar TXT
                    </Button>
                  </div>
                </div>
              </div>

              <div className="border-t border-line/70 pt-4">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                  Métricas de la ejecución
                </p>
                <MetricsPanel metrics={selectedRecord.metrics} words={selectedRecord.words} compact />
              </div>

              <p className="text-[10px] leading-relaxed text-faint">
                Registro <span className="font-mono text-muted">{selectedRecord.id}</span> · creado{' '}
                {formatDateTime(selectedRecord.createdAt)} · actualizado {formatDateTime(selectedRecord.updatedAt)}
                {selectedRecord.wer
                  ? ` · WER calculado con normalización: ${[
                      selectedRecord.wer.normalization.lowercase ? 'minúsculas' : null,
                      selectedRecord.wer.normalization.removePunctuation ? 'sin puntuación' : null,
                      selectedRecord.wer.normalization.collapseWhitespace ? 'espacios colapsados' : null,
                      selectedRecord.wer.normalization.removeAccents ? 'sin acentos' : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}`
                  : ''}
                .
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
