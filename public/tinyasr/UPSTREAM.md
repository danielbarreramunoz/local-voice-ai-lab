# Activos oficiales de TinyASR

Estos archivos se copiaron sin modificar desde el repositorio oficial
[`dkaraush/tinyasr`](https://github.com/dkaraush/tinyasr), commit
`c2e03f26442ab2e4b9e14c3919a85eede2f86d84` (29 de diciembre de 2026), versión de API
`tinyasr_version() === 10`.

| Archivo local | Origen upstream | Bytes |
| --- | --- | ---: |
| `tinyasr.wasm` | `web/tinyasr.wasm` (single-thread, SIMD128) | 885 977 |
| `tinyasr-relaxed.wasm` | `web/tinyasr-relaxed.wasm` (single-thread, SIMD128 + relaxed SIMD) | 881 201 |
| `../models/en-es-it-pt.tzf.gz` | `models/en-es-it-pt.tzf.gz` | 32 201 841 |
| `../models/silero_vad.onnx.gz` | `models/silero_vad.onnx.gz` | 1 936 861 |
| `../models/tinypar.tpar.gz` | `models/tinypar.tpar.gz` | 714 848 |
| `LICENSE-tinyasr.txt` | `LICENSE` | 11 560 |

TinyASR y sus modelos se distribuyen bajo Apache License 2.0. La misma licencia aplica a
los archivos de modelo según el README oficial. La aplicación no modifica ni recompila
estos binarios: los sirve como activos estáticos y los consume mediante la ABI pública
documentada en `include/tinyasr.h` y `web/wasm/src/lib.rs`.

Los builds multi-hilo (`tinyasr-mt*.wasm`) no se incluyen en esta integración.
