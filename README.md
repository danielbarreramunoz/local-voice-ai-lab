# LOCAL VOICE AI LAB

Aplicación web experimental para **probar TinyASR de verdad** en el navegador: captura audio del micrófono **o importa un archivo**, lo transcribe localmente con WebAssembly en un Web Worker, guarda el historial en IndexedDB y evalúa la precisión con WER configurable y métricas de tiempo separadas (inicialización, carga de modelo, inferencia y RTF).

- **Sin backend, sin cuentas y sin APIs de reconocimiento.** El audio y el texto no salen del navegador.
- **Importación y streaming real**: Voice Recorder acepta archivos de audio y ofrece un modo **En vivo** con la Session API de TinyASR (texto parcial mientras hablas + pasada full-context al detener).
- **TinyASR real**: binarios WASM oficiales (API v10) y modelo oficial `en-es-it-pt.tzf` + Silero VAD + tinypar, servidos como activos estáticos.
- **Enfoque en español y español chileno**: plantillas de benchmark para español neutro, chileno, modismos, programación, inglés técnico, habla rápida/lenta, frases largas y ruido ambiental.
- **Mejora de volumen de voz**: AGC del navegador (opcional, activo por defecto) + filtro pasa-altos de 80 Hz y normalización del habla a −18 dBFS antes de TinyASR y de la reproducción; configurable en Settings.
- **Interfaz técnica oscura**: Dashboard, Voice Recorder, Transcriptions, Benchmark Laboratory y Settings.

> Documentación relacionada: [Arquitectura](docs/architecture.md) · [Integración TinyASR](docs/tinyasr-integration.md) · [Metodología de benchmark](docs/benchmark.md).

---

## 1. Estado real de la implementación

| Funcionalidad | Estado | Cómo se comprueba |
| --- | --- | --- |
| Motor TinyASR WASM oficial en Web Worker | Real | `tinyasr_version() === 10`, estado del Dashboard y Sidebar |
| Modelo `en-es-it-pt` (español, italiano, portugués, inglés) + Silero VAD + tinypar | Real, incluido en `public/` | Transcripción de audio real; tiempo de `tinyasr_load` visible |
| Captura de micrófono con permisos, selección de dispositivo, pausa, reanudación y detención | Real (Web Audio API + AudioWorklet) | Sección Voice Recorder; E2E con micrófono sintético de Chromium |
| Remuestreo a 16 kHz mono float32 | Real (AudioWorklet) | El modelo transcribe el audio capturado |
| Mejora de volumen (AGC + pasa-altos 80 Hz + normalización −18 dBFS) | Real, activa por defecto y desactivable | Badge «Volumen mejorado +X dB» en Voice Recorder; Settings → Audio de entrada |
| Transcripción automática al detener la grabación | Real | Flujo E2E de Voice Recorder |
| Importar un archivo de audio en Voice Recorder | Real: WAV, MP3, OGG, M4A, FLAC, WebM; decodificación + mejora de volumen + transcripción automática | Botón **Importar audio**; E2E de importación |
| Transcripción en tiempo real (streaming) | Real: TinyASR Session API (`session_new/push/finish`), eventos `partial`/`commit`/`replace`/`eou`, con pasada full-context al detener | Voice Recorder → modo **En vivo**; E2E en vivo |
| Reproducción del audio, eliminación de la grabación | Real (blob URL en memoria, nunca en IndexedDB) | Botón «Eliminar grabación» |
| Texto original + texto editable, copiar, descargar TXT, repetir transcripción | Real | Voice Recorder |
| WER con S/D/I, alineamiento y normalización configurable | Real | 20 pruebas unitarias + Benchmark E2E |
| RTF y métricas separadas | Real | 10 pruebas unitarias + panel de métricas |
| Historial en IndexedDB con edición, borrado individual y vaciado total | Real | E2E de grabador y benchmark |
| Benchmark con 9 categorías, audio grabado o cargado, tabla y comparación visual | Real | Benchmark E2E con WER 0,0 % |
| Detección automática de idioma (`tinylid`) | **No incluida** | El idioma se elige en Settings (`es`, `it`, `pt`) |
| WASM multi-hilo (`tinyasr-mt*.wasm`) | **No incluido** | Se usa el build single-thread oficial dentro de un Worker |

No hay resultados simulados ni transcripciones de mentira en la aplicación. Los únicos mocks están en pruebas automatizadas: dispositivos de micrófono sintéticos de Chromium y fixtures WAV generados con la voz TTS local de Windows (ver [`tests/fixtures/README.md`](tests/fixtures/README.md)).

---

## 2. Tecnologías y versiones

| Herramienta | Versión fijada |
| --- | --- |
| Node.js | 26.15.0 probado (requisito `>=22.12.0`) |
| pnpm | 12.21.0 |
| React / React DOM | 19.3.1 |
| Vite | 8.4.6 |
| TypeScript (estricto) | 7.1.2 |
| Tailwind CSS + `@tailwindcss/vite` | 4.3.5 |
| Vitest | 5.1.2 |
| Playwright | 1.66.1 (canal `msedge` instalado en el sistema) |
| TinyASR | API v10, commit `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` |

No se añadieron router, gestor de estado, librería de iconos, librería de UI ni dependencias de audio: la navegación usa hash routing, el estado usa React Context + reducers, los iconos son SVG propios y el audio usa Web Audio API.

---

## 3. Requisitos

- Node.js `>= 22.12` y pnpm `>= 12`.
- Navegador de escritorio moderno con:
  - WebAssembly SIMD (se intenta `relaxed SIMD` y se cae al build SIMD128 estándar).
  - `DecompressionStream` (para descomprimir los `.gz`).
  - Web Workers con módulos, AudioWorklet, Web Audio API, IndexedDB, `getUserMedia`.
  - Chromium/Edge, Firefox o Safari recientes. Probado con Microsoft Edge 159.
- Para el micrófono real: `localhost`/`127.0.0.1` o HTTPS (contexto seguro) y permiso concedido.
- Para Playwright: Microsoft Edge instalado (se usa `channel: 'msedge'`; no se descargan navegadores). En Linux/CI se puede cambiar el canal en `playwright.config.ts`.
- **No se requiere Rust, Cargo ni wasm-pack** para usar el proyecto: se consumen los binarios WASM oficiales precompilados.

---

## 4. Instalación y ejecución

```bash
cd C:\Dev\personal\local-voice-ai-lab
pnpm install
pnpm dev
```

Abre `http://127.0.0.1:5173/`. La primera vez que transcribas, el Worker descargará desde el mismo origen (~32,2 MB gzip) y descomprimirá el modelo; verás el progreso en la interfaz. Las siguientes transcripciones reutilizan el modelo cargado en memoria del Worker.

Producción:

```bash
pnpm build
pnpm preview
# http://127.0.0.1:4173/
```

`pnpm preview` sirve `dist/` desde `127.0.0.1:4173`. Cualquier servidor estático que sirva `dist/` con los archivos de `dist/tinyasr/`, `dist/models/` y `dist/audio-worklets/` funciona igual; no se necesitan cabeceras COOP/COEP para el build single-thread.

### Scripts

| Script | Descripción |
| --- | --- |
| `pnpm dev` | Servidor de desarrollo Vite en `127.0.0.1:5173` |
| `pnpm build` | `tsc --noEmit` + build de producción en `dist/` |
| `pnpm preview` | Sirve `dist/` en `127.0.0.1:4173` |
| `pnpm typecheck` | TypeScript estricto sin emitir |
| `pnpm test` | Vitest (83 pruebas unitarias) |
| `pnpm test:watch` | Vitest en modo watch |
| `pnpm test:e2e` | `pnpm build` + Playwright contra `pnpm preview` |
| `pnpm test:all` | Vitest + build + Playwright |

---

## 5. Uso de la aplicación

### Dashboard

Muestra el estado real del motor WASM y del modelo, el total de transcripciones, el tiempo promedio de inferencia, el último WER, el RTF promedio, la última transcripción y la actividad reciente. Permite cargar el modelo manualmente y reintentar si algo falla.

### Voice Recorder

Voice Recorder tiene dos modos: **Al detener** (grabar o importar → transcribir al finalizar) y **En vivo** (streaming real con TinyASR).

**Modo «Al detener» — micrófono:**

1. Pulsa **Solicitar permiso** (o directamente **Grabar**) y elige el micrófono.
2. **Grabar** inicia la captura; **Pausar**/ **Reanudar** controlan la captura sin contar el tiempo en pausa; **Detener** finaliza.
   - Por defecto se pide `autoGainControl` al navegador para subir señales lejanas en tiempo real.
   - Al detener, el PCM pasa por un **pasa-altos de 80 Hz** y una **normalización de volumen** que lleva la voz a −18 dBFS (máx. +24 dB, pico ≤ −0,5 dBFS). El mismo audio mejorado se envía a TinyASR y se usa para reproducir/descargar; verás «Volumen mejorado +X dB» junto a la grabación.
   - Ambos ajustes se pueden desactivar en **Settings → Audio de entrada y volumen** para trabajar con audio crudo.
3. El PCM mono a 16 kHz mejorado se envía automáticamente al Worker y TinyASR lo transcribe con la API de archivo full-context.
4. Verás el audio reproducible, el **resultado original** (inmutable), el **texto editable**, las métricas separadas y los timestamps de TinyASR.

**Modo «Al detener» — archivo importado:**

- Pulsa **Importar audio** y elige un WAV, MP3, OGG, M4A, FLAC o WebM. El archivo se decodifica en el navegador, se convierte a mono 16 kHz, se mejora el volumen igual que en una grabación y se transcribe automáticamente.
- Se muestra como «Archivo importado: nombre», se guarda en el historial con `source: 'upload'` y `fileName` y admite las mismas acciones de edición, copia, descarga y repetición.
- Un archivo inválido muestra un error y permite intentar con otro sin recargar.

**Modo «En vivo» — streaming real:**

1. Cambia a la pestaña **En vivo** y pulsa **Iniciar en vivo**.
2. La app inicializa el motor, carga el modelo si hace falta y abre una sesión TinyASR (`tinyasr_session_new`) antes de abrir el micrófono.
3. Cada chunk PCM de 16 kHz (40 ms) del AudioWorklet se empuja a la sesión en el Worker (`tinyasr_session_push`). TinyASR devuelve eventos `partial`, `commit`, `replace` y `eou`: el texto consolidado se muestra en claro y el parcial en gris, actualizándose mientras hablas.
4. **Pausar**/ **Reanudar** detienen y reanudan el envío de chunks; **Detener** finaliza la sesión (`tinyasr_session_finish` + `tinyasr_session_free`) y luego ejecuta automáticamente una **pasada full-context** sobre el audio completo para consolidar el resultado definitivo, los timestamps y las métricas RTF.
5. Si la sesión en vivo falla, se libera la sesión y se muestra el error; si ya hay audio grabado se ofrece **Consolidar con full-context**.

**Acciones comunes:**

- **Copiar**, **Descargar TXT**, **Guardar edición**, **Restaurar original**, **Repetir** y **Eliminar grabación/audio**. Repetir ejecuta de nuevo el modelo sobre el mismo audio y crea un nuevo registro; el original nunca se sobrescribe.
- Cada resultado se guarda automáticamente en IndexedDB (sin audio). Eliminar la grabación libera el blob de memoria, pero no borra el registro del historial.

### Transcriptions

Historial completo (grabaciones y benchmarks) desde IndexedDB. Permite seleccionar un registro, ver el original, editar y guardar el texto editado, copiar, descargar TXT, revisar referencias/WER en pruebas de benchmark, ver métricas y timestamps, eliminar un registro o vaciar el historial con confirmación explícita.

### Benchmark Laboratory

- Crea una prueba con **nombre**, **categoría** y **texto esperado**; puedes cargar una frase de ejemplo por categoría.
- Añade audio grabándolo con el micrófono o cargando un archivo (WAV, MP3, OGG, M4A…), que se decodifica y convierte a mono 16 kHz en el navegador.
- **Ejecutar benchmark** transcribe con TinyASR real, calcula el WER con la normalización activa y guarda la prueba.
- La comparación muestra WER, S, D, I, N, textos normalizados, alineamiento palabra por palabra y métricas.
- La tabla lista todas las pruebas (nombre, categoría, WER, S/D/I, duración, inferencia, RTF, fecha, acciones).
- Las 4 opciones de normalización se pueden activar/desactivar en la propia página o en Settings.

### Settings

Idioma del modelo (`es`, `it`, `pt`), beam width (`1`, `2`, `4`, `6`), **Audio de entrada y volumen** (AGC del navegador y normalización con pasa-altos), normalización WER con vista previa, privacidad/almacenamiento, vaciado del historial y diagnóstico del motor/modelo. Todo se guarda en `localStorage` (salvo el historial, que vive en IndexedDB).

---

## 6. TinyASR: resumen de la integración real

- **Activos oficiales** en `public/tinyasr/` y `public/models/` (ver [UPSTREAM.md](public/tinyasr/UPSTREAM.md)). Licencia Apache-2.0; se incluye `LICENSE-tinyasr.txt`.
- **Carga**: `tinyasr_load(tzf, silero_vad.onnx)` → `tinyasr_set_para(tinypar)` opcional → `tinyasr_file_new(models, "es", beam, err, len)` → `tinyasr_file_push` en bloques de 80 000 muestras (5 s) + `tinyasr_file_next` → `tinyasr_file_finish` + drenaje → `tinyasr_file_free`.
- **Formato**: PCM mono `Float32Array` a 16 kHz en `[-1, 1]`, previamente mejorado con AGC/normalización si está activado en Settings (también en audios cargados al benchmark).
- **Salida**: JSON con `{ "text", "start", "end" }` por palabra/unidad; la app las une respetando `join` y muestra los timestamps.
- **Idiomas**: el binario `en-es-it-pt` declara `en, es, it, pt`; la app usa el seleccionado en Settings (por defecto `es`). Un solo idioma por reconocimiento (API v10).
- **Timestamps**: sí, en la API de archivo (`start`/`end` en segundos).
- **Streaming**: TinyASR ofrece sesiones en vivo (`tinyasr_session_new/push/finish/free`); el modo «En vivo» de Voice Recorder las usa con chunks de 40 ms y eventos `commit`/`replace`/`partial`/`eou`. Al detener, la app finaliza la sesión y hace una pasada full-context de archivo para el resultado definitivo y las métricas RTF.
- **Memoria**: el modelo bruto pesa ~36,9 MB (32,2 MB gzip); TinyASR documenta ~120 MiB de RAM en uso. La app muestra el tamaño del modelo en WASM y los tiempos de carga, no una medición de RSS del navegador.
- **Errores y liberación**: los buffers WASM se liberan en `finally`; el objeto de archivo se libera siempre con `tinyasr_file_free`; el Worker termina y libera toda su memoria al desmontar la app; los errores de carga y de archivo llegan por el buffer `err` y se propagan como mensajes tipados.

Detalles completos, ABI y protocolo del Worker en [docs/tinyasr-integration.md](docs/tinyasr-integration.md).

---

## 7. Estructura del proyecto

```text
local-voice-ai-lab/
├─ public/
│  ├─ audio-worklets/recorder-worklet.js   # AudioWorklet: captura + remuestreo 16 kHz
│  ├─ tinyasr/                             # WASM oficial (relaxed + estándar), licencia y UPSTREAM.md
│  ├─ models/                              # en-es-it-pt.tzf.gz, silero_vad.onnx.gz, tinypar.tpar.gz
│  └─ favicon.svg
├─ src/
│  ├─ app/             # App, providers y navegación hash
│  ├─ components/
│  │  ├─ layout/       # AppShell, Sidebar
│  │  ├─ common/       # Button, Card, Badge, Toggle, Alert, MetricCard, Icon…
│  │  ├─ audio/        # WaveBars
│  │  ├─ transcription/# MetricsPanel, LiveTranscriptPanel
│  │  └─ benchmark/    # WerDiffView
│  ├─ features/
│  │  ├─ recorder/     # RecorderPage + reducer de estados
│  │  ├─ transcription/# TinyAsrProvider, HistoryProvider, TranscriptionsPage, liveTranscript, recordBuilders
│  │  ├─ benchmark/    # BenchmarkPage, catálogo de categorías/plantillas
│  │  ├─ settings/     # SettingsProvider, storage, SettingsPage
│  │  └─ dashboard/    # DashboardPage
│  ├─ infrastructure/
│  │  ├─ tinyasr/      # assets, protocolo, WASM/ABI, cliente del Worker
│  │  ├─ audio/        # RecorderService, WAV, decodificación de archivos
│  │  └─ storage/      # repositorio IndexedDB
│  ├─ hooks/           # useRecorder, useHashRoute
│  ├─ lib/             # WER, métricas, formato, palabras, liveEvents, utilidades
│  ├─ types/           # tipos de dominio (incl. live.ts para streaming)
│  ├─ workers/         # tinyasr.worker.ts
│  └─ styles/          # Tailwind v4 + tema oscuro
├─ tests/
│  ├─ unit/            # Vitest
│  ├─ e2e/             # Playwright (TinyASR real)
│  └─ fixtures/        # WAV TTS locales + README
├─ docs/               # architecture, tinyasr-integration, benchmark
├─ README.md
├─ playwright.config.ts
├─ vite.config.ts / vitest.config.ts / tsconfig.json
└─ package.json / pnpm-lock.yaml
```

Arquitectura detallada en [docs/architecture.md](docs/architecture.md).

---

## 8. Pruebas

```bash
pnpm test        # Vitest: 83 pruebas
pnpm test:e2e    # build + Playwright (5 pruebas, Edge headless, TinyASR real)
pnpm test:all    # todo lo anterior
```

Cobertura de Vitest:

- `wer.test.ts`: normalización (minúsculas, puntuación, espacios, acentos), S/D/I, WER con N=0, WER > 1, alineamiento, ejemplo chileno, `summarizeWer`.
- `metrics.test.ts`: RTF, RTF inválido, promedio, factor de tiempo real.
- `recorderState.test.ts`: flujo completo, pausa/reanudación, eventos fuera de orden, errores, reset.
- `engineState.test.ts`: inicialización, carga de modelo con progreso, errores, reintentos, error de inferencia.
- `words.test.ts`: unión de palabras con `join`, timestamps inválidos, cabecera WAV.
- `settings.test.ts`: saneamiento y valores por defecto de Settings, incluidos los ajustes de audio.
- `audioProcessing.test.ts`: pasa-altos (DC, retumbe de 30 Hz, voz de 1 kHz), normalización de voz baja/fuerte, ganancia máxima +24 dB, techo de pico ante impulsos, rechazo de silencio/ruido estacionario y no mutación del PCM original.
- `liveTranscript.test.ts`: saneamiento de eventos de streaming (`commit`/`replace`/`partial`/`eou`), reducción de parciales, commits acumulativos, `replace` de tinypar y unión de texto consolidado/parcial.

Cobertura de Playwright (contra el build de producción en `http://127.0.0.1:4173`):

- **Navegación** por las cinco secciones y estado real del motor; menú responsive en viewport móvil.
- **Voice Recorder E2E**: permiso, selección de micrófono sintético, grabar/pausar/reanudar/detener, transcripción real con TinyASR, métricas, edición, descarga TXT, restauración del original, eliminación de la grabación, persistencia del historial y borrado del registro.
- **Importación E2E**: archivo inválido → error recuperable; WAV válido → decodificación, mejora de volumen, transcripción real automática, métricas, reproducción y registro en el historial con nombre de archivo.
- **Modo en vivo E2E**: sesión TinyASR real con micrófono sintético; el texto parcial aparece **antes** de detener la grabación, y al detener se consolida con la pasada full-context, se guarda y aparece en el historial.
- **Benchmark E2E**: validación, carga de WAV, ejecución real, WER 0,0 %, S/D/I, RTF, persistencia en IndexedDB tras recargar, Dashboard y vaciado del historial con confirmación.
- **Settings E2E**: normalización con vista previa, persistencia de idioma/beam/normalización y restablecimiento.

Resultados de la última ejecución local (Windows, Edge 159 headless, single-thread):

- `pnpm test`: **83 passed** (8 archivos).
- `pnpm test:e2e`: **7 passed**, con TinyASR real; sin mocks del motor. El flujo del grabador verifica que la normalización de volumen se haya aplicado; la importación y el modo en vivo tienen pruebas propias contra TinyASR real; Settings verifica que los ajustes de audio persistan y se restablezcan.
- `pnpm build`: correcto (`tsc --noEmit` + Vite 8).

Notas de los tests:

- El micrófono del E2E es el dispositivo sintético de Chromium/Edge alimentado con `tests/fixtures/es-recorder.wav`; no se usa micrófono físico.
- El fixture `es-benchmark.wav` contiene «Hola, esta es una prueba de reconocimiento de voz local.» y TinyASR lo transcribe exactamente (WER 0,0 %).
- Los fixtures se generaron con la voz local **Microsoft Sabina Desktop (es-MX)** de Windows. No representan español chileno real; las plantillas chilenas están para que las grabes con tu propia voz.

---

## 9. Privacidad y almacenamiento

- **Audio**: solo en memoria (PCM + blob URL). No se sube ni se guarda en IndexedDB; se libera al eliminar la grabación, iniciar otra o cerrar la pestaña.
- **IndexedDB** (`local-voice-ai-lab`, store `records`): `TranscriptionRecord` con original, editado, palabras con timestamps, métricas, fecha, y para benchmarks nombre, categoría, referencia y resumen WER.
- **localStorage** (`local-voice-ai-lab.settings.v1`): idioma, beam, micrófono y normalización WER.
- **Red**: solo se piden activos del mismo origen (`/tinyasr/*.wasm`, `/models/*.gz`). No hay llamadas a APIs de reconocimiento, telemetría ni fuentes externas.

---

## 10. Límites conocidos y decisiones

- **Single-thread WASM**: el demo oficial logra más velocidad con `tinyasr-mt*.wasm` y cabeceras COOP/COEP + `SharedArrayBuffer`. Aquí se usa el build single-thread en un Worker para funcionar en cualquier hosting estático sin aislamiento cross-origin. En las pruebas locales la inferencia fue ~15× más rápida que tiempo real; el rendimiento depende del equipo.
- **Streaming y precisión**: el modo en vivo muestra el pase streaming (greedy) en tiempo real y luego consolida con la pasada full-context de archivo, que suele dar mejor precisión y devuelve timestamps. Si se interrumpe la sesión en vivo antes de tiempo, el texto parcial puede diferir del resultado final consolidado.
- **Importación**: los archivos se decodifican con el soporte de códecs del navegador; un formato que el navegador no pueda decodificar (o un archivo corrupto) muestra un error y no se envía a TinyASR.
- **Modelo no especializado en Chile**: `en-es-it-pt` es un modelo multilingüe general de TinyASR. Las categorías chilenas sirven para medir su comportamiento real con acento y modismos, no porque el modelo haya sido entrenado con ellos.
- **Español de los fixtures**: los WAV de prueba usan voz TTS es-MX; las pruebas E2E validan el flujo técnico, no la calidad sobre acento chileno humano.
- **Un idioma por ejecución**: la API v10 no acepta listas; `tinylid` no se incluye. Cambia el idioma en Settings.
- **`tinypar` opcional**: si el archivo falla o no está, la app sigue funcionando sin párrafos; el estado se muestra en el diagnóstico.
- **Mejora de volumen**: la normalización es un AGC de nivel, no un ecualizador ni un supresor de ruido; no borra ruido de fondo ni realza agudos. Solo amplifica si detecta voz con suficiente rango dinámico entre tramas (para no subir silencio o ruido estacionario); si el micrófono ya tiene buen nivel, puede desactivarse. La ganancia se limita a +24 dB y el pico a 0,94 para evitar saturación.
- **Progreso de descarga**: se calcula con `Content-Length`; si un servidor entregara el `.gz` ya descomprimido por `Content-Encoding`, el porcentaje puede saturar en 99 % hasta terminar. El modelo se carga igualmente (la app detecta gzip por magic bytes).
- **Sin Service Worker**: no hay caché offline propia; la caché HTTP del navegador puede reutilizar los activos.

---

## 11. Criterios de aceptación

| # | Criterio | Estado |
| --- | --- | --- |
| 1 | Iniciar la aplicación (`pnpm dev` / `pnpm preview`) | Cumplido |
| 2 | Cargar TinyASR realmente (WASM oficial v10) | Cumplido |
| 3 | Ejecutar el modelo localmente | Cumplido (Web Worker + WASM) |
| 4 | Capturar audio del micrófono | Cumplido (getUserMedia + AudioWorklet) |
| 5 | Obtener transcripciones reales | Cumplido (E2E con TinyASR real) |
| 6 | Calcular WER correctamente | Cumplido (20 tests unitarios + E2E) |
| 7 | Calcular RTF correctamente | Cumplido (tests + panel) |
| 8 | Guardar el historial | Cumplido (IndexedDB + E2E de persistencia) |
| 9 | Ejecutar pruebas automatizadas | Cumplido (Vitest 83 + Playwright 7) |
| 10 | Generar build de producción | Cumplido (`pnpm build`) |

---

## 12. Licencia y atribución

- Código de la aplicación: proyecto experimental local.
- [TinyASR](https://github.com/dkaraush/tinyasr) y sus modelos: **Apache License 2.0**. Se incluye el texto en [`public/tinyasr/LICENSE-tinyasr.txt`](public/tinyasr/LICENSE-tinyasr.txt); consulta también [`public/tinyasr/UPSTREAM.md`](public/tinyasr/UPSTREAM.md).
- Modelo en Hugging Face: [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR).
- Silero VAD: MIT (según el README de TinyASR).
- No se modificó ni recompiló TinyASR; se usan binarios y archivos de modelo oficiales sin cambios.
