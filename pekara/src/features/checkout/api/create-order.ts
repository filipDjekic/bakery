import type {
  CreateOrderErrorResponse,
  CreateOrderRequest,
  CreateOrderResponse,
} from '../types';
import {
  orderConfirmationSchema,
  orderErrorResponseSchema,
} from '@/validation/checkout-responses';

export class CreateOrderApiError extends Error {
  readonly code: CreateOrderErrorResponse['error']['code'];
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;
  readonly details?: CreateOrderErrorResponse['error']['details'];

  constructor(
    code: CreateOrderErrorResponse['error']['code'],
    message: string,
    requestId?: string,
    retryAfterSeconds?: number,
    details?: CreateOrderErrorResponse['error']['details'],
  ) {
    super(message);
    this.name = 'CreateOrderApiError';
    this.code = code;
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
    this.details = details;
  }
}

export async function createOrderRequest(
  request: CreateOrderRequest,
): Promise<CreateOrderResponse> {
  const response = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(20_000),
  });
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const retryAfter = response.headers.get('Retry-After');
    const seconds = retryAfter ? Number(retryAfter) : NaN;
    const parsedDate = retryAfter ? Date.parse(retryAfter) : NaN;
    const retrySeconds = Number.isFinite(seconds)
      ? Math.max(1, seconds)
      : Number.isFinite(parsedDate)
        ? Math.max(1, Math.ceil((parsedDate - Date.now()) / 1000))
        : undefined;
    if (response.status === 429)
      throw new CreateOrderApiError(
        'RATE_LIMITED',
        'Previše pokušaja. Sačekajte pre ponovnog slanja.',
        undefined,
        retrySeconds ?? 60,
      );
    const parsed = orderErrorResponseSchema.safeParse(body);
    // A server/proxy failure may follow a committed order. Keep recovery alive.
    if (response.status < 500 && parsed.success) {
      throw new CreateOrderApiError(
        parsed.data.error.code,
        parsed.data.error.message,
        parsed.data.requestId,
        retrySeconds,
        parsed.data.error.details,
      );
    }

    throw new CreateOrderApiError(
      'INTERNAL_ERROR',
      'Server je vratio neočekivan odgovor.',
    );
  }

  const parsed = orderConfirmationSchema.safeParse(body);
  if (!parsed.success) {
    throw new CreateOrderApiError(
      'INTERNAL_ERROR',
      'Server je vratio neočekivan odgovor.',
    );
  }

  return parsed.data;
}

export async function createDraftSignature(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
