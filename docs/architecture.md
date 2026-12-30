# Arquitectura

## 1. Objetivo y principios

LOCAL VOICE AI LAB es una SPA 100 % cliente. Su propósito es ejecutar TinyASR real en el navegador y medir su comportamiento sin backend ni servicios externos.

Principios rectores:

1. **El motor es real y está aislado**: TinyASR corre en un Web Worker dedicado, fuera del hilo de UI. La interfaz solo habla con él mediante un protocolo tipado.
2. **Separación de capas**: presentación (`components`, páginas de features), lógica de dominio (`lib`, reducers, `recordBuilders`), infraestructura (`infrastructure/tinyasr`, `infrastructure/audio`, `infrastructure/storage`) y workers (`workers`).
3. **Sin estado global de terceros**: React Context + `useReducer` + hooks. Tres providers con dependencias explícitas.
4. **El audio es efímero**: PCM y blobs viven en memoria; IndexedDB solo guarda texto, referencias, WER, métricas y fechas.
5. **Métricas honestas**: cada tiempo se mide en la etapa que corresponde y se muestra por separado.

## 2. Vista de capas

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Presentación                                                                  │
│  app/App.tsx · AppShell · Sidebar                                             │
│  features/dashboard · recorder · transcription · benchmark · settings         │
│  components/common · layout · audio · transcription · benchmark               │
└───────────────▲──────────────────────────────────────────────────────────────┘
                │ hooks / context
┌───────────────┴──────────────────────────────────────────────────────────────┐
│ Estado y lógica de aplicación                                                 │
│  SettingsProvider (localStorage)                                              │
│  TinyAsrProvider (useReducer engineState) ──► TinyAsrClient                   │
│  HistoryProvider (IndexedDB)                                                  │
│  hooks/useRecorder (useReducer recorderState) + RecorderService               │
│  lib/wer · lib/metrics · lib/format · lib/words · recordBuilders              │
└───────────────▲──────────────────────────────────────────────────────────────┘
                │
┌───────────────┴──────────────────────────────────────────────────────────────┐
│ Infraestructura                                                               │
│  tinyasr: assets · protocol · wasm ABI (TinyAsrWasmEngine) · client           │
│  audio:   RecorderService (getUserMedia + AudioContext + AudioWorklet)        │
│           voiceEnhancement.ts (AGC de nivel + pasa-altos 80 Hz + normalización)│
│           wav.ts (PCM16 WAV) · decodeAudio.ts (OfflineAudioContext 16 kHz)     │
│  storage: historyRepository (IndexedDB)                                       │
└───────────────▲──────────────────────────────────────────────────────────────┘
                │ postMessage (tipado)
┌───────────────┴──────────────────────────────────────────────────────────────┐
│ Worker                                                                        │
│  workers/tinyasr.worker.ts                                                    │
│   ├─ fetch + DecompressionStream (modelo, VAD, tinypar)                       │
│   ├─ TinyAsrWasmEngine.loadModel(...)                                         │
│   ├─ TinyAsrWasmEngine.transcribe(pcm, language, beam)         (archivo)      │
│   ├─ startLiveSession / pushLiveAudio / finishLiveSession  (streaming)        │
│   │    └─ eventos commit/replace/partial/eou → session-events                 │
│   └─ WebAssembly official binary (single-thread, SIMD128/relaxed)             │
└──────────────────────────────────────────────────────────────────────────────┘
```

## 3. Estructura de directorios y responsabilidades

| Ruta | Responsabilidad |
| --- | --- |
| `src/app/App.tsx` | Selecciona la página según la sección activa del hash. |
| `src/app/AppProviders.tsx` | Compone `SettingsProvider → TinyAsrProvider → HistoryProvider`. |
| `src/app/navigation.ts` | Catálogo de secciones, iconos y parser del hash. |
| `src/components/layout/AppShell.tsx` | Sidebar fijo en escritorio, drawer accesible en móvil. |
| `src/components/layout/Sidebar.tsx` | Navegación, marca, estado resumido de motor/modelo y aviso de privacidad. |
| `src/components/common/*` | Design system mínimo: `Button`, `LinkButton`, `Card`, `Badge`, `Toggle`, `Alert`, `ProgressBar`, `MetricCard`, `EmptyState`, `PageHeader`, `Icon`, estilos de formulario. |
| `src/components/audio/WaveBars.tsx` | Indicador visual decorativo de captura (no calcula niveles reales). |
| `src/components/transcription/MetricsPanel.tsx` | Tarjetas de métricas y `<details>` con timestamps. |
| `src/components/transcription/LiveTranscriptPanel.tsx` | Panel de streaming: estados, progreso de carga, texto consolidado/parcial, error y acción de consolidar. |
| `src/components/benchmark/WerDiffView.tsx` | Resumen WER, textos normalizados y alineamiento por tokens. |
| `src/features/recorder/recorderState.ts` | Reducer puro y helpers de la máquina de estados del grabador. |
| `src/features/recorder/RecorderPage.tsx` | UI de captura, pipeline, reproducción, transcripción, edición y métricas. |
| `src/features/transcription/engineState.ts` | Reducer puro del motor/modelo, acciones y etiquetas. |
| `src/features/transcription/TinyAsrProvider.tsx` | Orquesta `init`, `loadModel`, `transcribe` y la sesión en vivo (`startLiveSession`, `pushLiveAudio`, `finishLiveSession`, `cancelLiveSession`); deduplica promesas en curso. |
| `src/features/transcription/liveTranscript.ts` | Reducer puro de eventos de streaming (`applyLiveEvents`) y extracción de texto consolidado/parcial. |
| `src/features/transcription/HistoryProvider.tsx` | Lista, añade, actualiza, elimina y vacía registros; sincroniza estado React. |
| `src/features/transcription/recordBuilders.ts` | Convierte resultados de inferencia en `TranscriptionRecord` (normal y benchmark). |
| `src/features/transcription/TranscriptionsPage.tsx` | Historial, edición, copia, descarga, WER de benchmarks y borrado. |
| `src/features/benchmark/benchmarkCatalog.ts` | 9 categorías, plantillas de frases y metadatos de color. |
| `src/features/benchmark/BenchmarkPage.tsx` | Formulario, grabación/carga de audio, ejecución, detalle y tabla. |
| `src/features/settings/settingsStorage.ts` | Defaults y saneamiento de Settings. |
| `src/features/settings/SettingsProvider.tsx` | Estado de Settings con persistencia en `localStorage`. |
| `src/features/settings/SettingsPage.tsx` | Configuración, vista previa de normalización, privacidad y diagnóstico. |
| `src/features/dashboard/DashboardPage.tsx` | Agregados del historial y estado de motor/modelo. |
| `src/hooks/useRecorder.ts` | Conecta `recorderReducer` con `RecorderService`; importa archivos (`importAudio`), mejora el volumen al detener, expone `onChunk` para streaming, devuelve el PCM de `stop()` y gestiona URLs/dispositivos. |
| `src/hooks/useHashRoute.ts` | Sincroniza `location.hash` con la sección activa. |
| `src/infrastructure/tinyasr/tinyasrAssets.ts` | Rutas, modelo lógico y resolución de URLs relativas a `BASE_URL`. |
| `src/infrastructure/tinyasr/tinyasrProtocol.ts` | Unión discriminada de mensajes Worker ↔ cliente. |
| `src/infrastructure/tinyasr/tinyasrWasm.ts` | Carga del WASM, fetch con progreso, gunzip, ABI y `TinyAsrWasmEngine`. |
| `src/infrastructure/tinyasr/tinyasrClient.ts` | Envuelve el Worker, correlaciona peticiones, transfiere buffers y libera recursos. |
| `src/infrastructure/audio/recorderService.ts` | Permisos, enumeración de dispositivos, ciclo de vida de stream/AudioContext/nodos. |
| `src/infrastructure/audio/voiceEnhancement.ts` | Pasa-altos biquad de 80 Hz y normalización de nivel del habla a −18 dBFS (máx. +24 dB, pico ≤ 0,94) con detección de voz por rango dinámico entre tramas. |
| `src/infrastructure/audio/wav.ts` | Codificación PCM16 WAV, descarga de blobs y texto. |
| `src/infrastructure/audio/decodeAudio.ts` | Decodificación de archivos y remuestreo a mono 16 kHz. |
| `src/infrastructure/storage/historyRepository.ts` | CRUD transaccional sobre IndexedDB. |
| `src/workers/tinyasr.worker.ts` | Ejecuta trabajos serializados (`init`, `load-model`, `transcribe`, `session-start/push/finish/cancel`) y reporta progreso/resultados/eventos. |
| `src/lib/wer.ts` | Normalización, tokenización, Levenshtein con backtrace y resumen. |
| `src/lib/liveEvents.ts` | Saneamiento de los eventos JSON de la sesión en vivo de TinyASR. |
| `src/lib/metrics.ts` | RTF, promedio y factor de tiempo real. |
| `src/lib/words.ts` | Unión de palabras con `join` y saneamiento de timestamps. |
| `src/lib/format.ts` | Formateo localizado (duración, ms, RTF, WER, bytes, fechas). |
| `src/types/*` | Contratos de dominio compartidos. |

## 4. Flujos principales

### 4.1 Grabación de micrófono

```text
Usuario pulsa Grabar
  └─ useRecorder.start()
       ├─ dispatch REQUEST_START (phase=requesting)
       ├─ RecorderService.start(deviceId, {autoGainControl: settings.autoGainControl})
       │    ├─ getUserMedia({audio:{deviceId?, echoCancellation:false, noiseSuppression:false, autoGainControl}})
       │    ├─ new AudioContext()  (sampleRate nativo del dispositivo)
       │    ├─ audioWorklet.addModule('/audio-worklets/recorder-worklet.js')
       │    ├─ MediaStreamSource → AudioWorkletNode('local-voice-recorder') → GainNode(0) → destination
       │    └─ context.resume() si está suspendido
       └─ dispatch RECORDING_STARTED (phase=recording)

AudioWorklet.process() por cada bloque de 128 muestras
  ├─ filtro de 3 muestras si ratio = sampleRate/16000 >= 2
  ├─ interpolación lineal con fase fraccionaria persistente
  ├─ emite Float32Array de 640 muestras (40 ms) por port
  └─ RecorderService acumula chunks → onChunk → dispatch CHUNK (suma samples al temporizador)
```

Pausa y reanudación:

- `pause()` marca `recording.paused = true`, envía `{type:'pause'}` al worklet y suspende el `AudioContext`. El worklet descarta el buffer parcial y deja de emitir; `RecorderService` además ignora cualquier chunk mientras `paused` sea verdadero.
- `resume()` envía `{type:'resume'}` y reanuda el contexto. La fase se reinicia a 0 para no mezclar muestras antiguas.
- El temporizador visible es `samples / 16000`, por lo que el tiempo en pausa no cuenta.

Detención:

- `stop()` envía `{type:'flush'}` al worklet y espera `{type:'flushed'}` (máximo 350 ms); luego desconecta nodos, detiene tracks, cierra el `AudioContext` y concatena todos los chunks en un `Float32Array`.
- **Mejora de volumen**: antes de aceptar el audio, `useRecorder` llama a `enhanceVoiceAudio(rawPcm, {enabled: settings.normalizeVolume})`:
  1. Pasa-altos biquad de 80 Hz (Q = 1/√2) para eliminar DC y retumbe.
  2. Análisis en tramas de 20 ms: p10 ≈ piso, p90 ≈ voz; si el rango dinámico p90−p10 < 5 dB se asume ruido estacionario/silencio y no se amplifica.
  3. RMS de las tramas activas (umbral `min(p90, max(p10+10, p90−15))`) → ganancia para llevar la voz a −18 dBFS, limitada a [−18 dB, +24 dB].
  4. Techo de pico 0,94: si `peak × gain` lo supera, se reduce la ganancia justo hasta el techo; clamp final a `[-1,1]`.
  - El resultado es un buffer nuevo (el original no se muta) y un `gainDb` que se muestra como «Volumen mejorado +X dB» si se detectó voz. El AGC del navegador actúa antes, durante la captura; la normalización actúa después, al detener.
- `useRecorder.acceptRecording` crea un `Blob` WAV PCM16 16 kHz del audio ya mejorado con `URL.createObjectURL` y despacha `STOPPED` con el total real de muestras. Ese mismo PCM es el que recibe TinyASR y el que se reproduce.
- Si el track termina inesperadamente (`track.onended`), `useRecorder` llama a `stop()` automáticamente.
- `reset()`/desmontaje llaman a `RecorderService.dispose()` y revocan el blob URL.

Estados (`recorderReducer`):

```text
idle ──REQUEST_START──► requesting ──RECORDING_STARTED──► recording ⇄ paused
  ▲                         │                               │          │
  │                         └─FAIL──► error                 └─STOP_REQUESTED─► stopping
  │                                    │                                        │
  │                                    │                          ┌─────────────┘
  │                                    │                          ▼
  ├──RESET─────────────────────────────┤                        ready ◄── STOPPED (samples)
  │                                    │                          ▲
  └──IMPORT_START──► importing ──IMPORT_READY (samples)──────────┘
                         └─FAIL──► error
```

- `CHUNK` solo suma en `recording`.
- `FAIL` conserva `samples` si ocurrió en `stopping`; en cualquier otro caso los deja en 0.
- Los eventos fuera de orden son no-op. `importing` no admite `REQUEST_START`, `RECORDING_STARTED`, `CHUNK` ni `IMPORT_READY` fuera de fase.
- `canStartRecording` es true en `idle`, `ready` y `error`; `isRecorderBusy` cubre `requesting`, `importing`, `recording`, `paused` y `stopping`.

### 4.2 Transcripción automática al detener

```text
phase === 'ready' && audio && pendingAutoRef
  └─ RecorderPage.runTranscription(audio)
       ├─ status = 'transcribing'
       ├─ TinyAsrProvider.transcribe(audio)
       │    ├─ initEngine() si no está listo (deduplicado por initPromiseRef)
       │    ├─ loadModel() si no está cargado (deduplicado por modelPromiseRef)
       │    ├─ TinyAsrClient.transcribe(audio, language, beam)
       │    │    ├─ copia Float32Array (slice) para no desanclar el audio original
       │    │    ├─ postMessage con transferencia del buffer de la copia
       │    │    └─ espera mensaje 'result' correlacionado por requestId
       │    └─ completa wasmInitMs/modelFetchMs/modelLoadMs y calcula RTF
       ├─ createTranscriptionRecord(completed, sourceKind, fileName?) → id, timestamps, métricas
       ├─ setCurrent({originalText, editedText, savedEditedText, saved:false})
       ├─ addRecord(record) → IndexedDB → saved:true
       └─ status = 'done'
```

Este mismo `runTranscription` se dispara para una grabación de micrófono, para un archivo importado (Sección 4.3) y como pasada de consolidación al final del modo en vivo (Sección 4.4).

- `runIdRef` invalida resultados de transcripciones antiguas si el usuario inicia otra grabación o descarta la actual.
- El texto original (`originalText`) nunca se modifica. `editedText` se edita en memoria y solo se persiste con **Guardar edición** (o se guarda junto al registro si la primera persistencia falló y se reintenta).
- **Repetir** crea un registro nuevo; no sobrescribe el anterior.
- **Eliminar grabación** limpia audio/URL/estado local, pero no borra el registro histórico.

### 4.3 Importación de archivo (Voice Recorder)

```text
Botón «Importar audio» → input file oculto (WAV/MP3/OGG/M4A/FLAC/WebM)
  └─ handleImportFile: invalida runId, pendingAutoRef=true, limpia resultado
       └─ recorder.importAudio(file)
            ├─ dispatch IMPORT_START (phase=importing, samples=0)
            ├─ decodeAudioFileToMono16k(file)
            │    └─ AudioContext.decodeAudioData → OfflineAudioContext(1, ceil(dur*16000), 16000)
            ├─ valida duración (≥ 800 muestras)
            ├─ enhanceVoiceAudio(rawPcm, {enabled: settings.normalizeVolume})
            ├─ crea blob WAV reproducible, sourceKind='upload', fileName=file.name
            └─ dispatch IMPORT_READY(samples) → phase=ready
  └─ useEffect de auto-transcripción (ready + audio + pendingAutoRef)
       └─ runTranscription(audio) → createTranscriptionRecord(completed, 'upload', fileName)
```

- Un archivo corrupto o con códecs no soportados por el navegador termina en `FAIL` (`phase=error`), muestra el Alert y deja el formulario listo para reintentar.
- `sourceKind` y `fileName` viajan al registro de IndexedDB (`source: 'upload'`); «Eliminar audio» limpia el estado local sin borrar el historial.

### 4.4 Modo en vivo (streaming TinyASR)

```text
Pestaña «En vivo» → Iniciar en vivo
  └─ handleLiveStart: limpia resultado, livePhase=starting, liveTranscript=EMPTY
       ├─ startLiveSession({onEvents, onError}) del provider
       │    ├─ initEngine() + loadModel() si hace falta (progreso en LiveTranscriptPanel)
       │    ├─ TinyAsrClient.startLiveSession({language, beam, onEvents, onError})
       │    └─ Worker: engine.startLiveSession → tinyasr_session_new(models, lang, tinyasr_clock(), beam, 0, err)
       │         → session-started
       ├─ liveActiveRef=true
       ├─ recorder.start() (micrófono con AGC según Settings); si falla → cancelLiveSession
       └─ livePhase=streaming

Cada chunk PCM 16 kHz del AudioWorklet (640 muestras, 40 ms)
  ├─ useRecorder.onChunk(chunk)  →  si liveActiveRef  →  provider.pushLiveAudio(chunk)
  ├─ TinyAsrClient.pushLiveAudio: copia el Float32Array y postMessage session-push (transfer)
  ├─ Worker (cola FIFO): engine.pushLiveAudio → tinyasr_session_push(session, pcm, n)
  │    ├─ JSON de eventos → sanitizeLiveEvents → postMessage session-events
  │    └─ si falla: engine.cancelLiveSession() + error (stage inference)
  └─ Cliente: session-events → onEvents → applyLiveEvents(estado, eventos)
       ├─ commit  : añade palabras a committed, limpia open/tail
       ├─ replace : reemplaza committed (tinypar / re-decode), limpia open/tail
       ├─ partial : reemplaza open y tail
       └─ eou     : guarda { at, p }
       → LiveTranscriptPanel muestra committed en claro, open en gris y tail más tenue

Pausa / Reanudar en vivo
  └─ recorder.pause()/resume(): el AudioWorklet deja de emitir chunks → no se envían al modelo

Detener (handleLiveStop): livePhase=finishing
  ├─ pcm = await recorder.stop()       ← PCM completo, mejora de volumen y WAV reproducible
  ├─ liveActiveRef=false
  ├─ await finishLiveSession()
  │    ├─ Worker: tinyasr_session_finish(session) → eventos finales → session-events
  │    │          tinyasr_session_free(session) → session-finished  (siempre en finally)
  │    └─ Cliente: limpia callbacks de la sesión
  ├─ livePhase=idle
  └─ await runTranscription(pcm)       ← pasada full-context de archivo: resultado definitivo,
                                           timestamps, métricas RTF y registro en IndexedDB
```

Manejo de errores en vivo:

- `onError` del cliente (fallo de `session-push` o error fatal del Worker) marca `liveErrorRef`; un `useEffect` pasa `livePhase` a `error` y, si el micrófono está activo, llama a `recorder.stop()`. La sesión ya fue liberada por el Worker o el cliente.
- Si falla `startLiveSession` o `recorder.start`, se llama a `cancelLiveSession()` y se muestra el Alert; el audio no queda a medias.
- Si falla `finishLiveSession`, se pasa a `error` y se ofrece **Consolidar con full-context** si `recorder.audio` existe.
- Al desmontar la página con una sesión activa se invoca `cancelLiveSession()` y `RecorderService.dispose()`; el Worker libera la sesión y, al desmontar el provider, termina el Worker.
- `LivePhase` es `idle | starting | streaming | paused | finishing | error`; `RecorderPhase` sigue modelando el micrófono (`recording`/`paused`/`ready`). Los chunks no se envían si `liveActiveRef` es false, aunque el callback de captura siga existiendo.

### 4.5 Benchmark

```text
Formulario (nombre, categoría, referencia)
  ├─ Audio:
  │    ├─ pestaña Grabar → useRecorder (mismo hook) → AudioWorklet → PCM 16 kHz
  │    │     └─ al quedar ready, BenchmarkPage crea su propio blob WAV y pendingAudio
  │    └─ pestaña Cargar archivo → decodeAudioFileToMono16k(file)
  │          ├─ AudioContext.decodeAudioData → OfflineAudioContext(1, ceil(dur*16000), 16000) → Float32Array
  │          └─ enhanceVoiceAudio(pcm, {enabled: settings.normalizeVolume}) → PCM mejorado + gainDb
  └─ Ejecutar benchmark
       ├─ validación de nombre, referencia y audio
       ├─ TinyAsrProvider.transcribe(audio, {language, beam de Settings})
       ├─ calculateWer(referencia, textoReconocido, settings.normalization)
       ├─ createBenchmarkRecord({name, category, referenceText, wer, completed, source, fileName})
       ├─ setLatestRecord(record) + selección
       └─ addRecord(record) → IndexedDB
```

La vista de detalle recalcula la alineación a partir de `referenceText`, `originalText` y `record.wer.normalization` (la normalización usada al ejecutar). El WER almacenado no cambia si luego se editan los ajustes globales. Editar el texto reconocido en Transcriptions no altera `originalText` ni el WER.

### 4.6 Carga del modelo y progreso

1. `TinyAsrProvider.loadModel` despacha `MODEL_LOAD_START` y llama a `TinyAsrClient.loadModel` con URLs de modelo, VAD y tinypar.
2. El Worker descarga en paralelo VAD, tinypar (opcional) y modelo. Solo el modelo reporta progreso (`fetchBytesWithProgress`) porque domina el tamaño.
3. `maybeGunzip` detecta los magic bytes `1f 8b`; si el servidor ya entregó el contenido descomprimido (`Content-Encoding: gzip`), lo usa tal cual.
4. El Worker envía `{type:'model-stage', stage:'loading'}`; el cliente despacha `MODEL_LOADING` antes de ejecutar `tinyasr_load`.
5. `TinyAsrWasmEngine.loadModel` reserva buffers, copia modelo/VAD, llama a `tinyasr_load`, aplica `tinyasr_set_para` si hay tinypar, lee los códigos de idioma y libera los buffers temporales.
6. El Worker responde `model-ready` con `modelFetchMs`, `modelLoadMs`, `modelBytes`, `langs`, `paraEnabled`; el provider despacha `MODEL_READY`.

### 4.7 Estados del motor y modelo (`engineReducer`)

```text
engine: idle ─► initializing ─► ready
                   └──────────► error ──(ENGINE_INIT_START)──► initializing

model:  idle ─► downloading ─► loading ─► ready
                   │              │
                   └──────────────┴────► error ──(MODEL_LOAD_START)──► downloading
```

Reglas:

- `MODEL_*` se ignoran si el motor no está `ready`.
- `MODEL_LOAD_START` es no-op si el modelo ya está `ready`.
- `ENGINE_INIT_START` resetea todo (incluido el modelo) a `initializing`.
- `ENGINE_ERROR` resetea a estado inicial con `engineStatus:'error'` y `error.stage:'engine'`.
- `MODEL_ERROR` conserva el motor `ready`, marca `modelStatus:'error'` y `error.stage:'model'`.
- `INFERENCE_ERROR` no altera los estados; solo registra `error.stage:'inference'`.
- `CLEAR_ERROR` limpia el error.

### 4.8 Providers

```tsx
<SettingsProvider>          // localStorage; idioma, beam, normalización, micrófono
  <TinyAsrProvider>         // Worker, modelo, inferencia; lee idioma/beam de Settings
    <HistoryProvider>       // IndexedDB; registros y mutaciones
      <AppShell>…</AppShell>
    </HistoryProvider>
  </TinyAsrProvider>
</SettingsProvider>
```

- `TinyAsrProvider` mantiene `clientRef`, `initInfoRef`, `modelInfoRef`, `initPromiseRef`, `modelPromiseRef` y `mountedRef`. Las promesas en curso se comparten para evitar cargas duplicadas. Expone también `startLiveSession`, `pushLiveAudio`, `finishLiveSession` y `cancelLiveSession`; los errores de streaming se registran como `INFERENCE_ERROR` sin alterar los estados de motor/modelo.
- `TinyAsrClient` correlaciona peticiones con `requestId`; los mensajes `session-events` no tienen `requestId` y se entregan a `onEvents`. Un `error` sin promesa pendiente durante una sesión activa (p. ej. fallo de `session-push`) se entrega a `onError` y limpia el estado live. Ante un error fatal del Worker (`onerror`/`onmessageerror`) rechaza peticiones pendientes, notifica a `onError` si había sesión, marca el cliente como no reutilizable y el provider pasa a `ENGINE_ERROR`; el siguiente intento crea un Worker nuevo.
- Al desmontar, el provider llama a `client.dispose()` (termina el Worker) y limpia referencias. `main.tsx` no envuelve la app en `StrictMode` para evitar el doble montaje/terminación de Workers y la doble inicialización de AudioContext en desarrollo.

## 5. Contratos de datos

### 5.1 `TranscriptionRecord`

```ts
interface TranscriptionRecord {
  id: string;                 // tr_<uuid> o bm_<uuid>
  kind: 'transcription' | 'benchmark';
  createdAt: string;          // ISO 8601
  updatedAt: string;
  source: 'recorder' | 'upload';
  fileName?: string;
  language: string;           // es | it | pt (según Settings)
  beam: number;
  modelId: string;            // tinyasr-en-es-it-pt
  originalText: string;       // salida de TinyASR; inmutable
  editedText: string;         // texto editable; inicialmente igual al original
  words: TimestampedWord[];   // { text, start, end, join? }
  metrics: TranscriptionMetrics;
  name?: string;              // benchmark
  category?: string;          // benchmark
  referenceText?: string;     // benchmark
  wer?: WerSummary | null;    // benchmark
}
```

### 5.2 `TranscriptionMetrics`

| Campo | Definición |
| --- | --- |
| `audioDurationSec` | Muestras PCM / 16000. |
| `wasmInitMs` | Fetch, validación, compilación e instanciación del WASM en el Worker. |
| `modelFetchMs` | Descarga y descompresión de modelo + VAD + tinypar. |
| `modelLoadMs` | Llamada síncrona `tinyasr_load` (+ `tinyasr_set_para`). |
| `inferenceMs` | Desde justo antes de `tinyasr_file_new` hasta después del drenaje final de `tinyasr_file_next` y liberación del file pointer. Incluye el parseo del JSON de TinyASR. |
| `rtf` | `inferenceMs / (audioDurationSec * 1000)`, o `null` si la duración no es positiva. |

### 5.3 `WerSummary` / `WerResult`

`WerSummary` guarda `wer` (`number | null`), `substitutions`, `deletions`, `insertions`, `errorCount`, `referenceWords`, `hypothesisWords`, `referenceNormalized`, `hypothesisNormalized` y `normalization`. `WerResult` añade `operations` (alineamiento) solo en memoria para la vista de detalle.

## 6. Persistencia

### IndexedDB

- Base: `local-voice-ai-lab`, versión 1.
- Store: `records`, `keyPath: 'id'`, índices `createdAt` y `kind`.
- Cada operación abre la base, ejecuta una transacción y espera `transaction.oncomplete` antes de resolver, cerrando la conexión.
- `listRecords()` ordena por `createdAt` descendente.
- Errores de apertura/transacción se propagan con mensajes en español; los providers los capturan y muestran en Alert.

### localStorage

- Clave `local-voice-ai-lab.settings.v1`.
- `sanitizeSettings` valida idioma (`es|it|pt`), beam (`1|2|4|6`), booleanos de normalización, `microphoneId`, `autoGainControl` y `normalizeVolume`; cualquier valor inválido vuelve al default. Los dos ajustes de audio son opt-out: si faltan en settings guardados por versiones anteriores, quedan activos (`true`).
- Si `localStorage` no está disponible, la configuración sigue funcionando en memoria.

## 7. Decisiones técnicas

| Decisión | Motivo |
| --- | --- |
| Hash routing propio | Evita una dependencia de router; las secciones son 5 y accesibles por URL (`#/benchmark`). |
| Context + reducers | El estado es acotado; los reducers puros permiten probar transiciones sin navegador. |
| WASM single-thread en un Worker | Compatible con hosting estático sin COOP/COEP; la UI no se bloquea; el demo oficial reporta buen rendimiento single-thread en WASM. |
| Copia del audio antes de transferirlo | El buffer original queda disponible para reproducción, reintentos y benchmark. |
| Blob URL para reproducción | No requiere custodiar archivos de audio ni permisos adicionales; se revoca al descartar. |
| WAV PCM16 16 kHz para reproducir y descargar TXT | Formato mínimo y determinista; el audio de trabajo siempre es Float32. |
| AGC del navegador + normalización propia | El AGC sube señales lejanas en tiempo real; la normalización posterior garantiza un nivel audible y saludable para TinyASR aunque el navegador ignore el AGC. Se aplica el mismo PCM mejorado a ASR y reproducción. Ambos ajustes son desactivables para conservar audio crudo. |
| Pasa-altos de 80 Hz, sin EQ de presencia | El problema reportado era nivel, no timbre; quitar DC/retumbe no altera la banda útil de voz (80–7600 Hz) y evita que un realce de agudos amplifique siseo. |
| Streaming con Session API + segunda pasada full-context | El modo en vivo muestra parciales reales con baja latencia; al detener, la pasada de archivo da el resultado definitivo, timestamps y métricas comparables con el modo batch. La sesión se libera siempre con `tinyasr_session_free`. |
| Importación en Voice Recorder vía `useRecorder.importAudio` | Reutiliza el mismo pipeline de decodificación, mejora de volumen, reproducción, auto-transcripción, edición e historial que una grabación, distinguiendo `source: 'upload'` y `fileName`. |
| Cola FIFO del Worker también para streaming | Los mensajes `session-start`, `session-push`, `session-finish` y `session-cancel` se procesan en orden de llegada; los chunks nunca se adelantan al cierre de la sesión. |
| Normalización con `/[\p{P}]/gu` | Cubre puntuación Unicode real (incluidos `¿`, `¡`, comillas y guiones). |
| `removeAccents` vía NFD + `\p{M}` | Independiente de la configuración regional; convierte `ñ` en `n`, documentado y desactivable. |
| Sin `StrictMode` | Evita dobles efectos de inicialización del Worker y del AudioContext en desarrollo. |
| Fixtures TTS locales | Permiten E2E deterministas y offline con TinyASR real sin depender de micrófono físico ni red. |

## 8. Errores y recuperación

- **Micrófono**: `describeMicrophoneError` traduce `NotAllowedError`, `NotFoundError`, `NotReadableError`, `OverconstrainedError`, `SecurityError`, `AbortError` y carencia de `mediaDevices`.
- **Motor**: error de fetch/validación/instanciación → Alert + botón «Reintentar inicialización».
- **Modelo**: error de descarga/descompresión/`tinyasr_load` → Alert + «Reintentar carga».
- **Inferencia**: error del file API (audio vacío, idioma inválido, JSON inválido) → Alert + «Reintentar» si el audio sigue en memoria.
- **Streaming**: fallo de `session-start`/`session-push`/`session-finish` → se libera la sesión (`cancelLiveSession`/`tinyasr_session_free`), `livePhase=error` y Alert; si hay audio grabado se ofrece «Consolidar con full-context».
- **Importación**: archivo demasiado corto, decodificación fallida o formato no soportado → `phase=error` con Alert, sin tocar IndexedDB; se puede importar otro archivo o grabar.
- **Persistencia**: si `addRecord` falla, el resultado sigue visible con un Alert y botón «Reintentar»; si falla una edición, el borrador permanece en el textarea.
- **Portapapeles**: un fallo de `navigator.clipboard` se informa como advertencia; no rompe el flujo.

## 9. Posibles extensiones

- **Streaming**: el modo en vivo ya está implementado; como mejoras futuras se podrían mostrar niveles de audio reales, historial de turnos por `eou` o un modo «solo streaming» sin pasada full-context final.
- **Multi-hilo**: servir `tinyasr-mt-relaxed.wasm`, activar COOP/COEP y workers auxiliares con `SharedArrayBuffer`. No está implementado.
- **Más modelos**: el catálogo de TinyASR tiene ~30 archivos `.tzf`; se podría descargar bajo demanda desde Settings. La app está fijada a `en-es-it-pt`.
- **Exportar CSV** del benchmark y **cargar casos** desde archivo. No implementado.
