import { isUniqueConstraintError } from '../database/constraint-error.ts';
import type { ZodIssue } from 'zod';

export type ProductErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'DUPLICATE_SLUG'
  | 'INACTIVE_CATEGORY'
  | 'IMAGE_REQUIRED'
  | 'CONFLICT';
// Version conflicts share the existing safe error mapping.

export class ProductDomainError extends Error {
  readonly code: ProductErrorCode;
  readonly issues?: ZodIssue[];

  constructor(code: ProductErrorCode, message: string, issues?: ZodIssue[]) {
    super(message);
    this.name = 'ProductDomainError';
    this.code = code;
    this.issues = issues;
  }
}

export function isProductSlugConflict(error: unknown): boolean {
  return isUniqueConstraintError(error, 'product_slug_key');
}
