import { expect, test } from '@playwright/test';

test('navegación por las cinco secciones y estado real del motor', async ({ page }) => {
  await page.goto('/#/dashboard');

  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  await expect(page.getByTestId('engine-status')).toHaveText('Listo', { timeout: 30_000 });
  await expect(page.getByTestId('model-status')).toHaveText('Sin cargar');
  await expect(page.getByText('TinyASR WebAssembly en un Web Worker dedicado (single-thread).')).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );

  const sections: Array<{ link: string; heading: string }> = [
    { link: 'Voice Recorder', heading: 'Voice Recorder' },
    { link: 'Transcriptions', heading: 'Transcriptions' },
    { link: 'Benchmark Laboratory', heading: 'Benchmark Laboratory' },
    { link: 'Settings', heading: 'Settings' },
    { link: 'Dashboard', heading: 'Dashboard' },
  ];

  for (const section of sections) {
    await nav.getByRole('link', { name: section.link, exact: true }).click();
    await expect(page.getByRole('heading', { name: section.heading, level: 1 })).toBeVisible();
    await expect(nav.getByRole('link', { name: section.link, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  }

  await page.goto('/#/seccion-inexistente');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
});

test('menú lateral responsive en viewport móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/dashboard');

  await expect(page.getByRole('button', { name: 'Abrir menú de navegación' })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();

  const drawer = page.getByRole('dialog', { name: 'Navegación principal' });
  await expect(drawer).toBeVisible();
  await drawer.getByRole('link', { name: 'Benchmark Laboratory', exact: true }).click();

  await expect(drawer).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Benchmark Laboratory', level: 1 })).toBeVisible();
  await expect(page.getByTestId('benchmark-name')).toBeVisible();
});
