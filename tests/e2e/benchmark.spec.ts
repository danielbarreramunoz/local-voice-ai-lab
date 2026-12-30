import path from 'node:path';
import { expect, test } from '@playwright/test';

const BENCHMARK_AUDIO = path.resolve('tests/fixtures/es-benchmark.wav');
const REFERENCE = 'Hola, esta es una prueba de reconocimiento de voz local.';

test('crea, ejecuta y persiste un benchmark real con WER, RTF e IndexedDB', async ({ page }) => {
  await page.goto('/#/benchmark');
  await expect(page.getByRole('heading', { name: 'Benchmark Laboratory', level: 1 })).toBeVisible();

  // Validación de campos obligatorios antes de tocar el motor.
  await page.getByTestId('run-benchmark').click();
  await expect(page.getByText('Falta completar la prueba')).toBeVisible();
  await expect(page.getByText('Escribe un nombre para la prueba')).toBeVisible();

  await page.getByTestId('benchmark-name').fill('E2E · Español neutro');
  await page.getByTestId('benchmark-category').selectOption('es-neutral');
  await page.getByTestId('benchmark-reference').fill(REFERENCE);

  await page.getByRole('tab', { name: 'Cargar archivo' }).click();
  await page.getByLabel('Archivo de audio').setInputFiles(BENCHMARK_AUDIO);

  const pending = page.getByTestId('pending-audio');
  await expect(pending).toContainText('Audio listo para evaluar');
  await expect(pending).toContainText('4.27 s');
  await expect(pending).toContainText('es-benchmark.wav');

  await page.getByTestId('run-benchmark').click();

  const detail = page.getByTestId('benchmark-detail');
  await expect(detail).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('selected-recognized')).toHaveText(REFERENCE);
  await expect(page.getByTestId('latest-wer')).toHaveText('0.0 %');
  await expect(detail).toContainText('Sin errores');
  await expect(detail).toContainText('WER = (S + D + I) / N = (0 + 0 + 0) / 10');
  await expect(page.getByTestId('metric-duration')).toContainText('4.27 s');
  await expect(page.getByTestId('metric-wasm-init')).not.toContainText('—');
  await expect(page.getByTestId('metric-model-load')).not.toContainText('—');
  await expect(page.getByTestId('metric-inference')).not.toContainText('—');
  await expect(page.getByTestId('metric-rtf')).not.toContainText('—');

  const row = page.getByTestId('benchmark-row');
  await expect(row).toHaveCount(1);
  await expect(row.first()).toContainText('E2E · Español neutro');
  await expect(row.first()).toContainText('Español neutro');
  await expect(row.first()).toContainText('0.0 %');
  await expect(page.getByTestId('benchmark-total')).toContainText('1');

  // Persistencia real en IndexedDB tras recargar la página.
  await page.reload();
  await expect(page.getByTestId('benchmark-row')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByTestId('benchmark-row').first()).toContainText('E2E · Español neutro');
  await expect(page.getByTestId('benchmark-row').first()).toContainText('0.0 %');

  await page.reload();
  await page.goto('/#/dashboard');
  await expect(page.getByTestId('metric-total-transcriptions').locator('div.text-2xl')).toHaveText(
    '1',
    { timeout: 15_000 },
  );
  await expect(page.getByTestId('metric-last-wer')).toContainText('0.0 %');
  await expect(page.getByText('E2E · Español neutro').first()).toBeVisible();

  // Vaciar historial desde Settings con confirmación explícita.
  await page.goto('/#/settings');
  await page.getByTestId('clear-history-button').click();
  await expect(page.getByText('¿Vaciar todo el historial?').first()).toBeVisible();
  await page.getByTestId('confirm-clear-history').click();
  await expect(page.getByTestId('clear-history-button')).toBeDisabled();

  await page.goto('/#/dashboard');
  await expect(page.getByTestId('metric-total-transcriptions').locator('div.text-2xl')).toHaveText(
    '0',
    { timeout: 15_000 },
  );
});
