import { fieldErrors } from '../../../lib/field-errors.ts';
import { AppError } from '../../../server/errors/app-error.ts';
import { safeActionFailure } from '../../../server/errors/safe-action-result.ts';
import { ProductImageValidationError } from '../../../server/images/validate-product-image.ts';
import { ProductDomainError } from '../../../server/services/product-mutation.ts';
import {
  AuthenticationRequiredError,
  AuthorizationDeniedError,
} from '../../../server/auth/authorization.ts';
import { ProductImageStorageError } from '../../../server/images/blob-storage.ts';
import type { ProductActionState } from './product-action-state.ts';

export function productActionError(error: unknown): ProductActionState {
  const result = safeActionFailure(error, (cause) => {
    if (cause instanceof AuthenticationRequiredError)
      return new AppError({ code: 'AUTHENTICATION_REQUIRED' });
    if (cause instanceof AuthorizationDeniedError)
      return new AppError({ code: 'AUTHORIZATION_DENIED' });
    if (cause instanceof ProductImageValidationError)
      return new AppError({
        code: 'VALIDATION_ERROR',
        safeMessage: cause.message,
        cause,
      });
    if (cause instanceof ProductDomainError) {
      const code =
        cause.code === 'NOT_FOUND'
          ? 'NOT_FOUND'
          : cause.code === 'DUPLICATE_SLUG'
            ? 'DUPLICATE_RESOURCE'
            : cause.code === 'VALIDATION_ERROR'
              ? 'VALIDATION_ERROR'
              : 'CONFLICT';
      return new AppError({ code, safeMessage: cause.message, cause });
    }
    return null;
  });
  if (result.ok) throw new Error('Expected safe action failure.');
  if (
    !(error instanceof ProductImageStorageError) &&
    ['INTERNAL_ERROR', 'DATABASE_ERROR'].includes(result.error.code)
  )
    console.error('Product mutation failed.', {
      code: result.error.code,
      errorType: error instanceof Error ? error.name : 'Unknown',
    });
  return {
    status: 'error',
    message: result.error.message,
    fieldErrors:
      error instanceof ProductDomainError
        ? {
            ...fieldErrors(error.issues),
            ...(error.code === 'DUPLICATE_SLUG'
              ? { slug: error.message }
              : error.code === 'IMAGE_REQUIRED'
                ? { image: error.message }
                : error.code === 'INACTIVE_CATEGORY'
                  ? { categoryId: error.message }
                  : {}),
          }
        : error instanceof ProductImageValidationError ||
            error instanceof ProductImageStorageError
          ? { image: error.message }
          : {},
  };
}
