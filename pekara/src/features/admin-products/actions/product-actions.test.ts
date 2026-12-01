import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  stage: vi.fn(),
  cleanup: vi.fn(),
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
}));
vi.mock('../../../server/images/staged-product-image.ts', () => ({
  storeStagedProductImage: mocks.stage,
  deleteStagedImage: mocks.cleanup,
}));
vi.mock('../../../server/images/blob-storage.ts', () => ({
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
const image = {
  url: 'https://example.test/products/new.webp',
  pathname: 'products/new.webp',
  width: 1200,
  height: 800,
};
const staged = `product-staging/admin/${crypto.randomUUID()}`;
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
    stagedImage: staged,
  }))
    form.set(name, value);
  return form;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue({ id: 'admin' });
  mocks.stage.mockResolvedValue(image);
  mocks.cleanup.mockResolvedValue(undefined);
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
  expect(mocks.cleanup).toHaveBeenCalledWith(staged, 'admin');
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
  expect(mocks.stage).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.cleanup).not.toHaveBeenCalled();
});
it('cleans staging after validation and decode failures with field-level errors', async () => {
  const invalid = data();
  invalid.set('categoryId', 'bad');
  expect(
    (await createProductAction({ status: 'idle' }, invalid)).fieldErrors
      ?.categoryId,
  ).toBeTruthy();
  expect(mocks.stage).not.toHaveBeenCalled();
  mocks.stage.mockRejectedValueOnce(
    new ProductImageValidationError('Oštećena slika'),
  );
  expect(
    (await createProductAction({ status: 'idle' }, data())).fieldErrors?.image,
  ).toBe('Oštećena slika');
  expect(mocks.cleanup).toHaveBeenCalledTimes(2);
});
it('retains existing images when database replacement fails and cleans the new image', async () => {
  mocks.update.mockRejectedValueOnce(
    new ProductDomainError('CONFLICT', 'Osvežite podatke.'),
  );
  expect((await updateProductAction({ status: 'idle' }, data())).status).toBe(
    'error',
  );
  expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(image.pathname);
  expect(mocks.cleanup).toHaveBeenCalledWith(staged, 'admin');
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
