import { test, expect } from './fixtures/db.ts';
import { E2E_ADMIN } from './fixtures/auth.ts';

test('replacement failure retains the stored image and metadata edits still succeed', async ({
  page,
  seed,
}) => {
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(E2E_ADMIN.email);
  await page.getByLabel('Lozinka').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: 'Prijavi se' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto(`/admin/products/${seed.productId}`);
  // Native picker interaction hydrates the form; direct setInputFiles can run
  // against its server HTML. Wait for a dependent client control first.
  const active = page.getByLabel('Aktivan', { exact: true });
  await active.uncheck();
  await expect(page.getByLabel(/Ukloni postojeću/)).toBeEnabled();
  await active.check();
  await expect(page.getByLabel(/Ukloni postojeću/)).toBeDisabled();
  const preview = page.getByAltText('Pregled slike proizvoda');
  const storedSrc = await preview.getAttribute('src');
  expect(storedSrc).toContain('file.svg');
  await page.getByLabel('Slika proizvoda').setInputFiles({
    name: 'replacement.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(preview).toHaveAttribute('src', /^blob:/);
  await page.getByRole('button', { name: 'Sačuvaj izmene' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Otpremanje slika trenutno nije dostupno.',
  );
  await page.getByRole('button', { name: 'Otkaži novu sliku' }).click();
  await expect(preview).toHaveAttribute('src', storedSrc!);
  await page
    .getByRole('textbox', { name: 'Opis', exact: true })
    .fill('Opis sa nepromenjenom slikom');
  await page.getByRole('button', { name: 'Sačuvaj izmene' }).click();
  await expect(
    page.getByRole('main').getByText('Proizvod je sačuvan.', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('textbox', { name: 'Opis', exact: true }),
  ).toHaveValue('Opis sa nepromenjenom slikom');
  await expect(page.getByAltText('Pregled slike proizvoda')).toHaveAttribute(
    'src',
    storedSrc!,
  );
});

test('multipart product forms preview images and handle disabled uploads and oversized requests', async ({
  page,
  seed,
}) => {
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(E2E_ADMIN.email);
  await page.getByLabel('Lozinka').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: 'Prijavi se' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/products/new');
  const name = `Multipart ${crypto.randomUUID()}`;
  await page.getByLabel('Naziv', { exact: true }).fill(name);
  await page.getByLabel('Opis', { exact: true }).fill('Test slike');
  await page.getByLabel('Cena (RSD)', { exact: true }).fill('100');
  await page
    .getByLabel('Kategorija', { exact: true })
    .selectOption(seed.categoryId);
  await page.getByLabel('Aktivan', { exact: true }).uncheck();
  const image = page.getByLabel('Slika proizvoda');
  await image.setInputFiles({
    name: 'test.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.getByAltText('Pregled slike proizvoda')).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await page.screenshot({
    path: test.info().outputPath('product-image-preview.png'),
    fullPage: true,
  });
  const requestPromise = page.waitForRequest(
    (r) => r.method() === 'POST' && Boolean(r.headers()['next-action']),
  );
  await page.getByRole('button', { name: 'Kreiraj proizvod' }).click();
  const request = await requestPromise;
  expect(request.headers()['content-type']).toContain('multipart/form-data');
  // Chromium omits file bytes from postDataBuffer. The controlled storage error
  // below is returned only after this File passes the real server-side decode.
  expect(
    await image.evaluate((input: HTMLInputElement) => input.files?.[0]?.name),
  ).toBe('test.png');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Otpremanje slika trenutno nije dostupno.',
  );
  await expect(page.getByLabel('Naziv', { exact: true })).toHaveValue(name);
  await expect(
    page.getByRole('button', { name: 'Kreiraj proizvod' }),
  ).toBeEnabled();
  await page.getByRole('button', { name: 'Otkaži novu sliku' }).click();
  // Exercise the framework's request limit, which runs before action validation.
  await page.locator('form').evaluate((form) => {
    const padding = document.createElement('input');
    padding.type = 'hidden';
    padding.name = 'padding';
    padding.value = 'x'.repeat(4 * 1024 * 1024);
    form.append(padding);
  });
  await page.getByRole('button', { name: 'Kreiraj proizvod' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Zahtev nije uspeo. Slika može imati najviše 3 MiB.',
  );
  await expect(
    page.getByRole('button', { name: 'Kreiraj proizvod' }),
  ).toBeEnabled();
  await page
    .locator('input[name="padding"]')
    .evaluate((input) => input.remove());
  await page.getByRole('button', { name: 'Kreiraj proizvod' }).click();
  await expect(page).toHaveURL(/\/admin\/products$/);
  await page.getByRole('searchbox').fill(name);
  await page.getByRole('button', { name: /Pretraži|Primeni/ }).click();
  await expect(
    page.getByRole('link', { name: 'Izmeni', exact: true }),
  ).toHaveCount(1);
  await page.getByRole('link', { name: 'Izmeni', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Izmeni proizvod', exact: true }),
  ).toBeVisible();
  const price = page.getByRole('textbox', { name: 'Cena (RSD)', exact: true });
  await expect(price).toHaveValue('100,00');
  await price.fill('120');
  await page.getByRole('button', { name: 'Sačuvaj izmene' }).click();
  await expect(
    page.getByRole('main').getByText('Proizvod je sačuvan.', { exact: true }),
  ).toBeVisible();
});
