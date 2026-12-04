import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { BlobStorage } from '../../src/server/images/blob-storage.ts';
import { storeProductImage } from '../../src/server/images/upload-product-image.ts';
import { ProductImageValidationError } from '../../src/server/images/validate-product-image.ts';
import {
  PRODUCT_IMAGE_LIMITS,
  PRODUCT_LIMITS,
} from '../../src/config/limits.ts';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function file(bytes: Uint8Array, type = 'image/png', name = '../../evil.svg') {
  return new File([Buffer.from(bytes)], name, { type });
}

test('uploads a valid image under a server-generated product pathname', async () => {
  let receivedPath = '';
  const storage: BlobStorage = {
    async upload(pathname, bytes, contentType) {
      receivedPath = pathname;
      assert.equal(contentType, 'image/webp');
      assert.equal(Buffer.from(bytes).toString('ascii', 8, 12), 'WEBP');
      return { pathname, url: `https://blob.example/${pathname}` };
    },
    async delete() {},
  };
  const result = await storeProductImage(file(png), {
    authorize: async () => ({ role: 'ADMIN' }),
    storage,
  });
  assert.match(receivedPath, /^products\/[0-9a-f-]+\.webp$/);
  assert.equal(receivedPath.includes('evil'), false);
  assert.equal(result.width, 1);
  assert.equal(result.height, 1);
});

test('rejects MIME spoofing, corrupt files and oversized images before storage', async () => {
  let calls = 0;
  const storage: BlobStorage = {
    async upload() {
      calls += 1;
      throw new Error('must not upload');
    },
    async delete() {},
  };
  const authorize = async () => ({ role: 'ADMIN' });
  await assert.rejects(
    () => storeProductImage(file(png, 'image/jpeg'), { authorize, storage }),
    ProductImageValidationError,
  );
  await assert.rejects(
    () =>
      storeProductImage(
        file(Uint8Array.of(0xff, 0xd8, 0xff, 0xd9), 'image/jpeg'),
        { authorize, storage },
      ),
    ProductImageValidationError,
  );
  await assert.rejects(
    () =>
      storeProductImage(file(new Uint8Array(3 * 1024 * 1024 + 1)), {
        authorize,
        storage,
      }),
    ProductImageValidationError,
  );
  assert.equal(calls, 0);
});

test('authorizes before reading or uploading and propagates storage failure', async () => {
  let uploads = 0;
  const storage: BlobStorage = {
    async upload() {
      uploads += 1;
      throw new Error('storage unavailable');
    },
    async delete() {},
  };
  await assert.rejects(
    () =>
      storeProductImage(file(png), {
        authorize: async () => {
          throw new Error('anonymous');
        },
        storage,
      }),
    /anonymous/,
  );
  assert.equal(uploads, 0);
  await assert.rejects(
    () =>
      storeProductImage(file(png), {
        authorize: async () => ({ role: 'ADMIN' }),
        storage,
      }),
    /storage unavailable/,
  );
  assert.equal(uploads, 1);
});

test('maximum image and bounded Unicode product fields fit the unchanged multipart action budget', async () => {
  const form = new FormData();
  form.set('image', file(new Uint8Array(PRODUCT_IMAGE_LIMITS.maximumBytes)));
  form.set('name', '🥐'.repeat(PRODUCT_LIMITS.name));
  form.set('description', '🥐'.repeat(PRODUCT_LIMITS.description));
  form.set('allergenInfo', '🥐'.repeat(500));
  form.set('categoryId', crypto.randomUUID());
  form.set('id', crypto.randomUUID());
  form.set('expectedUpdatedAt', new Date().toISOString());
  form.set('priceRsd', '21474836,47');
  form.set('unitLabel', 'kilogram');
  form.set('sortOrder', '-1000000');
  form.set('isActive', 'on');
  form.set('isAvailable', 'on');
  const request = new Request('http://localhost:3000/admin/products/new', {
    method: 'POST',
    body: form,
  });
  assert.match(request.headers.get('content-type')!, /^multipart\/form-data;/);
  const bytes = (await request.arrayBuffer()).byteLength;
  // Allow an additional generous 64 KiB for React's action serialization.
  assert.ok(bytes + 64 * 1024 < 4 * 1024 * 1024);
  assert.ok(bytes + 64 * 1024 < 4_500_000);
});
