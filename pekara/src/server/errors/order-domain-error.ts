import type { ZodIssue } from 'zod';
import type {
  OrderConflictDetails,
  OrderErrorCode,
} from '../../types/order.ts';
export class OrderDomainError extends Error {
  readonly code: OrderErrorCode;
  readonly issues?: ZodIssue[];
  readonly details?: OrderConflictDetails;

  constructor(
    code: OrderErrorCode,
    message: string,
    issues?: ZodIssue[],
    details?: OrderConflictDetails,
  ) {
    super(message);
    this.name = 'OrderDomainError';
    this.code = code;
    this.issues = issues;
    this.details = details;
  }
}
