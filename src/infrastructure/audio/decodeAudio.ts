import { TARGET_SAMPLE_RATE } from './recorderService';

/**
 * Decodifica un archivo de audio (WAV, MP3, etc.) con la Web Audio API y lo
 * convierte a PCM mono float32 a 16 kHz, el formato de entrada de TinyASR.
 * Se usa un OfflineAudioContext a 16 kHz para que el navegador haga el
 * remuestreo y la mezcla a mono.
 */
export async function decodeAudioBufferToMono16k(data: ArrayBuffer): Promise<Float32Array> {
  if (data.byteLength === 0) {
    throw new Error('El archivo de audio está vacío.');
  }

  const context = new AudioContext();
  try {
    let decoded: AudioBuffer;
    try {
      decoded = await context.decodeAudioData(data.slice(0));
    } catch {
      throw new Error('El navegador no pudo decodificar el archivo de audio. Prueba con WAV, MP3, OGG o M4A.');
    }

    if (!Number.isFinite(decoded.duration) || decoded.duration <= 0) {
      throw new Error('El audio no tiene una duración válida.');
    }

    const frameCount = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0).slice();
  } finally {
    await context.close().catch(() => undefined);
  }
}

export async function decodeAudioFileToMono16k(file: File): Promise<Float32Array> {
  const buffer = await file.arrayBuffer();
  return decodeAudioBufferToMono16k(buffer);
}
