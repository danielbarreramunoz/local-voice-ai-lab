# Metodología del Benchmark Laboratory

## 1. Propósito

El Benchmark Laboratory permite evaluar objetivamente la precisión de TinyASR sobre audios propios y comparar distintas condiciones (acento, velocidad, ruido, vocabulario técnico) usando:

- **WER** (Word Error Rate) contra un texto de referencia.
- **RTF** (Real Time Factor) y tiempos separados de inicialización, carga de modelo e inferencia.
- Un **alineamiento por palabras** que muestra sustituciones, eliminaciones e inserciones.

Cada fila es una ejecución real de TinyASR seguida de un cálculo determinista. No hay resultados de ejemplo precargados ni cifras simuladas.

## 2. Categorías y plantillas

| Categoría (`id`) | Qué evalúa | Frase de ejemplo (plantilla) |
| --- | --- | --- |
| Español neutro (`es-neutral`) | Línea base con vocabulario y pronunciación estándar | «Hola, esta es una prueba de reconocimiento de voz local con TinyASR. El audio nunca sale del navegador.» |
| Español chileno (`es-chile`) | Entonación, ritmo y giros del español de Chile | «¿Cachai que el micrófono se escucha súper bien? Mañana vamos a la feria temprano para comprar fruta.» |
| Modismos chilenos (`chile-slang`) | Léxico coloquial: cachai, al tiro, filete, pato, harto… | «Quedé pato con la prueba, pero al tiro le puse harto empeño y el resultado quedó filete.» |
| Programación (`programming`) | Términos técnicos en español con identificadores en inglés | «En TypeScript, el hook useReducer maneja el estado del grabador y TinyASR se ejecuta en un Web Worker.» |
| Inglés técnico (`english-tech`) | Code-switching de palabras/marcas inglesas dentro de español | «Ejecuté TinyASR con WebAssembly en el navegador usando un Web Worker y un AudioWorklet.» |
| Habla rápida (`fast-speech`) | Locución acelerada; suele producir omisiones e inserciones | «Dale, apúrate, que el modelo ya cargó y tenemos que probar el reconocimiento ahora mismo.» |
| Habla lenta (`slow-speech`) | Locución pausada con pausas marcadas | «Hoy vamos a probar, con calma, cada palabra de esta frase.» |
| Frases largas (`long-phrases`) | Contexto extenso, coherencia global y memoria | Texto de dos frases sobre el funcionamiento del laboratorio (ver `benchmarkCatalog.ts`). |
| Ruido ambiental (`noise`) | Robustez con ruido de fondo | «Esta frase está pensada para grabarla con ruido ambiental de fondo, por ejemplo un ventilador o música suave.» |

Las plantillas son textos sugeridos para el campo **Texto esperado**; no son audios ni resultados. Puedes escribir cualquier referencia propia. El botón **Usar frase de ejemplo** carga la plantilla de la categoría seleccionada.

> **Importante sobre el español chileno**: el modelo incluido (`en-es-it-pt`) es un modelo multilingüe general de TinyASR, no un modelo ajustado específicamente al español de Chile. Las categorías chilenas sirven precisamente para medir cómo se comporta con acento, entonación y modismos reales. Para obtener conclusiones representativas, graba varias frases y, idealmente, varias voces.

## 3. Crear y ejecutar una prueba

1. Ve a **Benchmark Laboratory**.
2. Escribe un **Nombre** único y descriptivo (incluye condición, p. ej. «Chileno · modismos · voz 1 · tranquilo»).
3. Elige la **Categoría**.
4. Escribe o carga el **Texto esperado** (referencia). Debe ser lo que realmente se dice en el audio.
5. Añade el **Audio**:
   - **Grabar**: usa el micrófono; al detener la grabación, el audio queda listo (no se ejecuta TinyASR todavía).
   - **Cargar archivo**: selecciona WAV, MP3, OGG, M4A, FLAC o WebM. Se decodifica en el navegador y se convierte a mono 16 kHz.
   - En ambos casos, si **Settings → Audio de entrada y volumen → Normalizar volumen de la grabación** está activo (por defecto), el audio pasa por pasa-altos de 80 Hz + normalización a −18 dBFS (máx. +24 dB, pico ≤ 0,94) antes de TinyASR y de la reproducción. El audio pendiente muestra la ganancia aplicada («volumen +X dB»). Desactiva esa opción si quieres evaluar el nivel crudo de tus archivos.
6. Pulsa **Ejecutar benchmark**. La app:
   - carga el modelo si aún no está en memoria;
   - transcribe con el idioma y beam activos en Settings;
   - calcula el WER con la normalización activa;
   - guarda la prueba en IndexedDB.
7. Revisa el panel **Comparación y errores** y la fila nueva de la tabla. La prueba persiste aunque recargues la página.

### Campos de cada prueba

| Campo | Origen |
| --- | --- |
| Nombre | Formulario |
| Categoría | Formulario (9 opciones) |
| Texto esperado | Formulario, se guarda como `referenceText` |
| Texto reconocido | Salida original de TinyASR, `originalText` (no se sobrescribe) |
| Duración del audio | `samples / 16000` del PCM procesado |
| Tiempo de inferencia | Medición del Worker alrededor de `tinyasr_file_*` |
| RTF | `inferenceMs / (audioDurationSec * 1000)` |
| WER | Cálculo con la normalización activa en el momento de ejecutar |
| Fecha | `createdAt` ISO 8601 |
| S/D/I, N, palabras hipótesis | Resumen WER guardado |
| Idioma, beam, fuente, nombre de archivo | Metadatos de la ejecución |
| Timestamps y métricas completas | Palabras con `start`/`end`, init WASM, fetch, load, inferencia, RTF |

## 4. WER: definición e implementación

El WER se calcula con distancia de edición a nivel de palabras (Levenshtein):

```text
WER = (S + D + I) / N

S = sustituciones
D = eliminaciones
I = inserciones
N = número de palabras de la referencia (tras normalizar)
```

- Si `N = 0` (la referencia queda vacía tras normalizar), el WER **no está definido** y se muestra `—`; la UI lo explica y lista las inserciones si las hay.
- El WER puede ser mayor que 1 si la hipótesis inserta muchas palabras.
- La implementación (`src/lib/wer.ts`) usa una matriz DP de `(N+1) × (M+1)` con `Uint32Array` y reconstruye la alineación mediante backtrace.
- En caso de empate óptimo, el backtrace prioriza la diagonal (coincidencia/sustitución), luego eliminación y luego inserción; el resultado es determinista para las mismas entradas.

### Normalización configurable

Se aplica en este orden antes de tokenizar:

1. **Minúsculas** (`lowercase`, por defecto activo): `toLowerCase()`.
2. **Quitar puntuación** (`removePunctuation`, activo): elimina todo carácter Unicode de categoría `\p{P}` (¿ ¡ . , ; : « » … comillas, paréntesis, guiones). No elimina símbolos como `+` o `$`.
3. **Quitar acentos** (`removeAccents`, activo): descompone en NFD y elimina marcas combinantes `\p{M}` (`á → a`, `ñ → n`, `ü → u`).
4. **Colapsar espacios** (`collapseWhitespace`, activo): reduce cualquier secuencia de espacios/saltos de línea a un espacio y recorta extremos.

La tokenización siempre separa por cualquier whitespace, por lo que «Colapsar espacios» afecta la representación normalizada mostrada y la limpieza del texto, no la separación de palabras. Puedes desactivar cada opción para estudiar su efecto.

Ejemplos con la configuración por defecto (todas activas):

| Referencia | Hipótesis | Normalizado ref. | Normalizado hip. | S | D | I | WER |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| `¿Cómo estás, amigo?` | `como estas amigo` | `como estas amigo` | `como estas amigo` | 0 | 0 | 0 | 0,000 |
| `¿Cómo estás, amigo?` | `como estas amigo` (sin quitar acentos) | `cómo estás amigo` | `como estas amigo` | 2 | 0 | 0 | 0,667 |
| `Hola, mundo` | `Hola mundo` (sin quitar puntuación) | `hola, mundo` | `hola mundo` | 1 | 0 | 0 | 0,500 |
| `¿Cachai que el micro se escucha súper bien?` | `Cachay que el micro se escucha super bien` | `cachai que el micro se escucha super bien` | `cachay que el micro se escucha super bien` | 1 | 0 | 0 | 0,125 |
| `uno dos tres cuatro cinco` | `uno tres cuatro equis seis` | … | … | 1 | 1 | 1 | 0,600 |

La normalización usada se guarda en `record.wer.normalization`. Cambiar los interruptores después **no reescribe** el WER guardado; para recalcular hay que volver a ejecutar la prueba. En la vista de detalle, el alineamiento se reconstruye con la normalización guardada, de modo que siempre coincide con el WER almacenado.

### Cómo leer el alineamiento

- **Acierto** (gris): misma palabra en referencia e hipótesis.
- **Sustitución** (rosa): `ref → hip`.
- **Eliminación** (ámbar, tachado): palabra de la referencia que no aparece en la hipótesis.
- **Inserción** (verde, `+`): palabra de la hipótesis que no está en la referencia.

Cada token de la alineación es un `<span data-op="...">` con `title` descriptivo y leyenda visible. Debajo se muestra la fórmula aplicada con los valores concretos.

## 5. RTF y métricas de tiempo

```text
RTF = t_inferencia / t_audio
```

Con `t_inferencia` y `t_audio` en la misma unidad. En la app:

- `inferenceMs` se mide en el Worker con `performance.now()` desde justo antes de `tinyasr_file_new` hasta después de drenar `tinyasr_file_next` tras `tinyasr_file_finish` y liberar el objeto de archivo. Incluye el parseo del JSON de salida.
- `audioDurationSec = muestras / 16000` del PCM enviado.
- `RTF = inferenceMs / (audioDurationSec * 1000)`; `RTF = 0,1` equivale a 10× tiempo real (`velocidad = 1 / RTF`).

No se confunden las etapas:

| Métrica | Qué mide | Dónde se mide |
| --- | --- | --- |
| `wasmInitMs` | Fetch del `.wasm` + validación + compilación + instanciación | Worker, una vez por Worker |
| `modelFetchMs` | Fetch + gunzip de modelo, VAD y tinypar | Worker, una vez por carga de modelo |
| `modelLoadMs` | `tinyasr_load` (+ `tinyasr_set_para`) | Worker, una vez por carga de modelo |
| `inferenceMs` | Crear archivo, empujar bloques, drenar JSON, finalizar y liberar | Worker, cada transcripción |
| `audioDurationSec` | Duración del PCM | Derivada de muestras |
| `rtf` | Presión temporal de la inferencia | Derivada |

La descarga del modelo solo ocurre la primera vez en cada Worker; las métricas de una prueba posterior muestran el `modelFetchMs`/`modelLoadMs` de esa carga inicial y el `wasmInitMs` de la inicialización del motor. Esto se indica en la UI y en la documentación; para comparar RTF entre pruebas, usa pruebas ejecutadas en la misma sesión/Worker.

## 6. Interpretación y buenas prácticas

- **WER bajo no siempre significa texto perfecto**: con normalización de acentos y puntuación, errores ortográficos de tildes o signos no cuentan. Si te interesan, desactiva «Quitar acentos» o «Quitar puntuación».
- **Los modismos se escriben distinto de como suenan**: «cachai»/«cachay», «al tiro»/«altiro». Define la referencia de forma consistente y documenta tu criterio.
- **Usa la misma frase y condiciones** para comparar velocidades, ruido, micrófonos o beam.
- **No mezcles beam o idioma** en una comparación sin anotarlo: cada registro guarda `beam` y `language`; cámbialos en Settings y repite la prueba.
- **N por prueba**: un WER de 0,5 sobre 2 palabras no es comparable a uno de 0,2 sobre 100. Revisa siempre `referenceWords`/N y el número de pruebas.
- **RTF vs WER**: beam 4 suele dar mejor precisión que beam 1 a costa de más tiempo. Prueba ambos y registra la relación.
- **No hay audio guardado**: si quieres reproducir una condición, conserva tu archivo original fuera de la app; el historial no permite re-transcribir sin volver a grabar/cargar.

## 7. Protocolo sugerido para una evaluación chilena

1. Define un conjunto de 10–30 frases por categoría (o empieza con las plantillas) y grábalas con 2–4 voces chilenas en un lugar silencioso.
2. Para cada frase, crea una prueba con nombre sistemático (`CHI-SLANG-01-vozA`), categoría y referencia exacta.
3. Ejecuta todas con la misma configuración (p. ej. `es`, beam 4, normalización por defecto).
4. Anota micrófono, navegador, equipo, si usaste supresión de ruido del sistema y los ajustes de **Audio de entrada y volumen**: la app pide `echoCancellation:false` y `noiseSuppression:false`, mientras que `autoGainControl` y la normalización de volumen son activos por defecto y desactivables en Settings. Para comparar el comportamiento crudo del modelo, desactiva AGC y normalización; para comparar condiciones reales de uso, déjalos activos y sé consistente entre pruebas.
5. Repite el conjunto con beam 1 y/o con «Quitar acentos» desactivado para medir el efecto.
6. Compara WER promedio, WER por categoría, S/D/I y RTF. La tabla del laboratorio muestra los valores por prueba; los promedios visibles son la media simple de las pruebas con N > 0.
7. Conserva las referencias y los audios fuera de la app; el historial guarda textos, WER y métricas, no audio.

## 8. Pruebas automatizadas del benchmark

- **Unidad** (`tests/unit/wer.test.ts`): 20 pruebas de normalización, S/D/I, WER con N=0, WER > 1, ejemplo chileno, alineamiento y resumen.
- **E2E** (`tests/e2e/benchmark.spec.ts`): validación del formulario, carga de `es-benchmark.wav`, ejecución real de TinyASR, WER 0,0 %, S/D/I, RTF, persistencia en IndexedDB tras recargar, Dashboard y vaciado del historial con confirmación.

Los WAV de `tests/fixtures/` se generaron con la voz TTS local Microsoft Sabina Desktop (es-MX) y se describen en `tests/fixtures/README.md`. Se usan solo para pruebas automatizadas deterministas; no forman parte de la aplicación ni de una evaluación de acento chileno real.

## 9. Limitaciones del benchmark

- La normalización no corrige errores gramaticales ni semánticos; mide edición de palabras.
- No se calcula CER (Character Error Rate) ni puntuación por entidad.
- El WER almacenado no se recalcula automáticamente al cambiar la normalización global.
- No hay carga/exportación de suites completas ni comparación estadística entre conjuntos; la tabla y los promedios son la vista de análisis actual.
- La categoría es una etiqueta elegida por el usuario; la app no clasifica automáticamente el audio.
- La normalización de volumen es un AGC de nivel (pasa-altos + ganancia), no un ecualizador ni un supresor de ruido; no corrige ruido de fondo ni realza agudos. La mejora se aplica también a los audios cargados, por lo que debes anotar o mantener constante ese ajuste al comparar ejecuciones.
