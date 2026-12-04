'use server';

import { invalidateProductLists } from '../../../server/cache/invalidate-catalog.ts';
import { redirect } from 'next/navigation';
import { setSuccessFlash } from '../../../server/http/flash-toast.ts';
import { productMutationSchema } from '../../../validation/product.ts';
import { ProductDomainError } from '../../../server/services/product-mutation.ts';

import { requireAdmin } from '../../../server/auth/authorization.ts';
import { vercelBlobStorage } from '../../../server/images/blob-storage.ts';
import { createProduct } from '../../../server/services/create-product.ts';
import { productActionError } from './product-action-error.ts';
import type { ProductActionState } from './product-action-state.ts';
import { productValuesFromFormData } from './product-form-values.ts';
import { storeProductImage } from '../../../server/images/upload-product-image.ts';
import { productImageFile } from '../../../server/images/validate-product-image.ts';

export async function createProductAction(
  _previous: ProductActionState,
  formData: FormData,
): Promise<ProductActionState> {
  try {
    await requireAdmin();
    const values = productValuesFromFormData(formData);
    const validation = productMutationSchema.safeParse(values);
    if (!validation.success)
      throw new ProductDomainError(
        'VALIDATION_ERROR',
        'Proverite podatke proizvoda.',
        validation.error.issues,
      );
    const file = productImageFile(formData);
    if (validation.data.isActive && !file)
      throw new ProductDomainError(
        'IMAGE_REQUIRED',
        'Aktivan proizvod mora imati sliku.',
      );
    const image = file
      ? await storeProductImage(file, { authorize: async () => undefined })
      : null;
    await createProduct(
      { ...values, image },
      { authorize: async () => undefined, storage: vercelBlobStorage },
    );
    invalidateProductLists();
    await setSuccessFlash('Proizvod je uspešno kreiran.');
  } catch (error) {
    return productActionError(error);
  }
  redirect('/admin/products');
}
