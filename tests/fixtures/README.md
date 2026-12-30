# Fixtures de audio para pruebas

Estos WAV se generaron localmente con la voz TTS **Microsoft Sabina Desktop (es-MX)** de
Windows (`System.Speech.Synthesis`), sin servicios externos. Se usan únicamente en las
pruebas automatizadas de Playwright; no forman parte de la aplicación ni se presentan como
grabaciones humanas de español chileno.

| Archivo | Frase sintetizada | Duración | Uso |
| --- | --- | ---: | --- |
| `es-benchmark.wav` | «Hola, esta es una prueba de reconocimiento de voz local.» | 4,27 s | Benchmark E2E por carga de archivo; TinyASR lo transcribe exactamente y el WER esperado es 0. |
| `es-recorder.wav` | «Hola, bienvenidos al laboratorio de voz local.» + 4 s de silencio | 7,68 s | Entrada de micrófono sintético de Chromium (`--use-file-for-fake-audio-capture`). El silencio final evita que el loop del dispositivo falso se solape con la locución. |

Formato: WAV PCM, mono, 16 kHz, 16 bits. La transcripción real puede variar ligeramente
según la duración efectiva de la grabación; por eso la prueba del grabador solo exige que
el texto contenga «hola» o «bienvenidos» y que todas las métricas estén presentes.
