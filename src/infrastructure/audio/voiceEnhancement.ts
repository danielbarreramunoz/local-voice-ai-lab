import { TARGET_SAMPLE_RATE } from './recorderService';

/**
 * Mejora de voz para capturas de micrófono y audios cargados.
 *
 * El problema típico al grabar sin AGC no es la ecualización sino el nivel: un
 * micrófono lejano entrega una señal muy baja y TinyASR (y el reproductor)
 * reciben ese volumen. Esta etapa:
 *   1. Elimina DC y retumbe con un pasa-altos Butterworth de 80 Hz.
 *   2. Estima el nivel de las tramas con voz (ignorando silencios y ruido de
 *      fondo) y aplica una ganancia para llevar el RMS del habla a -18 dBFS.
 *   3. Limita la ganancia a [-18 dB, +24 dB] y asegura que el pico no supere
 *      -0.5 dBFS (0.94), evitando clipping.
 *
 * No es un ecualizador de estudio ni un supresor de ruido: no realza agudos ni
 * borra ruido de fondo. Solo corrige volumen y rumble de baja frecuencia.
 */
export const SPEECH_TARGET_RMS_DBFS = -18;
export const MAX_ENHANCEMENT_GAIN_DB = 24;
export const MIN_ENHANCEMENT_GAIN_DB = -18;
export const SPEECH_PEAK_CEILING = 0.94;
export const VOICE_HIGH_PASS_HZ = 80;
/** Rango dinámico mínimo entre tramas para considerar que hay voz y no ruido estacionario. */
export const MIN_SPEECH_DYNAMIC_RANGE_DB = 5;

const FRAME_MS = 20;

export interface VoiceEnhancementOptions {
  enabled?: boolean;
  targetRmsDbfs?: number;
  maxGainDb?: number;
  minGainDb?: number;
  peakCeiling?: number;
  highPassHz?: number;
  sampleRate?: number;
}

export interface VoiceEnhancementResult {
  /** Nuevo buffer (o el mismo si la mejora está desactivada). */
  audio: Float32Array;
  /** Ganancia aplicada en dB (0 si no se detectó voz o está desactivada). */
  gainDb: number;
  /** true si se detectó voz y se aplicó normalización de nivel. */
  applied: boolean;
  speechDetected: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Filtro pasa-altos biquad (RBJ, Q = 1/√2) aplicado sobre una copia.
 * A 16 kHz y 80 Hz elimina DC/retumbe sin tocar de forma apreciable la voz.
 */
export function highPassFilter(
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE,
  cutoffHz: number = VOICE_HIGH_PASS_HZ,
): Float32Array {
  const output = new Float32Array(samples.length);
  if (cutoffHz <= 0 || cutoffHz >= sampleRate / 2) {
    output.set(samples);
    return output;
  }

  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;

  const b0 = (1 + cosW0) / 2 / a0;
  const b1 = -(1 + cosW0) / a0;
  const b2 = b0;
  const a1 = (-2 * cosW0) / a0;
  const a2 = (1 - alpha) / a0;

  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let index = 0; index < samples.length; index += 1) {
    const x0 = samples[index] ?? 0;
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    output[index] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }

  return output;
}

interface FrameLevel {
  meanSquare: number;
  db: number;
}

function analyzeFrames(audio: Float32Array, frameSize: number): FrameLevel[] {
  const frameCount = Math.floor(audio.length / frameSize);
  const frames: FrameLevel[] = [];
  for (let frame = 0; frame < frameCount; frame += 1) {
    let sumSquares = 0;
    const start = frame * frameSize;
    for (let index = start; index < start + frameSize; index += 1) {
      const sample = audio[index] ?? 0;
      sumSquares += sample * sample;
    }
    const meanSquare = sumSquares / frameSize;
    frames.push({ meanSquare, db: 10 * Math.log10(meanSquare + 1e-12) });
  }
  return frames;
}

export function enhanceVoiceAudio(
  pcm: Float32Array,
  options: VoiceEnhancementOptions = {},
): VoiceEnhancementResult {
  const {
    enabled = true,
    targetRmsDbfs = SPEECH_TARGET_RMS_DBFS,
    maxGainDb = MAX_ENHANCEMENT_GAIN_DB,
    minGainDb = MIN_ENHANCEMENT_GAIN_DB,
    peakCeiling = SPEECH_PEAK_CEILING,
    highPassHz = VOICE_HIGH_PASS_HZ,
    sampleRate = TARGET_SAMPLE_RATE,
  } = options;

  if (!enabled || pcm.length === 0) {
    return { audio: pcm, gainDb: 0, applied: false, speechDetected: false };
  }

  // Copia siempre: el llamador conserva su PCM original si lo necesita.
  const audio = highPassFilter(pcm, sampleRate, highPassHz);
  const frameSize = Math.max(1, Math.round((sampleRate * FRAME_MS) / 1000));
  const frames = analyzeFrames(audio, frameSize);

  if (frames.length === 0) {
    return { audio, gainDb: 0, applied: false, speechDetected: false };
  }

  // Estimación robusta de voz sin depender de un umbral absoluto:
  //  - p10 ≈ piso (silencio/ruido de fondo), p90 ≈ nivel de voz.
  //  - Un ruido estacionario tiene un rango dinámico muy pequeño entre tramas;
  //    en ese caso no se amplifica nada.
  //  - Las tramas activas son las que están dentro de los 10 dB sobre p10 o
  //    dentro de los 15 dB bajo p90, lo que dé un umbral más alto, sin superar p90.
  const sortedLevels = frames.map((frame) => frame.db).sort((a, b) => a - b);
  const lowIndex = Math.floor((sortedLevels.length - 1) * 0.1);
  const highIndex = Math.floor((sortedLevels.length - 1) * 0.9);
  const lowPercentileDb = sortedLevels[lowIndex] ?? -120;
  const highPercentileDb = sortedLevels[highIndex] ?? -120;
  const dynamicRangeDb = highPercentileDb - lowPercentileDb;

  if (dynamicRangeDb < MIN_SPEECH_DYNAMIC_RANGE_DB) {
    return { audio, gainDb: 0, applied: false, speechDetected: false };
  }

  const speechThresholdDb = Math.min(
    highPercentileDb,
    Math.max(lowPercentileDb + 10, highPercentileDb - 15),
  );

  let activeMeanSquareSum = 0;
  let activeFrames = 0;
  for (const frame of frames) {
    if (frame.db >= speechThresholdDb) {
      activeMeanSquareSum += frame.meanSquare;
      activeFrames += 1;
    }
  }

  if (activeFrames === 0) {
    return { audio, gainDb: 0, applied: false, speechDetected: false };
  }

  let peak = 0;
  for (let index = 0; index < audio.length; index += 1) {
    const absolute = Math.abs(audio[index] ?? 0);
    if (absolute > peak) peak = absolute;
  }
  if (peak <= 1e-7) {
    return { audio, gainDb: 0, applied: false, speechDetected: false };
  }

  const activeRms = Math.sqrt(activeMeanSquareSum / activeFrames);
  const targetRms = 10 ** (targetRmsDbfs / 20);
  const minGain = 10 ** (minGainDb / 20);
  const maxGain = 10 ** (maxGainDb / 20);

  let gain = clamp(targetRms / activeRms, minGain, maxGain);
  // Techo de pico: si la ganancia deseada hiciera clip, se reduce lo justo.
  if (peak * gain > peakCeiling) {
    gain = peakCeiling / peak;
  }

  for (let index = 0; index < audio.length; index += 1) {
    audio[index] = clamp((audio[index] ?? 0) * gain, -1, 1);
  }

  return {
    audio,
    gainDb: 20 * Math.log10(gain),
    applied: true,
    speechDetected: true,
  };
}
