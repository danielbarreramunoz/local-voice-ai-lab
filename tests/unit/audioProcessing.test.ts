import { describe, expect, it } from 'vitest';
import {
  MAX_ENHANCEMENT_GAIN_DB,
  SPEECH_TARGET_RMS_DBFS,
  enhanceVoiceAudio,
  highPassFilter,
} from '../../src/infrastructure/audio/voiceEnhancement';

const SAMPLE_RATE = 16000;

/** Señal de voz sintética: ráfagas de tonos con armónicos y pausas de silencio. */
function makeSpeechLike(
  amplitude: number,
  options: { seconds?: number; withSilence?: boolean; frequency?: number } = {},
): Float32Array {
  const { seconds = 2, withSilence = true, frequency = 180 } = options;
  const total = Math.round(seconds * SAMPLE_RATE);
  const signal = new Float32Array(total);
  const speechEnd = withSilence ? Math.floor(total * 0.7) : total;
  for (let i = 0; i < speechEnd; i += 1) {
    const t = i / SAMPLE_RATE;
    // Armónicos type voz + modulación de amplitud por sílabas (~4 Hz).
    const syllable = 0.65 + 0.35 * Math.sin(2 * Math.PI * 4 * t);
    const wave =
      0.62 * Math.sin(2 * Math.PI * frequency * t) +
      0.25 * Math.sin(2 * Math.PI * frequency * 2 * t + 0.4) +
      0.13 * Math.sin(2 * Math.PI * frequency * 3 * t + 0.9);
    signal[i] = amplitude * syllable * wave;
  }
  return signal;
}

function rms(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}

function rmsDb(samples: Float32Array): number {
  return 20 * Math.log10(rms(samples) + 1e-12);
}

function peak(samples: Float32Array): number {
  let max = 0;
  for (const sample of samples) max = Math.max(max, Math.abs(sample));
  return max;
}

describe('highPassFilter', () => {
  it('elimina componente DC y conserva la señal de voz', () => {
    const dc = new Float32Array(SAMPLE_RATE).fill(0.3);
    const filteredDc = highPassFilter(dc, SAMPLE_RATE, 80);
    // Tras el transitorio inicial, un DC puro debe quedar prácticamente en cero.
    expect(Math.abs(rms(filteredDc.subarray(SAMPLE_RATE / 2)))).toBeLessThan(0.001);

    const tone = new Float32Array(SAMPLE_RATE);
    for (let i = 0; i < tone.length; i += 1) {
      tone[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE);
    }
    const filteredTone = highPassFilter(tone, SAMPLE_RATE, 80);
    const stable = filteredTone.subarray(SAMPLE_RATE / 4);
    const originalStable = tone.subarray(SAMPLE_RATE / 4);
    const gainDb = 20 * Math.log10(rms(stable) / rms(originalStable));
    expect(gainDb).toBeGreaterThan(-0.3);
    expect(gainDb).toBeLessThan(0.3);
  });

  it('atenúa fuertemente un tono de 30 Hz (retumbe)', () => {
    const rumble = new Float32Array(SAMPLE_RATE);
    for (let i = 0; i < rumble.length; i += 1) {
      rumble[i] = 0.4 * Math.sin((2 * Math.PI * 30 * i) / SAMPLE_RATE);
    }
    const filtered = highPassFilter(rumble, SAMPLE_RATE, 80);
    const stableOriginal = rumble.subarray(SAMPLE_RATE / 2);
    const stableFiltered = filtered.subarray(SAMPLE_RATE / 2);
    const attenuationDb = 20 * Math.log10(rms(stableFiltered) / rms(stableOriginal));
    expect(attenuationDb).toBeLessThan(-8);
  });

  it('no muta el arreglo de entrada', () => {
    const input = makeSpeechLike(0.1, { seconds: 0.5, withSilence: false });
    const copy = Float32Array.from(input);
    highPassFilter(input, SAMPLE_RATE, 80);
    expect(input).toEqual(copy);
  });
});

describe('enhanceVoiceAudio', () => {
  it('si está desactivada devuelve el mismo PCM sin cambios', () => {
    const input = makeSpeechLike(0.02, { seconds: 1, withSilence: false });
    const result = enhanceVoiceAudio(input, { enabled: false });
    expect(result.audio).toBe(input);
    expect(result.gainDb).toBe(0);
    expect(result.applied).toBe(false);
    expect(result.speechDetected).toBe(false);
  });

  it('sube una voz muy baja hacia el objetivo de -18 dBFS', () => {
    // Voz baja (~-39 dBFS): debería recibir alrededor de +21 dB.
    const quiet = makeSpeechLike(0.03, { seconds: 2, withSilence: true });
    const quietRmsDb = rmsDb(quiet);
    expect(quietRmsDb).toBeLessThan(-30);

    const result = enhanceVoiceAudio(quiet, { enabled: true });
    expect(result.applied).toBe(true);
    expect(result.speechDetected).toBe(true);
    expect(result.gainDb).toBeGreaterThan(15);
    expect(result.gainDb).toBeLessThanOrEqual(MAX_ENHANCEMENT_GAIN_DB);
    // El RMS de la señal mejorada completa (incluye pausas) debe acercarse al objetivo.
    expect(rmsDb(result.audio)).toBeGreaterThan(quietRmsDb + 12);
    expect(rmsDb(result.audio)).toBeGreaterThan(SPEECH_TARGET_RMS_DBFS - 8);
    expect(rmsDb(result.audio)).toBeLessThanOrEqual(SPEECH_TARGET_RMS_DBFS + 2);
    expect(peak(result.audio)).toBeLessThanOrEqual(0.9401);
  });

  it('limita la ganancia máxima a +24 dB en señales extremadamente bajas', () => {
    const tiny = makeSpeechLike(0.0012, { seconds: 2, withSilence: false });
    const result = enhanceVoiceAudio(tiny, { enabled: true });
    expect(result.applied).toBe(true);
    expect(result.gainDb).toBeLessThanOrEqual(MAX_ENHANCEMENT_GAIN_DB + 1e-6);
    expect(result.gainDb).toBeGreaterThan(MAX_ENHANCEMENT_GAIN_DB - 0.5);
  });

  it('atenúa una grabación demasiado fuerte para acercarla al objetivo', () => {
    const loud = makeSpeechLike(0.8, { seconds: 2, withSilence: false });
    const result = enhanceVoiceAudio(loud, { enabled: true });
    expect(result.applied).toBe(true);
    expect(result.gainDb).toBeLessThan(0);
    expect(peak(result.audio)).toBeLessThanOrEqual(0.9401);
    expect(rmsDb(result.audio)).toBeLessThan(rmsDb(loud) - 3);
  });

  it('respeta el techo de pico aunque haya un impulso fuerte aislado', () => {
    const quiet = makeSpeechLike(0.02, { seconds: 2, withSilence: false });
    quiet[Math.floor(quiet.length / 2)] = 0.95; // clic/ruido alto aislado
    const result = enhanceVoiceAudio(quiet, { enabled: true });
    expect(result.applied).toBe(true);
    expect(peak(result.audio)).toBeLessThanOrEqual(0.9401);
    // El pico obliga a limitar la ganancia por debajo de la que pediría el RMS.
    expect(result.gainDb).toBeLessThan(MAX_ENHANCEMENT_GAIN_DB);
    expect(result.audio.length).toBe(quiet.length);
  });

  it('no amplifica silencio ni ruido constante sin voz', () => {
    const silence = new Float32Array(SAMPLE_RATE);
    const silenceResult = enhanceVoiceAudio(silence, { enabled: true });
    expect(silenceResult.applied).toBe(false);
    expect(silenceResult.speechDetected).toBe(false);
    expect(silenceResult.gainDb).toBe(0);
    expect(peak(silenceResult.audio)).toBe(0);

    // Ruido blanco determinista y constante: no hay tramas 10 dB sobre el piso.
    const noise = new Float32Array(SAMPLE_RATE);
    let seed = 123456789;
    for (let i = 0; i < noise.length; i += 1) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      noise[i] = ((seed / 0x7fffffff) * 2 - 1) * 0.002;
    }
    const noiseResult = enhanceVoiceAudio(noise, { enabled: true });
    expect(noiseResult.applied).toBe(false);
    expect(noiseResult.gainDb).toBe(0);
    expect(noiseResult.audio.length).toBe(noise.length);
  });

  it('no muta el PCM original', () => {
    const input = makeSpeechLike(0.05, { seconds: 1, withSilence: true });
    const snapshot = Float32Array.from(input);
    const result = enhanceVoiceAudio(input, { enabled: true });
    expect(input).toEqual(snapshot);
    expect(result.audio).not.toBe(input);
    expect(result.audio.length).toBe(input.length);
  });

  it('maneja buffers vacíos o más cortos que una trama sin fallar', () => {
    const empty = enhanceVoiceAudio(new Float32Array(0), { enabled: true });
    expect(empty.audio.length).toBe(0);
    expect(empty.applied).toBe(false);
    expect(empty.gainDb).toBe(0);

    const veryShort = enhanceVoiceAudio(new Float32Array([0.1, -0.1, 0.05]), { enabled: true });
    expect(veryShort.audio.length).toBe(3);
    expect(veryShort.applied).toBe(false);
    expect(Number.isFinite(veryShort.gainDb)).toBe(true);
  });
});
