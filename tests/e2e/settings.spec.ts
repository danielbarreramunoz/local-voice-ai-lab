import { expect, test } from '@playwright/test';

test('normalización WER configurable, persistente y restablecible', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

  const preview = page.getByTestId('normalization-preview');
  await expect(preview).toHaveText('cachai que el wer quedo filete o no');
  await expect(page.getByRole('checkbox', { name: /Ganancia automática del navegador/ })).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: /Normalizar volumen de la grabación/ }),
  ).toBeChecked();

  // Quitar acentos: se conservan los diacríticos en la vista previa.
  await page.getByText('Quitar acentos', { exact: true }).click();
  await expect(preview).toHaveText('cachái que el wer quedó filete o no');
  await expect(page.getByRole('checkbox', { name: /Quitar acentos/ })).not.toBeChecked();

  // Quitar puntuación: reaparecen ¿ y ,.
  await page.getByText('Quitar puntuación', { exact: true }).click();
  await expect(preview).toHaveText('¿cachái que el wer quedó filete, o no?');

  // Minúsculas: reaparecen las mayúsculas originales.
  await page.getByText('Minúsculas', { exact: true }).click();
  await expect(preview).toHaveText('¿Cachái que el WER quedó filete, o no?');

  // Persistencia en localStorage.
  await page.reload();
  await expect(page.getByTestId('normalization-preview')).toHaveText(
    '¿Cachái que el WER quedó filete, o no?',
  );
  await expect(page.getByTestId('settings-language')).toHaveValue('es');
  await expect(page.getByTestId('settings-beam')).toHaveValue('4');

  // Idioma, beam y mejora de volumen también persisten.
  await page.getByTestId('settings-language').selectOption('pt');
  await page.getByTestId('settings-beam').selectOption('1');
  await page.getByText('Normalizar volumen de la grabación', { exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: /Normalizar volumen de la grabación/ }),
  ).not.toBeChecked();
  await page.reload();
  await expect(page.getByTestId('settings-language')).toHaveValue('pt');
  await expect(page.getByTestId('settings-beam')).toHaveValue('1');
  await expect(
    page.getByRole('checkbox', { name: /Normalizar volumen de la grabación/ }),
  ).not.toBeChecked();

  // Restablecer vuelve a los valores por defecto.
  await page.getByTestId('reset-settings').click();
  await expect(page.getByTestId('normalization-preview')).toHaveText(
    'cachai que el wer quedo filete o no',
  );
  await expect(page.getByTestId('settings-language')).toHaveValue('es');
  await expect(page.getByTestId('settings-beam')).toHaveValue('4');
  await expect(page.getByRole('checkbox', { name: /Quitar acentos/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Quitar puntuación/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Minúsculas/ })).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: /Normalizar volumen de la grabación/ }),
  ).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Ganancia automática del navegador/ })).toBeChecked();
});
