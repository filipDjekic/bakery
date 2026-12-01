import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ authorize: vi.fn(), handle: vi.fn() }));
vi.mock('@/server/auth/authorization', async (original) => ({
  ...(await original<typeof import('@/server/auth/authorization')>()),
  requireAdmin: mocks.authorize,
}));
vi.mock('@vercel/blob/client', () => ({ handleUpload: mocks.handle }));
import { POST } from './route';
import {
  AuthenticationRequiredError,
  AuthorizationDeniedError,
} from '@/server/auth/authorization';
import { PRODUCT_IMAGE_LIMITS } from '@/config/limits';
function request(
  pathname = `product-staging/admin/${crypto.randomUUID()}`,
  multipart = false,
  origin = 'http://localhost:3000',
) {
  return new Request('http://localhost:3000/api/admin/product-images', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'blob.generate-client-token',
      payload: { pathname, multipart, clientPayload: null },
    }),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  // Match the fixture origin regardless of the developer/CI process origin.
  vi.stubEnv('APP_URL', 'http://localhost:3000');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('BLOB_ENABLED', 'true');
  vi.stubEnv('BLOB_STAGING_READ_WRITE_TOKEN', 'private-token');
  mocks.authorize.mockResolvedValue({ id: 'admin', role: 'ADMIN' });
  mocks.handle.mockImplementation(
    async (
      options: Parameters<typeof import('@vercel/blob/client').handleUpload>[0],
    ) => {
      if (options.body.type !== 'blob.generate-client-token')
        throw new Error('Wrong event');
      const policy = await options.onBeforeGenerateToken(
        options.body.payload.pathname,
        null,
        options.body.payload.multipart,
      );
      return { policy };
    },
  );
});
afterEach(() => vi.unstubAllEnvs());
it('issues narrowly scoped tokens with server-enforced type, size, expiry and no overwrite', async () => {
  const response = await POST(request());
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.policy).toMatchObject({
    maximumSizeInBytes: PRODUCT_IMAGE_LIMITS.maximumBytes,
    allowOverwrite: false,
    addRandomSuffix: false,
    allowedContentTypes: [...PRODUCT_IMAGE_LIMITS.allowedMimeTypes],
  });
  expect(result.policy.validUntil).toBeLessThanOrEqual(
    Date.now() + PRODUCT_IMAGE_LIMITS.uploadTokenLifetimeMs,
  );
  expect(response.headers.get('Cache-Control')).toBe('no-store');
});
it('rejects anonymous, STAFF, cross-origin, foreign paths and multipart bypasses', async () => {
  mocks.authorize.mockRejectedValueOnce(new AuthenticationRequiredError());
  expect((await POST(request())).status).toBe(401);
  mocks.authorize.mockRejectedValueOnce(new AuthorizationDeniedError());
  expect((await POST(request())).status).toBe(403);
  expect(mocks.handle).not.toHaveBeenCalled();
  expect(
    (await POST(request(undefined, false, 'https://evil.test'))).status,
  ).toBe(403);
  expect(
    (
      await POST(
        request('product-staging/another-admin/' + crypto.randomUUID()),
      )
    ).status,
  ).toBe(400);
  expect((await POST(request(undefined, true))).status).toBe(400);
});
