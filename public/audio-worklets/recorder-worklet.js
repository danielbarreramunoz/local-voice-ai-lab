/**
 * AudioWorkletProcessor del grabador.
 *
 * Captura el micrófono a la frecuencia nativa del AudioContext y lo remuestrea
 * a 16 kHz mono (float32), el formato que exige TinyASR. El remuestreo sigue el
 * enfoque del demo oficial de TinyASR: promedio de 3 muestras cuando el ratio
 * es >= 2 e interpolación lineal entre muestras.
 *
 * Mensajes desde el hilo principal:
 *   { type: 'pause' }  → deja de emitir audio
 *   { type: 'resume' } → reanuda la captura
 *   { type: 'flush' }  → emite el resto pendiente y responde { type: 'flushed' }
 */
const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 640; // 40 ms a 16 kHz

class LocalVoiceRecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / TARGET_SAMPLE_RATE;
    this.active = true;
    this.previous = 0;
    this.phase = 0;
    this.output = [];

    this.port.onmessage = (event) => {
      const data = event.data || {};
      if (data.type === 'pause') {
        this.active = false;
        this.output = [];
        this.phase = 0;
      } else if (data.type === 'resume') {
        this.active = true;
        this.output = [];
        this.phase = 0;
      } else if (data.type === 'flush') {
        this.emit(true);
        this.port.postMessage({ type: 'flushed' });
      }
    };
  }

  emit(force) {
    if (this.output.length === 0) return;
    const usable = force
      ? this.output.length
      : Math.floor(this.output.length / CHUNK_SAMPLES) * CHUNK_SAMPLES;
    if (usable <= 0) return;
    const chunk = Float32Array.from(this.output.slice(0, usable));
    this.output = this.output.slice(usable);
    this.port.postMessage(chunk, [chunk.buffer]);
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || channel.length === 0) return true;

    const n = channel.length;
    if (!this.active) {
      this.previous = channel[n - 1];
      return true;
    }

    const ratio = this.ratio;
    const filtered = new Float32Array(n);
    for (let j = 0; j < n; j += 1) {
      const before = j > 0 ? channel[j - 1] : this.previous;
      const current = channel[j];
      const after = j + 1 < n ? channel[j + 1] : current;
      filtered[j] = ratio >= 2 ? (before + current + after) / 3 : current;
    }

    let t = this.phase;
    const limit = n - 1;
    while (t < limit) {
      const k = Math.floor(t);
      const fraction = t - k;
      const a = k < 0 ? this.previous : filtered[k];
      const b = filtered[k + 1];
      this.output.push(a + (b - a) * fraction);
      t += ratio;
    }

    this.phase = t - n;
    if (this.phase < 0) this.phase = 0;
    this.previous = channel[n - 1];

    this.emit(false);
    return true;
  }
}

registerProcessor('local-voice-recorder', LocalVoiceRecorderProcessor);
