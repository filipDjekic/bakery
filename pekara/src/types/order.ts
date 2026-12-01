export const PUBLIC_ORDER_STATUSES = [
  'NEW',
  'ACCEPTED',
  'IN_PREPARATION',
  'READY',
  'LATE',
  'COMPLETED',
  'CANCELLED',
] as const;
export type PublicOrderStatus = (typeof PUBLIC_ORDER_STATUSES)[number];

export type OrderConfirmationDto = {
  orderId: string;
  orderNumber: string;
  status: PublicOrderStatus;
  pickupAt: string;
  totalMinor: number;
  currencyCode: string;
};

export const ORDER_ERROR_CODES = [
  'VALIDATION_ERROR',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'NOT_FOUND',
  'CONFLICT',
  'PRODUCT_UNAVAILABLE',
  'PRICE_CHANGED',
  'INVALID_PICKUP_SLOT',
  'ORDERS_DISABLED',
  'IDEMPOTENCY_CONFLICT',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;
export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

export type PublicErrorResponse = {
  error: {
    code: OrderErrorCode;
    message: string;
    details?: OrderConflictDetails;
  };
  requestId: string;
};

export type OrderConflictItem = {
  productId: string;
  productName: string | null;
  previousPriceMinor?: number;
  currentPriceMinor?: number;
};

export type OrderConflictDetails = { items: OrderConflictItem[] };

export type OrderItemSnapshot = {
  productId: string;
  productName: string;
  unitLabel?: string | null;
  unitPriceMinor: number;
  quantity: number;
  subtotalMinor: number;
};
