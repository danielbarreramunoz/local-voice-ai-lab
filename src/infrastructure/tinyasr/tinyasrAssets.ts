/**
 * Activos oficiales de TinyASR incluidos en `public/`.
 * Proceden del repositorio https://github.com/dkaraush/tinyasr (Apache-2.0),
 * commit c2e03f26442ab2e4b9e14c3919a85eede2f86d84 (API v10).
 */
export const TINYASR_ASSETS = {
  wasmRelaxed: 'tinyasr/tinyasr-relaxed.wasm',
  wasmStandard: 'tinyasr/tinyasr.wasm',
  model: 'models/en-es-it-pt.tzf.gz',
  vad: 'models/silero_vad.onnx.gz',
  para: 'models/tinypar.tpar.gz',
  vadExpectedBytes: 1_936_861,
  paraExpectedBytes: 714_848,
} as const;

export const TINYASR_MODEL = {
  id: 'tinyasr-en-es-it-pt',
  name: 'TinyASR en-es-it-pt',
  file: 'en-es-it-pt.tzf.gz',
  expectedBytes: 32_201_841,
  languages: ['en', 'es', 'it', 'pt'] as const,
  sourceUrl: 'https://huggingface.co/TelegramMessenger/TinyASR',
  upstreamUrl: 'https://github.com/dkaraush/tinyasr',
  license: 'Apache-2.0',
} as const;

export function resolveAssetUrl(baseUrl: string, assetPath: string): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${assetPath.replace(/^\/+/u, '')}`;
}
