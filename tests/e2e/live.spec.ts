import { expect, test } from '@playwright/test';

test('transcribe en tiempo real con TinyASR Session API y consolida al detener', async ({ page }) => {
  await page.goto('/#/recorder');
  await expect(page.getByRole('heading', { name: 'Voice Recorder', level: 1 })).toBeVisible();

  // 1. Activar el modo en vivo.
  await page.getByTestId('mode-live-tab').click();
  await expect(page.getByTestId('mode-live-tab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Transcripción en vivo lista para empezar')).toBeVisible();

  // 2. Iniciar la sesión de streaming (carga modelo si hace falta y abre el micrófono).
  await page.getByTestId('live-start-button').click();
  await expect(page.getByTestId('live-panel-body')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('live-transcript')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('live-status')).toHaveText('En vivo', { timeout: 30_000 });

  // 3. El texto parcial debe aparecer mientras la grabación sigue activa (antes de Detener).
  await expect
    .poll(async () => (await page.getByTestId('live-transcript').innerText()).toLowerCase(), {
      timeout: 20_000,
    })
    .toMatch(/bienvenidos|laboratorio/);

  await expect(page.getByTestId('live-stop-button')).toBeVisible();
  await expect(page.getByTestId('recording-timer')).not.toHaveText('00:00.0');
  const liveText = (await page.getByTestId('live-transcript').innerText()).trim();
  expect(liveText.toLowerCase()).toMatch(/hola/);
  expect(liveText.toLowerCase()).toMatch(/bienvenidos|laboratorio/);

  // 4. Detener: se finaliza la sesión y se consolida con la pasada full-context.
  await page.getByTestId('live-stop-button').click();
  const finalTranscript = page.getByTestId('original-transcript');
  await expect(finalTranscript).toBeVisible({ timeout: 60_000 });
  const finalText = (await finalTranscript.innerText()).trim();
  expect(finalText.toLowerCase()).toMatch(/hola/);
  expect(finalText.toLowerCase()).toMatch(/bienvenidos|laboratorio/);
  await expect(page.getByTestId('edited-transcript')).toHaveValue(finalText);

  // 5. El resultado final queda guardado con métricas y sin panel en vivo residual.
  await expect(page.getByText('Guardado en IndexedDB').first()).toBeVisible();
  await expect(page.getByTestId('live-panel-body')).toHaveCount(0);
  await expect(page.getByTestId('metric-duration')).toContainText('s');
  await expect(page.getByTestId('metric-inference')).not.toContainText('—');
  await expect(page.getByTestId('metric-rtf')).not.toContainText('—');
  await expect(page.getByTestId('recording-player')).toBeVisible();

  // 6. El registro aparece en el historial como grabación de micrófono.
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  await nav.getByRole('link', { name: 'Transcriptions', exact: true }).click();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await expect(page.getByTestId('history-original')).toHaveText(finalText);
});
