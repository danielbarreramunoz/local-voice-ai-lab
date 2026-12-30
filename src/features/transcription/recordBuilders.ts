import { createId } from '../../lib/id';
import { summarizeWer } from '../../lib/wer';
import { TINYASR_MODEL } from '../../infrastructure/tinyasr/tinyasrAssets';
import type {
  AudioSourceKind,
  CompletedTranscription,
  RecordKind,
  TranscriptionMetrics,
  TranscriptionRecord,
} from '../../types/transcription';
import type { WerResult } from '../../types/wer';

export function metricsFromCompleted(completed: CompletedTranscription): TranscriptionMetrics {
  return {
    audioDurationSec: completed.audioDurationSec,
    wasmInitMs: completed.wasmInitMs,
    modelFetchMs: completed.modelFetchMs,
    modelLoadMs: completed.modelLoadMs,
    inferenceMs: completed.inferenceMs,
    rtf: completed.rtf,
  };
}

function baseRecord(
  kind: RecordKind,
  completed: CompletedTranscription,
  source: AudioSourceKind,
  fileName?: string,
): TranscriptionRecord {
  const now = new Date().toISOString();
  const record: TranscriptionRecord = {
    id: createId(kind === 'benchmark' ? 'bm' : 'tr'),
    kind,
    createdAt: now,
    updatedAt: now,
    source,
    language: completed.language,
    beam: completed.beam,
    modelId: TINYASR_MODEL.id,
    originalText: completed.text,
    editedText: completed.text,
    words: completed.words,
    metrics: metricsFromCompleted(completed),
  };
  if (fileName) record.fileName = fileName;
  return record;
}

export function createTranscriptionRecord(
  completed: CompletedTranscription,
  source: AudioSourceKind,
  fileName?: string,
): TranscriptionRecord {
  return baseRecord('transcription', completed, source, fileName);
}

export interface BenchmarkRecordInput {
  name: string;
  category: string;
  referenceText: string;
  wer: WerResult;
  completed: CompletedTranscription;
  source: AudioSourceKind;
  fileName?: string;
}

export function createBenchmarkRecord(input: BenchmarkRecordInput): TranscriptionRecord {
  const record = baseRecord('benchmark', input.completed, input.source, input.fileName);
  record.name = input.name;
  record.category = input.category;
  record.referenceText = input.referenceText;
  record.wer = summarizeWer(input.wer);
  return record;
}
