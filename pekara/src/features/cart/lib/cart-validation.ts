import { CART_LIMITS } from '../../../config/limits.ts';
import type { AddCartItemInput, CartItem } from '../types.ts';

export function isValidCartPrice(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= Number.MAX_SAFE_INTEGER / CART_LIMITS.maxItemQuantity
  );
}

export function isValidAddItem(value: unknown): value is AddCartItemInput {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.productId === 'string' &&
    item.productId.length > 0 &&
    typeof item.name === 'string' &&
    item.name.length > 0 &&
    (item.unitLabel == null ||
      (typeof item.unitLabel === 'string' &&
        item.unitLabel.length > 0 &&
        item.unitLabel.length <= 40)) &&
    (item.imageUrl === null || typeof item.imageUrl === 'string') &&
    isValidCartPrice(item.displayPriceMinor)
  );
}

export function isValidCartItem(value: unknown): value is CartItem {
  return (
    isValidAddItem(value) &&
    'quantity' in value &&
    (!('lineId' in value) ||
      value.lineId === undefined ||
      (typeof value.lineId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          value.lineId,
        ))) &&
    typeof value.quantity === 'number' &&
    Number.isInteger(value.quantity) &&
    value.quantity >= CART_LIMITS.minItemQuantity &&
    value.quantity <= CART_LIMITS.maxItemQuantity
  );
}

export function isValidCartItems(value: unknown): value is CartItem[] {
  if (!Array.isArray(value) || value.length > CART_LIMITS.maxDistinctItems)
    return false;
  const ids = new Set<string>();
  let quantity = 0;
  let total = 0;
  for (const item of value) {
    if (!isValidCartItem(item) || ids.has(item.productId)) return false;
    ids.add(item.productId);
    quantity += item.quantity;
    total += item.displayPriceMinor * item.quantity;
    if (!Number.isSafeInteger(total)) return false;
  }
  return quantity <= CART_LIMITS.maxTotalQuantity;
}

export function sameSaleUnit(
  left: Pick<AddCartItemInput, 'unitLabel'>,
  right: Pick<AddCartItemInput, 'unitLabel'>,
) {
  return (left.unitLabel ?? 'komad') === (right.unitLabel ?? 'komad');
}
