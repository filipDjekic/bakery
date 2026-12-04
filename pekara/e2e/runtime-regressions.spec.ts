import sharp from 'sharp';
import { test, expect } from './fixtures/db';
import { E2E_ADMIN } from './fixtures/auth';

test('all protected pages resolve authentication at request time without prerender errors', async ({
  page,
  seed,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type()))
      errors.push(message.text());
  });
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(E2E_ADMIN.email);
  await page.getByLabel('Lozinka').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: 'Prijavi se' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const routes = [
    ['/admin', 'Pregled porudžbina'],
    ['/admin/orders', 'Porudžbine'],
    [`/admin/orders/${seed.orderId}`, `Porudžbina ${seed.orderNumber}`],
    ['/admin/products', 'Proizvodi'],
    ['/admin/products/new', 'Novi proizvod'],
    [`/admin/products/${seed.productId}`, 'Izmeni proizvod'],
    ['/admin/categories', 'Kategorije'],
    ['/admin/categories/new', 'Nova kategorija'],
    [`/admin/categories/${seed.categoryId}`, 'Izmeni kategoriju'],
    ['/admin/settings', 'Podešavanja'],
  ];
  for (const [path, heading] of routes) {
    const response = await page.goto(path);
    expect(response?.ok(), path).toBe(true);
    await expect(
      page.getByRole('heading', { name: heading, exact: true }),
    ).toBeVisible();
  }
  // Also cover the cached public shell and its live footer after protected renders.
  await page.goto('/');
  await expect(page.locator('footer')).toContainText(
    String(new Date().getFullYear()),
  );
  expect(errors).toEqual([]);
});

test('create and edit previews contain landscape and portrait images without warnings or leaked URLs', async ({
  page,
  seed,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type()))
      errors.push(message.text());
  });
  await page.addInitScript(() => {
    const revoked: string[] = [];
    Object.defineProperty(window, 'revokedPreviewUrls', { value: revoked });
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => {
      revoked.push(url);
      revoke(url);
    };
  });
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(E2E_ADMIN.email);
  await page.getByLabel('Lozinka').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: 'Prijavi se' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  for (const path of [
    '/admin/products/new',
    `/admin/products/${seed.productId}`,
  ]) {
    await page.goto(path);
    // setInputFiles does not open the native picker. Confirm the client form is
    // hydrated through its dependent image controls before dispatching change.
    const active = page.getByLabel('Aktivan', { exact: true });
    await active.uncheck();
    if (path.endsWith('new')) {
      await expect(page.getByLabel('Slika proizvoda')).toHaveJSProperty(
        'required',
        false,
      );
    } else {
      await expect(page.getByLabel(/Ukloni postojeću/)).toBeEnabled();
    }
    await active.check();
    if (path.endsWith('new')) {
      await expect(page.getByLabel('Slika proizvoda')).toHaveJSProperty(
        'required',
        true,
      );
    } else {
      await expect(page.getByLabel(/Ukloni postojeću/)).toBeDisabled();
    }
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 320, height: 740 },
    ]) {
      await page.setViewportSize(viewport);
      const urls: string[] = [];
      for (const [width, height] of [
        [400, 100],
        [100, 400],
      ]) {
        const buffer = await sharp({
          create: { width, height, channels: 4, background: '#b4530980' },
        })
          .png()
          .toBuffer();
        await page.getByLabel('Slika proizvoda').setInputFiles({
          name: `${width}x${height}.png`,
          mimeType: 'image/png',
          buffer,
        });
        const preview = page.getByAltText('Pregled slike proizvoda');
        await expect(preview).toHaveAttribute('src', /^blob:/);
        await preview.scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            preview.evaluate(
              (image: HTMLImageElement) => image.complete && image.naturalWidth,
            ),
          )
          .toBe(width);
        const dimensions = await preview.evaluate(
          (image: HTMLImageElement) => ({
            naturalWidth: image.naturalWidth,
            naturalHeight: image.naturalHeight,
            width: image.getBoundingClientRect().width,
            height: image.getBoundingClientRect().height,
            objectFit: getComputedStyle(image).objectFit,
            src: image.currentSrc,
            srcset: image.srcset,
          }),
        );
        expect(dimensions.naturalHeight).toBe(height);
        expect(dimensions.objectFit).toBe('contain');
        expect(dimensions.width).toBeGreaterThan(0);
        expect(dimensions.width).toBeLessThanOrEqual(320);
        expect(dimensions.height).toBeLessThanOrEqual(240);
        expect(dimensions.srcset).toBe('');
        urls.push(dimensions.src);
      }
      await page.screenshot({
        path: test
          .info()
          .outputPath(
            `preview-${path.endsWith('new') ? 'create' : 'edit'}-${viewport.width}.png`,
          ),
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Otkaži novu sliku' }).click();
      const revoked = await page.evaluate(
        () => Reflect.get(window, 'revokedPreviewUrls') as string[],
      );
      expect(revoked).toEqual(expect.arrayContaining(urls));
    }
  }
  expect(errors).toEqual([]);
});
