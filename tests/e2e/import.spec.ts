import path from 'node:path';
import { expect, test } from '@playwright/test';

const BENCHMARK_AUDIO = path.resolve('tests/fixtures/es-benchmark.wav');
const EXPECTED_TEXT = 'Hola, esta es una prueba de reconocimiento de voz local.';

test('importa un archivo de audio en Voice Recorder y lo transcribe con TinyASR real', async ({
  page,
}) => {
  await page.goto('/#/recorder');
  await expect(page.getByRole('heading', { name: 'Voice Recorder', level: 1 })).toBeVisible();

  const input = page.getByLabel('Importar archivo de audio');

  // 1. Un archivo inválido muestra error y permite reintentar sin recargar.
  await input.setInputFiles({
    name: 'roto.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('esto no es un wav válido'),
  });
  await expect(page.getByText('No se pudo preparar el audio')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('record-button')).toBeVisible();

  // 2. Un WAV válido se importa, mejora el volumen y se transcribe automáticamente.
  await input.setInputFiles(BENCHMARK_AUDIO);
  const original = page.getByTestId('original-transcript');
  await expect(original).toBeVisible({ timeout: 60_000 });
  await expect(original).toHaveText(EXPECTED_TEXT);
  await expect(page.getByTestId('edited-transcript')).toHaveValue(EXPECTED_TEXT);
  await expect(page.getByTestId('recording-player')).toBeVisible();
  await expect(page.getByText('Archivo importado: es-benchmark.wav')).toBeVisible();
  await expect(page.getByTestId('volume-normalized')).toBeVisible();
  await expect(page.getByText('Guardado en IndexedDB').first()).toBeVisible();

  // 3. Métricas reales con la duración del archivo importado (4,27 s).
  await expect(page.getByTestId('metric-duration')).toContainText('4.27 s');
  await expect(page.getByTestId('metric-wasm-init')).not.toContainText('—');
  await expect(page.getByTestId('metric-model-load')).not.toContainText('—');
  await expect(page.getByTestId('metric-inference')).not.toContainText('—');
  await expect(page.getByTestId('metric-rtf')).not.toContainText('—');

  // 4. Se conserva como registro de tipo archivo en el historial.
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  await nav.getByRole('link', { name: 'Transcriptions', exact: true }).click();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await expect(page.getByText('archivo (es-benchmark.wav)')).toBeVisible();
  await expect(page.getByTestId('history-original')).toHaveText(EXPECTED_TEXT);
});
