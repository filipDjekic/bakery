import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  upload: vi.fn(),
  version: vi.fn(),
  referenced: vi.fn(),
  remove: vi.fn(),
  tag: vi.fn(),
  path: vi.fn(),
  flash: vi.fn(),
}));
vi.mock('../../../server/auth/authorization.ts', async (original) => ({
  ...(await original<typeof import('../../../server/auth/authorization.ts')>()),
  requireAdmin: mocks.authorize,
}));
vi.mock('../../../server/services/create-product.ts', () => ({
  createProduct: mocks.create,
}));
vi.mock('../../../server/services/update-product.ts', () => ({
  updateProduct: mocks.update,
  assertProductImageUpdateVersion: mocks.version,
}));
vi.mock('../../../server/images/upload-product-image.ts', () => ({
  storeProductImage: mocks.upload,
}));
vi.mock('../../../prisma/db.ts', () => ({
  db: {
    orm: {
      public: {
        Product: {
          select: () => ({ where: () => ({ first: mocks.referenced }) }),
        },
      },
    },
  },
}));
vi.mock('../../../server/images/blob-storage.ts', async (original) => ({
  ...(await original<
    typeof import('../../../server/images/blob-storage.ts')
  >()),
  vercelBlobStorage: { delete: mocks.remove },
}));
vi.mock('../../../server/http/flash-toast.ts', () => ({
  setSuccessFlash: mocks.flash,
}));
vi.mock('next/cache', () => ({
  updateTag: mocks.tag,
  revalidatePath: mocks.path,
}));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
import { createProductAction } from './create-product';
import { updateProductAction } from './update-product';
import {
  AuthenticationRequiredError,
  AuthorizationDeniedError,
} from '../../../server/auth/authorization';
import { ProductDomainError } from '../../../server/services/product-mutation';
import { ProductImageValidationError } from '../../../server/images/validate-product-image';
import { ProductImageStorageError } from '../../../server/images/blob-storage';
const image = {
  url: 'https://example.test/products/new.webp',
  pathname: 'products/new.webp',
  width: 1200,
  height: 800,
};
function data() {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    id: '11111111-1111-4111-8111-111111111111',
    expectedUpdatedAt: new Date().toISOString(),
    name: 'Ђеврек',
    description: 'Opis',
    categoryId: '11111111-1111-4111-8111-111111111112',
    priceRsd: '0,29',
    sortOrder: '1',
    isActive: 'on',
    isAvailable: 'on',
  }))
    form.set(name, value);
  form.set('image', new File(['image'], 'test.png', { type: 'image/png' }));
  return form;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue({ id: 'admin' });
  mocks.upload.mockResolvedValue(image);
  mocks.referenced.mockResolvedValue(null);
  mocks.version.mockResolvedValue(undefined);
  mocks.remove.mockResolvedValue(undefined);
  mocks.create.mockResolvedValue({ id: 'product', slug: 'djevrek' });
  mocks.update.mockResolvedValue({
    id: 'product',
    slug: 'djevrek',
    oldImagePathname: 'products/old.webp',
  });
});
it('creates using exact minor units, invalidates public cache and redirects with success feedback', async () => {
  await expect(createProductAction({ status: 'idle' }, data())).rejects.toThrow(
    'redirect:/admin/products',
  );
  expect(mocks.create.mock.calls[0]![0]).toMatchObject({
    priceMinor: 29,
    image,
    unitLabel: 'komad',
  });
  expect(mocks.tag).toHaveBeenCalled();
  expect(mocks.path).toHaveBeenCalledWith('/proizvodi');
  expect(mocks.flash).toHaveBeenCalled();
  expect(mocks.upload.mock.calls[0]![0]).toBeInstanceOf(File);
  expect(mocks.remove).not.toHaveBeenCalled();
});
it('rejects anonymous and STAFF before any upload or mutation', async () => {
  for (const error of [
    new AuthenticationRequiredError(),
    new AuthorizationDeniedError(),
  ]) {
    mocks.authorize.mockRejectedValueOnce(error);
    expect((await createProductAction({ status: 'idle' }, data())).status).toBe(
      'error',
    );
  }
  expect(mocks.upload).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
});
it('validates product fields before uploading and reports decode failures on the image field', async () => {
  const invalid = data();
  invalid.set('categoryId', 'bad');
  expect(
    (await createProductAction({ status: 'idle' }, invalid)).fieldErrors
      ?.categoryId,
  ).toBeTruthy();
  expect(mocks.upload).not.toHaveBeenCalled();
  mocks.upload.mockRejectedValueOnce(
    new ProductImageValidationError('Oštećena slika'),
  );
  expect(
    (await createProductAction({ status: 'idle' }, data())).fieldErrors?.image,
  ).toBe('Oštećena slika');
  expect(mocks.create).not.toHaveBeenCalled();
});
it('retains existing images when database replacement fails and cleans the new image', async () => {
  mocks.update.mockRejectedValueOnce(
    new ProductDomainError('CONFLICT', 'Osvežite podatke.'),
  );
  expect((await updateProductAction({ status: 'idle' }, data())).status).toBe(
    'error',
  );
  expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(image.pathname);
});

it('checks product fields and the expected version before replacement upload', async () => {
  const invalid = data();
  invalid.set('priceRsd', 'bad');
  expect(
    (await updateProductAction({ status: 'idle' }, invalid)).fieldErrors
      ?.priceMinor,
  ).toBeTruthy();
  expect(mocks.upload).not.toHaveBeenCalled();
  mocks.version.mockRejectedValueOnce(
    new ProductDomainError('CONFLICT', 'Osvežite podatke.'),
  );
  expect((await updateProductAction({ status: 'idle' }, data())).message).toBe(
    'Osvežite podatke.',
  );
  expect(mocks.upload).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
});

it('preserves existing image references and ignores arbitrary permanent references on metadata-only edits', async () => {
  const form = data();
  form.delete('image');
  form.set('imageUrl', 'https://attacker.test/image.png');
  form.set('imagePathname', 'products/other.webp');
  expect((await updateProductAction({ status: 'idle' }, form)).status).toBe(
    'success',
  );
  const input = mocks.update.mock.calls[0]![0];
  expect(input).not.toHaveProperty('image');
  expect(input).not.toHaveProperty('imageUrl');
  expect(input).not.toHaveProperty('imagePathname');
  expect(mocks.upload).not.toHaveBeenCalled();
  expect(mocks.remove).not.toHaveBeenCalled();
});

it('removes images only after persistence and retains shared references', async () => {
  const form = data();
  form.delete('image');
  form.delete('isActive');
  form.set('removeImage', 'on');
  expect((await updateProductAction({ status: 'idle' }, form)).status).toBe(
    'success',
  );
  expect(mocks.update.mock.calls[0]![0]).toHaveProperty('image', null);
  expect(mocks.update.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.remove.mock.invocationCallOrder[0]!,
  );
  mocks.remove.mockClear();
  mocks.referenced.mockResolvedValueOnce({ id: 'another-product' });
  await updateProductAction({ status: 'idle' }, form);
  expect(mocks.remove).not.toHaveBeenCalled();
});

it('does not delete the old image on failed removal and tolerates failed cleanup after replacement', async () => {
  const form = data();
  form.delete('image');
  form.set('removeImage', 'on');
  mocks.update.mockRejectedValueOnce(
    new ProductDomainError(
      'IMAGE_REQUIRED',
      'Aktivan proizvod mora imati sliku.',
    ),
  );
  expect(
    (await updateProductAction({ status: 'idle' }, form)).fieldErrors?.image,
  ).toBeTruthy();
  expect(mocks.remove).not.toHaveBeenCalled();
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mocks.remove.mockRejectedValueOnce(new Error('provider secret response'));
  expect((await updateProductAction({ status: 'idle' }, data())).status).toBe(
    'success',
  );
  expect(log).toHaveBeenCalledWith(expect.stringContaining('orphan'), {
    pathname: 'products/old.webp',
  });
  expect(JSON.stringify(log.mock.calls)).not.toContain(
    'provider secret response',
  );
  log.mockRestore();
});

it('rejects URL values passed as image files and missing images on active creation', async () => {
  const form = data();
  form.set('image', 'https://attacker.test/image.png');
  expect(
    (await createProductAction({ status: 'idle' }, form)).fieldErrors?.image,
  ).toBeTruthy();
  form.delete('image');
  expect(
    (await createProductAction({ status: 'idle' }, form)).fieldErrors?.image,
  ).toBeTruthy();
  expect(mocks.upload).not.toHaveBeenCalled();
});
it('returns controlled image errors for disabled, misconfigured and failed uploads', async () => {
  for (const message of [
    'Otpremanje slika trenutno nije dostupno.',
    'Otpremanje slike nije uspelo. Pokušajte ponovo.',
  ]) {
    mocks.upload.mockRejectedValueOnce(new ProductImageStorageError(message));
    expect(await createProductAction({ status: 'idle' }, data())).toMatchObject(
      { status: 'error', message, fieldErrors: { image: message } },
    );
  }
  expect(mocks.create).not.toHaveBeenCalled();
});
it('deletes the old image only after successful replacement', async () => {
  expect((await updateProductAction({ status: 'idle' }, data())).status).toBe(
    'success',
  );
  expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('products/old.webp');
  expect(mocks.update.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.remove.mock.invocationCallOrder[0]!,
  );
});
