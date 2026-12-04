import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { Client } from 'pg';
import { getIntegrationDatabaseUrl } from '../tests/helpers/db';
import { E2E_ADMIN } from './fixtures/auth';
import { test, expect } from './fixtures/db';

test('request memoization respects separate sessions, role changes, disabled users and expiration', async ({
  page,
  browser,
}) => {
  const env = parse(readFileSync('.env.test'));
  const client = new Client({
    connectionString: getIntegrationDatabaseUrl({
      ...env,
      ...process.env,
      NODE_ENV: 'test',
    }),
  });
  await client.connect();
  const anonymous = await browser.newContext();
  let sessionId: string | undefined;
  let expiresAt: Date | undefined;
  try {
    await page.goto('/admin/login');
    await page.getByLabel('Email').fill(E2E_ADMIN.email);
    await page.getByLabel('Lozinka').fill(E2E_ADMIN.password);
    await page.getByRole('button', { name: 'Prijavi se' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.reload();
    await expect(page).toHaveURL(/\/admin$/);
    const otherPage = await anonymous.newPage();
    await otherPage.goto(new URL('/admin', page.url()).href);
    await expect(otherPage).toHaveURL(/\/admin\/login$/);
    // An existing cookie must not retain administrator permissions after a role change.
    await client.query('UPDATE "user" SET role=$1 WHERE email=$2', [
      'STAFF',
      E2E_ADMIN.email,
    ]);
    await page.goto('/admin/products/new');
    await expect(
      page.getByRole('heading', { name: 'Admin sadržaj nije učitan' }),
    ).toBeVisible();
    await expect(page.getByLabel('Slika proizvoda')).toHaveCount(0);
    await client.query('UPDATE "user" SET role=$1 WHERE email=$2', [
      'ADMIN',
      E2E_ADMIN.email,
    ]);
    await page.goto('/admin/products/new');
    await expect(
      page.getByRole('heading', { name: 'Novi proizvod' }),
    ).toBeVisible();
    const result = await client.query(
      'UPDATE "user" SET "isActive"=false WHERE email=$1',
      [E2E_ADMIN.email],
    );
    expect(result.rowCount).toBe(1);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login$/);
    await client.query('UPDATE "user" SET "isActive"=true WHERE email=$1', [
      E2E_ADMIN.email,
    ]);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin$/);
    const cookie = (await page.context().cookies()).find((entry) =>
      entry.name.endsWith('session_token'),
    );
    expect(cookie).toBeDefined();
    const token = decodeURIComponent(cookie!.value).split('.')[0];
    const sessions = await client.query<{ id: string; expiresAt: Date }>(
      'SELECT id, "expiresAt" FROM session WHERE token=$1',
      [token],
    );
    expect(sessions.rowCount).toBe(1);
    sessionId = sessions.rows[0].id;
    expiresAt = sessions.rows[0].expiresAt;
    await client.query(
      'UPDATE session SET "expiresAt"=CURRENT_TIMESTAMP - INTERVAL \'1 minute\' WHERE id=$1',
      [sessionId],
    );
    await page.goto('/admin/products/new');
    await expect(page).toHaveURL(/\/admin\/login$/);
  } finally {
    await client.query(
      'UPDATE "user" SET "isActive"=true, role=\'ADMIN\' WHERE email=$1',
      [E2E_ADMIN.email],
    );
    if (sessionId && expiresAt)
      await client.query('UPDATE session SET "expiresAt"=$1 WHERE id=$2', [
        expiresAt,
        sessionId,
      ]);
    await anonymous.close();
    await client.end();
  }
});
