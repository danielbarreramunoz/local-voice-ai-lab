import { sanitizeLiveEvents } from '../../lib/liveEvents';
import { joinWords, sanitizeWords } from '../../lib/words';
import type { LiveEvent } from '../../types/live';
import type { TimestampedWord } from '../../types/transcription';

/** ABI v10 de `include/tinyasr.h` + `web/wasm/src/lib.rs` (build oficial). */
export const EXPECTED_TINYASR_API_VERSION = 10;
const AUDIO_CHUNK_SAMPLES = 80_000; // 5 s a 16 kHz, igual que el demo oficial
const ERROR_BUFFER_BYTES = 512;
const PARA_ERROR_BUFFER_BYTES = 256;

interface TinyAsrExports {
  memory: WebAssembly.Memory;
  tinyasr_version(): number;
  tinyasr_alloc(length: number): number;
  tinyasr_dealloc(pointer: number, length: number): void;
  tinyasr_load(
    asr: number,
    asrLength: number,
    vad: number,
    vadLength: number,
    err: number,
    errLength: number,
  ): number;
  tinyasr_set_para(
    models: number,
    para: number,
    paraLength: number,
    err: number,
    errLength: number,
  ): number;
  tinyasr_free(models: number): void;
  tinyasr_lang_count(models: number): number;
  tinyasr_lang(models: number, index: number): number;
  tinyasr_file_new(
    models: number,
    lang: number,
    beam: number,
    err: number,
    errLength: number,
  ): number;
  tinyasr_file_push(file: number, pcm: number, count: number): void;
  tinyasr_file_finish(file: number): void;
  tinyasr_file_next(file: number): number;
  tinyasr_file_free(file: number): void;
  tinyasr_clock(): number;
  tinyasr_session_new(
    models: number,
    lang: number,
    clock: number,
    beam: number,
    lowCpu: number,
    err: number,
    errLength: number,
  ): number;
  tinyasr_session_push(session: number, pcm: number, count: number): number;
  tinyasr_session_finish(session: number): number;
  tinyasr_session_free(session: number): void;
}

export interface LoadedWasm {
  exports: TinyAsrExports;
  variant: 'relaxed' | 'standard';
  apiVersion: number;
  wasmInitMs: number;
}

export interface LoadedModelInfo {
  modelBytes: number;
  langs: string[];
  paraEnabled: boolean;
}

export interface EngineTranscription {
  text: string;
  words: TimestampedWord[];
  inferenceMs: number;
}

interface AllocatedBlock {
  pointer: number;
  length: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/**
 * Descomprime gzip si el buffer lo es. Un servidor puede entregar el `.gz` ya
 * descomprimido mediante `Content-Encoding: gzip`; en ese caso se usa tal cual.
 */
export async function maybeGunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (!isGzip(new Uint8Array(buffer))) return buffer;
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este navegador no soporta DecompressionStream (necesario para descomprimir el modelo).');
  }
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`No se pudo descargar ${url}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok) {
    throw new Error(`No se pudo descargar ${url} (HTTP ${response.status}).`);
  }
  return response.arrayBuffer();
}

export interface FetchProgressOptions {
  expectedBytes?: number;
  onProgress?: (loadedBytes: number, totalBytes: number) => void;
}

/** Descarga con progreso para el modelo principal. */
export async function fetchBytesWithProgress(
  url: string,
  options: FetchProgressOptions = {},
): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`No se pudo descargar ${url}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok) {
    throw new Error(`No se pudo descargar ${url} (HTTP ${response.status}).`);
  }

  const headerTotal = Number(response.headers.get('content-length'));
  const totalBytes = Number.isFinite(headerTotal) && headerTotal > 0 ? headerTotal : (options.expectedBytes ?? 0);

  if (!response.body) {
    const buffer = await response.arrayBuffer();
    options.onProgress?.(buffer.byteLength, totalBytes || buffer.byteLength);
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  options.onProgress?.(0, totalBytes);

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      options.onProgress?.(loaded, totalBytes);
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  options.onProgress?.(loaded, totalBytes || loaded);
  return merged.buffer;
}

/**
 * Descarga e instancia el build oficial single-thread de TinyASR en un Worker.
 * Usa relaxed SIMD si el navegador lo valida; si no, el build SIMD128 estándar.
 */
export async function loadTinyAsrWasm(relaxedWasmUrl: string, fallbackWasmUrl: string): Promise<LoadedWasm> {
  if (typeof WebAssembly === 'undefined') {
    throw new Error('Este navegador no soporta WebAssembly.');
  }

  const start = performance.now();
  let bytes: ArrayBuffer | null = null;
  let variant: 'relaxed' | 'standard' = 'standard';

  try {
    const relaxed = await fetchBytes(relaxedWasmUrl);
    if (WebAssembly.validate(relaxed)) {
      bytes = relaxed;
      variant = 'relaxed';
    }
  } catch {
    // se intenta el build estándar
  }

  if (!bytes) {
    const standard = await fetchBytes(fallbackWasmUrl);
    if (!WebAssembly.validate(standard)) {
      throw new Error(
        'El navegador no puede validar el WebAssembly de TinyASR (requiere soporte SIMD128).',
      );
    }
    bytes = standard;
    variant = 'standard';
  }

  let instance: WebAssembly.Instance;
  try {
    const module = await WebAssembly.compile(bytes);
    instance = await WebAssembly.instantiate(module, {
      env: { now: () => performance.now() / 1000 },
    });
  } catch (error) {
    throw new Error(
      `No se pudo instanciar TinyASR WebAssembly: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const exports = instance.exports as unknown as TinyAsrExports;
  if (
    typeof exports.tinyasr_version !== 'function' ||
    typeof exports.tinyasr_load !== 'function' ||
    typeof exports.tinyasr_file_new !== 'function' ||
    !(exports.memory instanceof WebAssembly.Memory)
  ) {
    throw new Error('El binario WebAssembly no expone la API esperada de TinyASR.');
  }

  const apiVersion = Number(exports.tinyasr_version());
  if (apiVersion !== EXPECTED_TINYASR_API_VERSION) {
    throw new Error(
      `Versión de API TinyASR incompatible: se esperaba ${EXPECTED_TINYASR_API_VERSION} y se recibió ${apiVersion}.`,
    );
  }

  return {
    exports,
    variant,
    apiVersion,
    wasmInitMs: performance.now() - start,
  };
}

/**
 * Envoltorio de la ABI C de TinyASR. Gestiona memoria WASM, errores y liberación
 * de recursos. Todas las llamadas se ejecutan de forma síncrona en el Worker.
 */
export class TinyAsrWasmEngine {
  private readonly exports: TinyAsrExports;
  private modelsPointer = 0;
  private sessionPointer = 0;

  constructor(wasm: LoadedWasm) {
    this.exports = wasm.exports;
  }

  private memory(): Uint8Array {
    return new Uint8Array(this.exports.memory.buffer);
  }

  private alloc(length: number): number {
    const pointer = this.exports.tinyasr_alloc(Math.max(1, length));
    if (!pointer) {
      throw new Error('TinyASR WebAssembly se quedó sin memoria al reservar un buffer.');
    }
    return pointer;
  }

  private allocBytes(bytes: Uint8Array): AllocatedBlock {
    const pointer = this.alloc(bytes.length);
    this.memory().set(bytes, pointer);
    return { pointer, length: bytes.length };
  }

  private allocCString(value: string): AllocatedBlock {
    return this.allocBytes(textEncoder.encode(`${value}\0`));
  }

  private dealloc(block: AllocatedBlock | null): void {
    if (block) this.exports.tinyasr_dealloc(block.pointer, block.length);
  }

  private readCString(pointer: number): string {
    if (!pointer) return '';
    const memory = this.memory();
    let end = pointer;
    while (end < memory.length && memory[end] !== 0) end += 1;
    return textDecoder.decode(memory.subarray(pointer, end));
  }

  private readErrorBuffer(pointer: number, length: number): string {
    const memory = this.memory();
    let end = pointer;
    const limit = Math.min(memory.length, pointer + length);
    while (end < limit && memory[end] !== 0) end += 1;
    return textDecoder.decode(memory.subarray(pointer, end)).trim();
  }

  /** Carga modelo `.tzf` + Silero VAD (y opcionalmente tinypar) en memoria WASM. */
  loadModel(asr: Uint8Array, vad: Uint8Array, para: Uint8Array | null): LoadedModelInfo {
    // Una sesión en vivo usa el modelo actual; se cancela antes de reemplazarlo.
    this.cancelLiveSession();
    if (this.modelsPointer) {
      this.exports.tinyasr_free(this.modelsPointer);
      this.modelsPointer = 0;
    }

    let asrBlock: AllocatedBlock | null = null;
    let vadBlock: AllocatedBlock | null = null;
    let errorPointer = 0;
    try {
      asrBlock = this.allocBytes(asr);
      vadBlock = this.allocBytes(vad);
      errorPointer = this.alloc(ERROR_BUFFER_BYTES);
      this.memory()[errorPointer] = 0;

      const pointer = this.exports.tinyasr_load(
        asrBlock.pointer,
        asrBlock.length,
        vadBlock.pointer,
        vadBlock.length,
        errorPointer,
        ERROR_BUFFER_BYTES,
      );

      if (!pointer) {
        const reason = this.readErrorBuffer(errorPointer, ERROR_BUFFER_BYTES);
        throw new Error(reason || 'tinyasr_load devolvió NULL sin detalle.');
      }

      this.modelsPointer = pointer;

      let paraEnabled = false;
      if (para && para.length > 0) {
        let paraBlock: AllocatedBlock | null = null;
        let paraErrorPointer = 0;
        try {
          paraBlock = this.allocBytes(para);
          paraErrorPointer = this.alloc(PARA_ERROR_BUFFER_BYTES);
          this.memory()[paraErrorPointer] = 0;
          paraEnabled =
            this.exports.tinyasr_set_para(
              pointer,
              paraBlock.pointer,
              paraBlock.length,
              paraErrorPointer,
              PARA_ERROR_BUFFER_BYTES,
            ) === 1;
        } catch {
          paraEnabled = false;
        } finally {
          this.dealloc(paraBlock);
          if (paraErrorPointer) this.exports.tinyasr_dealloc(paraErrorPointer, PARA_ERROR_BUFFER_BYTES);
        }
      }

      const count = Number(this.exports.tinyasr_lang_count(pointer));
      const langs: string[] = [];
      for (let index = 0; index < count; index += 1) {
        const pointerToLang = this.exports.tinyasr_lang(pointer, index);
        const code = this.readCString(pointerToLang);
        if (code) langs.push(code);
      }

      return { modelBytes: asr.length, langs, paraEnabled };
    } catch (error) {
      if (this.modelsPointer) {
        this.exports.tinyasr_free(this.modelsPointer);
        this.modelsPointer = 0;
      }
      throw error;
    } finally {
      this.dealloc(asrBlock);
      this.dealloc(vadBlock);
      if (errorPointer) this.exports.tinyasr_dealloc(errorPointer, ERROR_BUFFER_BYTES);
    }
  }

  /**
   * Transcribe PCM mono float32 a 16 kHz. Una lengua por reconocimiento
   * (API v10); el llamador debe pasar un único código, p. ej. "es".
   */
  transcribe(pcm: Float32Array, language: string, beam: number): EngineTranscription {
    if (!this.modelsPointer) {
      throw new Error('El modelo TinyASR no está cargado.');
    }
    if (pcm.length === 0) {
      throw new Error('El audio está vacío; no hay nada que transcribir.');
    }

    const startedAt = performance.now();
    const langBlock = this.allocCString(language);
    const errorPointer = this.alloc(ERROR_BUFFER_BYTES);
    this.memory()[errorPointer] = 0;

    let filePointer = 0;
    let scratchPointer = 0;
    let scratchSamples = 0;
    const words: TimestampedWord[] = [];
    let text = '';

    try {
      filePointer = this.exports.tinyasr_file_new(
        this.modelsPointer,
        langBlock.pointer,
        Math.max(1, Math.trunc(beam)),
        errorPointer,
        ERROR_BUFFER_BYTES,
      );

      if (!filePointer) {
        const reason = this.readErrorBuffer(errorPointer, ERROR_BUFFER_BYTES);
        throw new Error(reason || `No se pudo iniciar el reconocimiento en "${language}".`);
      }

      const drain = (): void => {
        for (;;) {
          const jsonPointer = this.exports.tinyasr_file_next(filePointer);
          if (!jsonPointer) break;
          const json = this.readCString(jsonPointer);
          if (!json) continue;
          let parsed: unknown;
          try {
            parsed = JSON.parse(json);
          } catch {
            throw new Error('TinyASR devolvió una respuesta JSON inválida durante la transcripción.');
          }
          // La API de archivo devuelve [{ text, start, end }].
          if (Array.isArray(parsed)) {
            for (const word of sanitizeWords(parsed)) words.push(word);
          } else {
            for (const word of sanitizeWords([parsed])) words.push(word);
          }
        }
      };

      for (let offset = 0; offset < pcm.length; offset += AUDIO_CHUNK_SAMPLES) {
        const count = Math.min(AUDIO_CHUNK_SAMPLES, pcm.length - offset);
        if (scratchSamples < count) {
          if (scratchPointer) this.exports.tinyasr_dealloc(scratchPointer, scratchSamples * 4);
          scratchPointer = this.alloc(count * 4);
          scratchSamples = count;
        }

        const view = new Float32Array(this.exports.memory.buffer, scratchPointer, count);
        for (let index = 0; index < count; index += 1) {
          const value = pcm[offset + index] ?? 0;
          view[index] = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
        }

        this.exports.tinyasr_file_push(filePointer, scratchPointer, count);
        drain();
      }

      this.exports.tinyasr_file_finish(filePointer);
      drain();
      text = joinWords(words);
    } finally {
      if (filePointer) this.exports.tinyasr_file_free(filePointer);
      if (scratchPointer) this.exports.tinyasr_dealloc(scratchPointer, scratchSamples * 4);
      this.exports.tinyasr_dealloc(langBlock.pointer, langBlock.length);
      this.exports.tinyasr_dealloc(errorPointer, ERROR_BUFFER_BYTES);
    }

    // La medición cubre file_new → drenaje final → file_free y liberación de buffers.
    const inferenceMs = performance.now() - startedAt;
    return { text, words, inferenceMs };
  }

  // ---------------------------------------------------------------------------
  // Sesión en vivo (streaming) — API v10: tinyasr_session_*
  // ---------------------------------------------------------------------------

  /**
   * Abre una sesión de streaming para un único idioma. El reloj que pide la
   * ABI es el puntero de tabla que devuelve `tinyasr_clock()` (usa env.now).
   */
  startLiveSession(language: string, beam: number): void {
    if (!this.modelsPointer) {
      throw new Error('El modelo TinyASR no está cargado.');
    }
    this.cancelLiveSession();

    const langBlock = this.allocCString(language);
    const errorPointer = this.alloc(ERROR_BUFFER_BYTES);
    this.memory()[errorPointer] = 0;

    try {
      const pointer = this.exports.tinyasr_session_new(
        this.modelsPointer,
        langBlock.pointer,
        this.exports.tinyasr_clock(),
        Math.max(1, Math.trunc(beam)),
        0, // lowCpu: 0 = usar el beam completo en los re-decodes
        errorPointer,
        ERROR_BUFFER_BYTES,
      );

      if (!pointer) {
        const reason = this.readErrorBuffer(errorPointer, ERROR_BUFFER_BYTES);
        throw new Error(reason || `No se pudo iniciar la sesión en vivo en "${language}".`);
      }

      this.sessionPointer = pointer;
    } finally {
      this.dealloc(langBlock);
      this.exports.tinyasr_dealloc(errorPointer, ERROR_BUFFER_BYTES);
    }
  }

  private parseLiveEvents(pointer: number): LiveEvent[] {
    if (!pointer) return [];
    const json = this.readCString(pointer);
    if (!json) return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error('TinyASR devolvió eventos JSON inválidos durante la sesión en vivo.');
    }
    return sanitizeLiveEvents(parsed);
  }

  /**
   * Empuja un bloque de PCM mono 16 kHz a la sesión en vivo y devuelve los
   * eventos generados (commit, replace, partial, eou). Nunca deja un buffer
   * WASM sin liberar, incluso si la llamada nativa falla.
   */
  pushLiveAudio(pcm: Float32Array): LiveEvent[] {
    if (!this.sessionPointer) {
      throw new Error('No hay una sesión en vivo activa.');
    }
    if (pcm.length === 0) return [];

    let audioPointer = 0;
    try {
      audioPointer = this.alloc(pcm.length * 4);
      const view = new Float32Array(this.exports.memory.buffer, audioPointer, pcm.length);
      for (let index = 0; index < pcm.length; index += 1) {
        const value = pcm[index] ?? 0;
        view[index] = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
      }
      const eventPointer = this.exports.tinyasr_session_push(
        this.sessionPointer,
        audioPointer,
        pcm.length,
      );
      return this.parseLiveEvents(eventPointer);
    } finally {
      if (audioPointer) this.exports.tinyasr_dealloc(audioPointer, pcm.length * 4);
    }
  }

  /** Finaliza la sesión (emite los eventos finales) y libera el objeto siempre. */
  finishLiveSession(): LiveEvent[] {
    const session = this.sessionPointer;
    if (!session) {
      throw new Error('No hay una sesión en vivo activa.');
    }
    this.sessionPointer = 0;

    try {
      const eventPointer = this.exports.tinyasr_session_finish(session);
      return this.parseLiveEvents(eventPointer);
    } finally {
      this.exports.tinyasr_session_free(session);
    }
  }

  /** Descarta la sesión en vivo sin finalizarla (error, cancelación, desmontaje). */
  cancelLiveSession(): void {
    if (this.sessionPointer) {
      this.exports.tinyasr_session_free(this.sessionPointer);
      this.sessionPointer = 0;
    }
  }

  /** Libera el modelo cargado (el WebAssembly sigue vivo hasta terminar el Worker). */
  disposeModel(): void {
    this.cancelLiveSession();
    if (this.modelsPointer) {
      this.exports.tinyasr_free(this.modelsPointer);
      this.modelsPointer = 0;
    }
  }
}
