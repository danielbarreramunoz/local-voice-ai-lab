import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('flujo completo: micrófono → pausa/reanudación → TinyASR real → edición → historial', async ({
  page,
}) => {
  await page.goto('/#/recorder');
  await expect(page.getByRole('heading', { name: 'Voice Recorder', level: 1 })).toBeVisible();

  // 1. Permiso explícito y selección de micrófono (dispositivo sintético de Chromium).
  const permissionButton = page.getByRole('button', { name: 'Solicitar permiso' });
  if (await permissionButton.isVisible().catch(() => false)) {
    await permissionButton.click();
  }
  await expect(page.getByText('Permiso concedido').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#microphone-select')).toContainText('Fake Default Audio Input');

  // 2. Grabar, pausar, comprobar que el tiempo se congela, reanudar y detener.
  await page.getByTestId('record-button').click();
  const timer = page.getByTestId('recording-timer');
  await expect(page.getByTestId('pause-button')).toBeVisible({ timeout: 10_000 });
  await expect(timer).not.toHaveText('00:00.0', { timeout: 5_000 });
  await page.waitForTimeout(1_200);

  await page.getByTestId('pause-button').click();
  await expect(page.getByTestId('resume-button')).toBeVisible();
  const pausedTime = await timer.innerText();
  await page.waitForTimeout(700);
  await expect(timer).toHaveText(pausedTime);

  await page.getByTestId('resume-button').click();
  await expect(page.getByTestId('pause-button')).toBeVisible();
  await page.waitForTimeout(3_000);
  await page.getByTestId('stop-button').click();

  // 3. Audio reproducible + normalización de volumen + transcripción automática con TinyASR real.
  await expect(page.getByTestId('recording-player')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('volume-normalized')).toBeVisible();
  await expect(page.getByTestId('volume-normalized')).toContainText('Volumen mejorado');
  const originalBox = page.getByTestId('original-transcript');
  await expect(originalBox).toBeVisible({ timeout: 60_000 });
  const original = (await originalBox.innerText()).trim();
  expect(original.length).toBeGreaterThan(0);
  expect(original.toLowerCase()).toMatch(/hola|bienvenidos/);

  const editor = page.getByTestId('edited-transcript');
  await expect(editor).toHaveValue(original);
  await expect(page.getByText('Guardado en IndexedDB').first()).toBeVisible();

  // 4. Métricas separadas: todas presentes y con formato numérico.
  const durationText = await page.getByTestId('metric-duration').innerText();
  const inferenceText = await page.getByTestId('metric-inference').innerText();
  const rtfText = await page.getByTestId('metric-rtf').innerText();
  expect(durationText).toMatch(/\d+\.\d+ s/);
  expect(inferenceText).toMatch(/\d+(\.\d+)? (ms|s)/);
  expect(rtfText).toMatch(/\d+\.\d{3}/);
  await expect(page.getByTestId('metric-wasm-init')).not.toContainText('—');
  await expect(page.getByTestId('metric-model-load')).not.toContainText('—');

  // 5. Editar conserva el original; TXT descarga el texto editado.
  const editedText = 'Hola, esta es una edición de prueba.';
  await editor.fill(editedText);
  await expect(page.getByTestId('edit-status')).toHaveText('Cambios sin guardar');
  await expect(originalBox).toHaveText(original);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar TXT' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^local-voice-ai-lab-.*\.txt$/u);
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const downloadedText = await fs.readFile(downloadPath as string, 'utf8');
  expect(downloadedText).toBe(editedText);

  // 6. Guardar edición y restaurar original (sin sobrescribir el original).
  await page.getByRole('button', { name: 'Guardar edición' }).click();
  await expect(page.getByTestId('edit-status')).toHaveText('Sin cambios pendientes');
  await page.getByRole('button', { name: 'Restaurar original' }).click();
  await expect(editor).toHaveValue(original);
  await expect(originalBox).toHaveText(original);

  // 7. Eliminar la grabación libera el audio en memoria, pero el registro sigue en IndexedDB.
  await page.getByRole('button', { name: 'Eliminar grabación' }).click();
  await expect(page.getByTestId('recording-player')).toHaveCount(0);
  await expect(page.getByText('Aún no hay transcripción')).toBeVisible();

  // 8. Historial: original y edición guardados por separado; persiste tras recargar.
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  await nav.getByRole('link', { name: 'Transcriptions', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Transcriptions', level: 1 })).toBeVisible();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await expect(page.getByTestId('history-row').first()).toContainText('Grabación');
  await expect(page.getByTestId('history-original')).toHaveText(original);
  await expect(page.getByTestId('history-edited')).toHaveValue(editedText);

  await page.reload();
  await expect(page.getByTestId('history-row')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByTestId('history-edited')).toHaveValue(editedText);
  await expect(page.getByTestId('history-original')).toHaveText(original);

  // 9. Eliminar el registro del historial.
  await page.getByRole('button', { name: 'Eliminar registro' }).click();
  await expect(page.getByTestId('history-row')).toHaveCount(0);
  await expect(page.getByText('El historial está vacío')).toBeVisible();

  await page.goto('/#/dashboard');
  await expect(page.getByTestId('metric-total-transcriptions').locator('div.text-2xl')).toHaveText(
    '0',
    { timeout: 15_000 },
  );
});
