import { spawnSync } from 'node:child_process';
import { test, expect } from './fixtures/db.ts';
import { E2E_ADMIN } from './fixtures/auth.ts';

test('admin page sizes, filters, browser history, polling and responsive public categories', async ({
  page,
}) => {
  const prefix = `NAV-${crypto.randomUUID().slice(0, 8)}`;
  const fixture = (cleanup = false) => {
    const result = spawnSync(
      process.execPath,
      [
        '--env-file=.env.test',
        '--conditions=react-server',
        '--experimental-strip-types',
        'e2e/fixtures/catalog-navigation.ts',
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          NAV_FIXTURE_PREFIX: prefix,
          NAV_FIXTURE_CLEANUP: String(cleanup),
        },
      },
    );
    if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  };
  test.setTimeout(120000);
  fixture();
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Email').fill(E2E_ADMIN.email);
    await page.getByLabel('Lozinka').fill(E2E_ADMIN.password);
    await page.getByRole('button', { name: 'Prijavi se' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    for (const [resource, total, size] of [
      ['products', 43, 20],
      ['categories', 23, 20],
      ['orders', 31, 25],
    ] as const) {
      await page.goto(`/admin/${resource}?q=${prefix}`);
      const pagination = page.getByRole('navigation', {
        name: 'Stranice rezultata',
      });
      await expect(pagination).toContainText(`1–${size} od ${total}`);
      await pagination.getByRole('link', { name: 'Sledeća' }).click();
      await expect(page).toHaveURL(/page=2/);
      await expect(pagination).toContainText(
        `${size + 1}–${Math.min(size * 2, total)} od ${total}`,
      );
      await page.reload();
      await expect(page.getByRole('searchbox')).toHaveValue(prefix);
      await page.getByLabel('Broj rezultata po stranici').selectOption('10');
      await expect(page).toHaveURL(/page=1.*pageSize=10/);
      await expect(pagination).toContainText(`1–10 od ${total}`);
      await page.goBack();
      await expect(page).toHaveURL(/page=2/);
      await page.goForward();
      await expect(page.getByLabel('Broj rezultata po stranici')).toHaveValue(
        '10',
      );
    }
    await page.goto(`/admin/orders?q=${prefix}&page=2&pageSize=10&status=NEW`);
    await page.clock.install();
    const before = page.url();
    await page.clock.fastForward(16000);
    await expect(page).toHaveURL(before);
    await expect(page.getByRole('searchbox')).toHaveValue(prefix);
    await expect(page.getByText(/Nove porudžbine:/)).toBeVisible();
    await page.clock.resume();
    // Invalidate the real catalog cache through an authorized category mutation.
    await page.goto(`/admin/categories?q=${prefix}`);
    await page
      .getByRole('link', { name: 'Izmeni', exact: true })
      .first()
      .click();
    await page.getByRole('button', { name: 'Sačuvaj izmene' }).click();
    await expect(
      page
        .getByRole('main')
        .getByText('Kategorija je sačuvana.', { exact: true }),
    ).toBeVisible();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/proizvodi');
    const select = page.getByRole('combobox', { name: 'Kategorija proizvoda' });
    await expect(select).toBeVisible();
    await select.selectOption(`${prefix.toLowerCase()}-0`);
    await expect(page).toHaveURL(
      new RegExp(`category=${prefix.toLowerCase()}-0`),
    );
    await page.reload();
    await expect(select).toHaveValue(`${prefix.toLowerCase()}-0`);
    await select.focus();
    await select.press('Home');
    await select.press('Enter');
    await expect(page).not.toHaveURL(/category=/);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    await page.screenshot({
      path: test.info().outputPath('catalog-mobile.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(select).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath('catalog-desktop.png'),
      fullPage: true,
    });
  } finally {
    fixture(true);
  }
});
