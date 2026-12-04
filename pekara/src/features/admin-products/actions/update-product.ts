'use server';

import { revalidatePath, updateTag } from 'next/cache';

import { requireAdmin } from '../../../server/auth/authorization.ts';
import {
  productCacheTag,
  PUBLIC_CACHE_TAGS,
} from '../../../server/cache/tags.ts';
import { vercelBlobStorage } from '../../../server/images/blob-storage.ts';
import {
  deleteUnreferencedProductImage,
  replaceProductImage,
} from '../../../server/services/replace-product-image.ts';
import {
  assertProductImageUpdateVersion,
  updateProduct,
} from '../../../server/services/update-product.ts';
import { productMutationSchema } from '../../../validation/product.ts';
import { ProductDomainError } from '../../../server/services/product-mutation.ts';
import { productActionError } from './product-action-error.ts';
import type { ProductActionState } from './product-action-state.ts';
import { productValuesFromFormData } from './product-form-values.ts';
import { storeProductImage } from '../../../server/images/upload-product-image.ts';
import { productImageFile } from '../../../server/images/validate-product-image.ts';

export async function updateProductAction(
  _previous: ProductActionState,
  formData: FormData,
): Promise<ProductActionState> {
  try {
    await requireAdmin();
    const id = String(formData.get('id') ?? '');
    const expectedUpdatedAt = String(formData.get('expectedUpdatedAt') ?? '');
    const values = productValuesFromFormData(formData);
    const validation = productMutationSchema.safeParse(values);
    if (!validation.success)
      throw new ProductDomainError(
        'VALIDATION_ERROR',
        'Proverite podatke proizvoda.',
        validation.error.issues,
      );
    const file = productImageFile(formData);
    const removeImage = formData.get('removeImage') === 'on';
    if (file) await assertProductImageUpdateVersion(id, expectedUpdatedAt);
    const result = file
      ? await replaceProductImage({
          upload: () =>
            storeProductImage(file, { authorize: async () => undefined }),
          updateDatabase: async (image) => {
            const updated = await updateProduct(
              { ...values, id, expectedUpdatedAt, image },
              async () => undefined,
            );
            return { value: updated, oldPathname: updated.oldImagePathname };
          },
          storage: vercelBlobStorage,
        })
      : await updateProduct(
          {
            ...values,
            id,
            expectedUpdatedAt,
            ...(removeImage ? { image: null } : {}),
          },
          async () => undefined,
        );
    if (removeImage && !file && result.oldImagePathname)
      await deleteUnreferencedProductImage(
        result.oldImagePathname,
        vercelBlobStorage,
      );
    updateTag(PUBLIC_CACHE_TAGS.catalog);
    updateTag(productCacheTag(id));
    revalidatePath('/');
    revalidatePath('/proizvodi');
    revalidatePath(`/proizvodi/${result.slug}`);
    revalidatePath('/admin/products');
    revalidatePath(`/admin/products/${id}`);
    return { status: 'success', message: 'Proizvod je sačuvan.' };
  } catch (error) {
    return productActionError(error);
  }
}
