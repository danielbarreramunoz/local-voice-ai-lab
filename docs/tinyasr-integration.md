# Integración de TinyASR

Este documento registra la investigación sobre la implementación oficial de TinyASR y cómo se integró realmente en LOCAL VOICE AI LAB.

## 1. Fuentes y versión fijada

- Repositorio oficial: <https://github.com/dkaraush/tinyasr>
- Modelo en Hugging Face: <https://huggingface.co/TelegramMessenger/TinyASR>
- Demo web oficial: <https://dkaraush.github.io/tinyasr/web/>
- Commit clonado para investigación e integración: `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` (29 de diciembre de 2026).
- Versión de API verificada en ejecución: `tinyasr_version() === 10`.
- Licencia: Apache License 2.0 (código y modelos; ver `LICENSE` upstream y `public/tinyasr/LICENSE-tinyasr.txt`).

> **Nota sobre documentación desactualizada**: algunos fragmentos públicos de terceros muestran una API anterior (v9) con listas de idiomas y `startLang`. El código y el binario oficiales fijados en este proyecto usan **API v10**: `tinyasr_file_new(models, lang, beam, err, errLen)` y `tinyasr_session_new(models, lang, clock, beam, lowCpu, err, errLen)` aceptan **un solo idioma**. La integración se hizo contra `include/tinyasr.h`, `web/wasm/src/lib.rs` y el demo `web/index.html` del commit indicado, y se validó ejecutando el binario.

No se inventó ningún paquete, método ni interfaz. No se modificó ni recompiló TinyASR.

## 2. Qué archivos requiere TinyASR

| Activo | Origen upstream | Tamaño | Formato que espera la API | Uso en la app |
| --- | --- | ---: | --- | --- |
| `tinyasr.wasm` | `web/tinyasr.wasm` | 885 977 B | WASM single-thread SIMD128 | Fallback si el navegador no valida relaxed SIMD |
| `tinyasr-relaxed.wasm` | `web/tinyasr-relaxed.wasm` | 881 201 B | WASM single-thread SIMD128 + relaxed SIMD | Primera opción; misma ABI y resultados |
| `en-es-it-pt.tzf.gz` | `models/en-es-it-pt.tzf.gz` | 32 201 841 B (gzip) → 36 923 569 B | `.tzf` **descomprimido** (INT4, TZF actual) | Modelo de reconocimiento; declara `en, es, it, pt` |
| `silero_vad.onnx.gz` | `models/silero_vad.onnx.gz` | 1 936 861 B → 2 204 103 B | ONNX **descomprimido** (v5/v6) | Detección de actividad de voz usada por la librería |
| `tinypar.tpar.gz` | `models/tinypar.tpar.gz` | 714 848 B → 809 036 B | `.tpar` **descomprimido** | Opcional: párrafos/saltos de línea |

Los `.gz` se descomprimen en el Worker con `DecompressionStream('gzip')`. Si el servidor ya los entrega descomprimidos por `Content-Encoding: gzip`, la app detecta que los primeros bytes no son `1f 8b` y usa el buffer tal cual.

`tinyasr_load` **copia** los buffers de modelo y VAD a memoria WASM, por lo que los buffers de entrada pueden liberarse inmediatamente después de la llamada. `tinyasr_set_para` también copia el `.tpar`.

No se incluyen `tinylid.bin` (identificación de idioma) ni los WASM multi-hilo.

## 3. Cómo se carga e invoca el WebAssembly

El demo oficial y esta integración instancian el módulo con una única importación de entorno:

```ts
const module = await WebAssembly.compile(wasmBytes);
const instance = await WebAssembly.instantiate(module, {
  env: {
    // El reloj que usa TinyASR para sesiones en vivo; en unidades de segundos.
    now: () => performance.now() / 1000,
  },
});
const exports = instance.exports; // memory + funciones tinyasr_*
```

- El build single-thread **exporta su propia `memory`**; no se importa `env.memory`.
- No se usa `wasm-bindgen`, `wasm-pack` ni glue JS: la ABI es C plana y se invoca directamente.
- Se valida primero `tinyasr-relaxed.wasm` con `WebAssembly.validate`; si falla, se usa `tinyasr.wasm`.
- Se comprueba que `tinyasr_version()` devuelva `10`; si no, se lanza un error explícito.
- En el Worker, todo el trabajo pesado ocurre fuera del hilo de UI.

## 4. ABI utilizada (API v10)

Definiciones relevantes de `include/tinyasr.h` y `web/wasm/src/lib.rs`:

```c
uint32_t tinyasr_version(void);

// Memoria para JavaScript (web/wasm/src/lib.rs): 16-byte aligned.
uint8_t *tinyasr_alloc(size_t n);
void tinyasr_dealloc(uint8_t *p, size_t n);

// Modelo: .tzf sin comprimir + silero_vad.onnx; devuelve NULL y escribe err si falla.
tinyasr_models *tinyasr_load(const uint8_t *asr, size_t asr_len,
                             const uint8_t *vad, size_t vad_len,
                             char *err, size_t err_len);

int tinyasr_set_para(tinyasr_models *m, const uint8_t *para, size_t para_len,
                     char *err, size_t err_len); // 1 éxito, 0 fallo
void tinyasr_free(tinyasr_models *m);
uint32_t tinyasr_lang_count(const tinyasr_models *m);
const char *tinyasr_lang(const tinyasr_models *m, uint32_t i);

// Archivo completo (la API que usa esta app):
tinyasr_file *tinyasr_file_new(const tinyasr_models *m, const char *lang,
                               uint32_t beam, char *err, size_t err_len);
void tinyasr_file_push(tinyasr_file *f, const float *pcm, size_t n);
void tinyasr_file_finish(tinyasr_file *f);
const char *tinyasr_file_next(tinyasr_file *f); // JSON o NULL si necesita más audio
void tinyasr_file_free(tinyasr_file *f);

// Sesiones en vivo (usadas por el modo «En vivo» de Voice Recorder):
tinyasr_session *tinyasr_session_new(const tinyasr_models *m, const char *lang,
                                     double (*clock)(void), uint32_t beam,
                                     int low_cpu, char *err, size_t err_len);
const char *tinyasr_session_push(tinyasr_session *s, const float *pcm, size_t n);
const char *tinyasr_session_finish(tinyasr_session *s);
void tinyasr_session_free(tinyasr_session *s);
```

Comportamiento documentado y comprobado:

- **Un idioma por reconocimiento**. Pasar `NULL`, `""` o una lista produce error. Los códigos se leen con `tinyasr_lang_count`/`tinyasr_lang`; para el modelo incluido son `["en","es","it","pt"]`.
- **Formato de audio**: PCM mono `float32`, **16 kHz**, valores en `[-1, 1]`. La app limpia NaN/Infinito y recorta a `[-1, 1]` antes de copiar a WASM.
- **Errores**: las funciones que crean objetos devuelven `NULL` y escriben el motivo en el buffer `err`. Las funciones de liberación aceptan `NULL`.
- **Cadenas**: las cadenas devueltas son UTF-8 propiedad del objeto y válidas hasta la siguiente llamada sobre ese objeto; se leen y copian de inmediato desde `memory.buffer`.
- **`beam`**: ancho de búsqueda del pase full-context. `0` usa el valor por defecto de la librería (4); la app ofrece `1` (greedy), `2`, `4` (por defecto) y `6`. El demo oficial usa `BEAM=1` por velocidad; este laboratorio prioriza precisión y usa `4` por defecto.
- **`tinyasr_set_para`**: si se carga `tinypar`, los resultados pueden incluir tokens `"\n"`/`"\n\n"`; la app los une como saltos de línea.

## 5. Flujo de carga y transcripción en la app

### 5.1 Carga del modelo (`handleLoadModel` en el Worker)

```text
Promise.all([
  fetch(vadUrl)      → maybeGunzip → bytes VAD,
  fetch(paraUrl)     → maybeGunzip → bytes tinypar (si falla, null),
  fetch(modelUrl, progreso) → maybeGunzip → bytes .tzf
])
→ postMessage 'model-stage' {stage:'loading'}
→ TinyAsrWasmEngine.loadModel(modelBytes, vadBytes, paraBytes)
    ├─ tinyasr_free(modelo anterior) si existía
    ├─ tinyasr_alloc + copia de modelo, VAD y (si hay) tinypar
    ├─ tinyasr_load(asr, asr_len, vad, vad_len, err, 512)
    │    └─ si NULL: leer err y lanzar Error
    ├─ tinyasr_set_para(modelo, para, para_len, err, 256)
    ├─ tinyasr_lang_count / tinyasr_lang → langs
    └─ finally: tinyasr_dealloc de todos los buffers temporales
→ postMessage 'model-ready' {modelFetchMs, modelLoadMs, modelBytes, langs, paraEnabled}
```

`modelFetchMs` cubre descarga + descompresión de los tres activos. `modelLoadMs` cubre solo la llamada nativa de carga/empaquetado en memoria WASM.

### 5.2 Transcripción (`TinyAsrWasmEngine.transcribe`)

```text
tinyasr_file_new(modelo, "es\0", beam, err, 512)   ← si NULL, leer err
para cada bloque de 80 000 muestras (5 s a 16 kHz):
    copiar bloque a un buffer WASM reutilizable de 320 KB
    tinyasr_file_push(file, puntero, count)
    drenar tinyasr_file_next(file) hasta NULL:
        leer c-string JSON → JSON.parse → acumular palabras
tinyasr_file_finish(file)
drenar tinyasr_file_next(file) hasta NULL
finally:
    tinyasr_file_free(file)
    tinyasr_dealloc(buffer de audio, buffer de idioma, buffer de error)
inferenceMs = performance.now() - inicio   (incluye new, push, finish, drenaje, file_free y dealloc)
```

La salida de `tinyasr_file_next` es un arreglo JSON de objetos:

```json
[
  { "text": "Hola,", "start": 0.12, "end": 0.2 },
  { "text": "esta", "start": 0.8, "end": 0.84 }
]
```

La app sanea cada elemento (`text` string, `start`/`end` numéricos, `join` booleano opcional) y une las palabras con `joinWords`, que inserta un espacio salvo que `join === true` o que el token sea un salto de línea.

### 5.3 Protocolo del Worker

`src/workers/tinyasr.worker.ts` serializa los trabajos con una cadena de promesas (`queue`), porque una instancia WASM de TinyASR no debe recibir transcripciones concurrentes.

Mensajes main → Worker:

| Mensaje | Campos | Respuesta |
| --- | --- | --- |
| `init` | `requestId, relaxedWasmUrl, fallbackWasmUrl` | `ready` |
| `load-model` | `requestId, modelUrl, vadUrl, paraUrl, expectedModelBytes` | `progress`*, `model-stage`, `model-ready` |
| `transcribe` | `requestId, audio (Float32Array transferido), language, beam` | `result` |
| `session-start` | `requestId, language, beam` | `session-started` |
| `session-push` | `requestId, audio (Float32Array transferido, chunk de 40 ms)` | `session-events`* (sin respuesta de éxito) |
| `session-finish` | `requestId` | `session-events`* (finales) + `session-finished` |
| `session-cancel` | `requestId` | `session-cancelled` |

Mensajes Worker → main:

| Mensaje | Campos |
| --- | --- |
| `ready` | `requestId, info:{apiVersion, wasmVariant, wasmInitMs, threads}` |
| `progress` | `requestId, progress:{loadedBytes, totalBytes, percent}` |
| `model-stage` | `requestId, stage:'downloading'\|'loading'` |
| `model-ready` | `requestId, info:{modelFetchMs, modelLoadMs, modelBytes, langs, paraEnabled}` |
| `result` | `requestId, text, words, inferenceMs, audioDurationSec, language, beam` |
| `session-started` | `requestId` |
| `session-events` | `events: LiveEvent[]` (sin `requestId`; pertenece a la sesión activa) |
| `session-finished` | `requestId` |
| `session-cancelled` | `requestId` |
| `error` | `requestId, stage:'engine'\|'model'\|'inference', message` |

`TinyAsrClient` correlaciona `requestId`, transfiere una copia del `Float32Array` (para no desanclar el audio original) y propaga errores tipados (`TinyAsrClientError`). Los `session-events` se entregan a `onEvents`; un `error` sin promesa pendiente durante una sesión activa (fallo de `session-push`) se entrega a `onError` y limpia el estado live. Ante `worker.onerror`/`onmessageerror`, rechaza todas las peticiones pendientes, notifica a `onError` si había sesión, marca el Worker como inutilizable y el provider pasa a `ENGINE_ERROR`; el siguiente intento crea un Worker nuevo.

### 5.4 Sesión en vivo (streaming)

La app usa la API de sesión de TinyASR en el modo «En vivo» de Voice Recorder:

1. **Apertura**: `tinyasr_session_new(models, "es", tinyasr_clock(), beam, 0, err, 512)`. El tercer argumento es el puntero de tabla que devuelve `tinyasr_clock()` (la función importada `env.now`); `lowCpu = 0`. La sesión se abre **después** de cargar el modelo (`initEngine` + `loadModel`) y **antes** de abrir el micrófono.
2. **Push**: cada chunk de 640 muestras (40 ms a 16 kHz) del AudioWorklet se copia a un buffer WASM temporal, se llama a `tinyasr_session_push(session, pcm, 640)`, se lee el JSON devuelto y se libera el buffer en `finally`. El Worker procesa los mensajes en orden FIFO (`session-start`, pushes, `session-finish`).
3. **Eventos** (saneados por `sanitizeLiveEvents`):
   - `{"type":"commit","words":[{"text":"Hola,","start":0.5,"end":0.8}, ...]}` → se añaden a las palabras consolidadas y se limpia el parcial.
   - `{"type":"replace","words":[...]}` → sustituye todas las palabras consolidadas (p. ej. `tinypar` o re-decode).
   - `{"type":"partial","open":[...],"tail":[...]}` → reemplaza el texto abierto; `open` se muestra en gris y `tail` más tenue.
   - `{"type":"eou","at":3.2,"p":0.87}` → fin de turno detectado; se muestra como información.
4. **Cierre**: al detener, `tinyasr_session_finish(session)` devuelve los eventos finales (se emiten como `session-events`), se libera la sesión con `tinyasr_session_free(session)` en `finally` y se responde `session-finished`. Después la app ejecuta una pasada **full-context de archivo** sobre el PCM completo (mejorado con AGC/normalización) para obtener el resultado definitivo, timestamps y métricas RTF.
5. **Cancelación**: `session-cancel`/`cancelLiveSession()` libera la sesión sin finalizar (error, desmontaje, fallo de arranque del micrófono). Si falla un `push`, el Worker libera la sesión antes de propagar el error.
6. **Recarga de modelo**: `loadModel()` cancela cualquier sesión activa antes de liberar el modelo anterior, porque la sesión referencia el modelo cargado.

El texto en vivo es el del pase streaming (greedy) y puede diferir del resultado final consolidado; es una vista previa real, no simulada.

## 6. Formatos, sample rate y preparación del audio

| Fuente | Procedimiento en la app | Resultado |
| --- | --- | --- |
| Micrófono | `getUserMedia` con `echoCancellation:false, noiseSuppression:false` y `autoGainControl` según Settings (activo por defecto); `AudioContext` a la tasa nativa; AudioWorklet con promedio de 3 muestras (ratio ≥ 2) + interpolación lineal; chunks de 40 ms | PCM mono float32 16 kHz |
| Mejora de voz | `enhanceVoiceAudio` (Settings → «Normalizar volumen de la grabación», activo por defecto): pasa-altos de 80 Hz + normalización del habla a −18 dBFS (máx. +24 dB, pico ≤ 0,94) | PCM mejorado que se envía a TinyASR y se usa para el WAV |
| Archivo | `decodeAudioData` + `OfflineAudioContext(1, ceil(duration*16000), 16000)` + la misma mejora de voz si está activa | PCM mono float32 16 kHz |
| Worker | Limpieza de valores no finitos y clamp a `[-1,1]`; envío en bloques de 80 000 muestras | Entrada exacta de `tinyasr_file_*` |

El detalle del remuestreo sigue el enfoque del demo oficial de TinyASR (`web/index.html`). La grabación usa la tasa nativa del dispositivo en lugar de forzar 16 kHz en `AudioContext`, porque algunos equipos entregan silencio si se fuerza el contexto a 16 kHz.

La mejora de voz es una etapa propia de la app, no forma parte de TinyASR. Se añadió porque el demo oficial y esta integración usaban `autoGainControl:false`, lo que deja el PCM crudo y produce grabaciones muy bajas con micrófonos lejanos o de poca ganancia. TinyASR no exige un nivel específico, pero un PCM crudo a −40 dBFS se transcribe y se reproduce bajo; tras la normalización el habla queda alrededor de −18 dBFS y el pico limitado a 0,94. El pasa-altos elimina DC y retumbe (< 80 Hz) sin tocar la banda útil de voz; no se aplica un ecualizador de presencia ni supresión de ruido para no alterar el timbre que ve el modelo. Ambos ajustes se pueden desactivar en Settings para evaluar audio crudo.

## 7. Idiomas, streaming, timestamps y memoria

| Pregunta | Respuesta verificada |
| --- | --- |
| ¿Qué idiomas soporta el modelo incluido? | `en`, `es`, `it`, `pt` según `tinyasr_lang`. La app permite `es` (por defecto), `it`, `pt`. |
| ¿Puede reconocer varios idiomas a la vez? | No. API v10 acepta exactamente uno por reconocimiento. No hay `tinylid` en esta app. |
| ¿Permite streaming? | Sí, mediante `tinyasr_session_*` (texto parcial, commit, replace, end-of-turn). **La app lo usa en Voice Recorder → modo «En vivo»**: pushes de 40 ms, eventos en tiempo real y, al detener, una pasada full-context de archivo para consolidar el resultado y las métricas. |
| ¿Permite timestamps? | Sí. La API de archivo devuelve `start`/`end` en segundos por palabra/unidad; se muestran en «Timestamps de TinyASR». |
| ¿Procesa audio largo? | La API de archivo usa una ventana deslizante acotada (~2–3 MiB de audio según upstream); la app empuja en bloques de 5 s y drena piezas listas. |
| ¿Cuánta memoria usa? | El modelo bruto pesa 36,9 MB; el README upstream indica ~120 MiB de RAM en uso. El Dashboard muestra `modelBytes` (tamaño del modelo en WASM) y no pretende ser una medición de RSS. |
| ¿Usa hilos? | El binario incluido es single-thread; la app fija `threads: 1` y ejecuta TinyASR en un Web Worker para no bloquear la UI. |

## 8. Errores y liberación de recursos

- **Memoria WASM**: cada `tinyasr_alloc` tiene su `tinyasr_dealloc` en `finally` (buffers de modelo/VAD/tinypar, buffers de error, idioma, audio y bloques de parámetros).
- **Objetos**: si `tinyasr_load` falla, se libera cualquier modelo parcial; si `tinyasr_file_new` falla, se liberan los buffers temporales y se lanza el mensaje de `err`; si `transcribe` lanza durante el drenaje, `tinyasr_file_free` se ejecuta en `finally`.
- **Recarga**: `TinyAsrWasmEngine.loadModel` cancela la sesión en vivo activa (si la hay) y libera el modelo anterior con `tinyasr_free` antes de cargar el nuevo.
- **Sesiones en vivo**: `finishLiveSession()` pone el puntero a 0 y llama a `tinyasr_session_free` en `finally` aunque el parseo de eventos falle; un fallo de `pushLiveAudio` hace que el Worker llame a `cancelLiveSession()` antes de propagar el error; el desmontaje de la página llama a `cancelLiveSession()`.
- **Cierre total**: `TinyAsrClient.dispose()` rechaza peticiones pendientes, limpia el estado live y llama a `worker.terminate()`, lo que descarta la instancia WASM, la sesión y su memoria. El provider lo hace al desmontar. `TinyAsrWasmEngine.disposeModel()` existe para liberar el modelo explícitamente si se reutiliza la instancia.
- **Errores de red/descompresión**: se envuelven con mensajes que indican el activo afectado; `tinypar` es opcional y su fallo no aborta la carga.
- **Errores de inferencia**: se reportan con `stage:'inference'` sin alterar el estado del motor/modelo; la UI mantiene el audio para permitir reintentos.
- **Progreso**: se calcula con `Content-Length`; si el servidor entrega el `.gz` ya descomprimido, el porcentaje se limita al 99 % hasta que termina la descarga y luego pasa a «Cargando en memoria».

## 9. Requisitos del navegador

- WebAssembly con SIMD128 (la app valida relaxed SIMD y cae al estándar).
- `WebAssembly.compile`/`instantiate`, `WebAssembly.Memory`.
- `DecompressionStream('gzip')` y `Response`/`Blob` en el Worker.
- Web Worker con módulos (`new Worker(new URL(...), {type:'module'})`).
- AudioWorklet, `AudioContext`, `OfflineAudioContext`, `getUserMedia` (contexto seguro).
- `indexedDB`, `crypto.randomUUID` (con fallback), `navigator.clipboard` (solo para copiar).

## 10. Single-thread vs multi-thread

El repositorio oficial incluye `tinyasr-mt.wasm` y `tinyasr-mt-relaxed.wasm` que importan memoria compartida y `env.parallel_for`; el demo oficial los usa con `SharedArrayBuffer`, COOP/COEP y workers auxiliares.

Esta app usa deliberadamente el build **single-thread**:

- Funciona en cualquier servidor estático sin cabeceras COOP/COEP ni Service Worker.
- El Worker mantiene la UI fluida.
- Evita la complejidad de memoria compartida y sincronización de helper threads.

Consecuencia: no se aprovechan varios núcleos dentro de una transcripción. El rendimiento medido es suficiente para el propósito del laboratorio (ver siguiente sección). Añadir multi-hilo sería una extensión localizada en `tinyasrWasm.ts`, `tinyasr.worker.ts` y la configuración del servidor.

## 11. Verificación realizada

### PoC en Node con el WASM y el modelo oficiales

Antes de construir la app se ejecutó la ABI v10 directamente en Node 26 con `web/tinyasr.wasm` y `models/en-es-it-pt.tzf.gz` sobre un WAV TTS de 8,50 s:

- `tinyasr_version() = 10`
- `tinyasr_load`: ~152 ms
- Inferencia: ~727 ms
- RTF: ~0,086 (~11,7× tiempo real)
- Salida con timestamps y texto en español.

### Ejecución real en navegador (Microsoft Edge 159 headless, single-thread)

Mediciones de ejemplo observadas durante las pruebas locales (varían con la máquina y la caché):

| Ejecución | Audio | Init WASM | Fetch+gunzip | `tinyasr_load` | Inferencia | RTF |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Benchmark `es-benchmark.wav` | 4,27 s | 55 ms | 340 ms | 259 ms | 284 ms | 0,066 |
| Grabación E2E (`es-recorder.wav`) | 4,87 s | 34 ms | 287 ms | 308 ms | 266 ms | 0,055 |

La prueba Playwright de benchmark obtuvo el texto exacto «Hola, esta es una prueba de reconocimiento de voz local.» y WER 0,0 %. La prueba de grabador obtuvo una transcripción real no vacía a partir del micrófono sintético. La prueba E2E del modo en vivo observó texto parcial real antes de detener la grabación (p. ej. «Hola.» → «Hola, bienvenidos al laboratorio…») y, al detener, la pasada full-context consolidó «Hola, bienvenidos al laboratorio de Voz Local.». La prueba de importación transcribió `es-benchmark.wav` desde Voice Recorder con el mismo resultado exacto y métricas reales.

Estas cifras son ilustrativas; la app muestra las métricas reales de cada ejecución y no las fija en el código.

## 12. Limitaciones de la integración

- `tinylid` (detección automática de idioma) no está incluido; el idioma se elige en Settings.
- El streaming usa el pase greedy en vivo y una pasada full-context al detener; no existe un modo «solo streaming» que evite la segunda pasada.
- Solo se incluye el modelo `en-es-it-pt`; no hay descarga dinámica de otros modelos.
- No hay un botón para descargar/liberar el modelo dejando el Worker vivo; el modelo permanece cargado hasta recargar/desmontar o reinicializar el motor.
- La UI no muestra niveles de audio reales en vivo (las barras son decorativas); solo informa la ganancia aplicada al terminar la normalización.
- La detección de voz para normalizar es un heurístico de rango dinámico entre tramas (p90−p10 ≥ 5 dB): no amplifica silencio ni ruido estacionario, pero una vocal sostenida sin variación también quedaría sin normalizar.
- El tamaño mostrado como «Modelo en WASM» es el tamaño del `.tzf` cargado, no el RSS total del Worker.

## 13. Licencia y atribución

TinyASR y sus modelos se distribuyen bajo Apache License 2.0 según el repositorio oficial. El proyecto incluye el texto de la licencia en `public/tinyasr/LICENSE-tinyasr.txt` y el detalle de archivos en `public/tinyasr/UPSTREAM.md`. Silero VAD es MIT según el README de TinyASR. Esta aplicación no reclama propiedad sobre esos activos.
