import { ORDER_LIMITS } from '../../config/limits.ts';
import { calculateMoneyTotalMinor } from '../../lib/money.ts';
import type { CheckoutRequest } from '../../validation/checkout.ts';
import type {
  OrderConflictDetails,
  OrderItemSnapshot,
} from '../../types/order.ts';
import type { OrderProduct } from '../repositories/products.ts';
import { OrderDomainError } from '../errors/order-domain-error.ts';

/** Pure validation of products read under checkout's transaction/locks. */
export function prepareOrderItems(
  items: CheckoutRequest['items'],
  products: OrderProduct[],
) {
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );
  const snapshots: OrderItemSnapshot[] = [];
  const unavailableItems: OrderConflictDetails['items'] = [];
  const changedPriceItems: OrderConflictDetails['items'] = [];

  for (const item of items) {
    const product = productsById.get(item.productId);
    const unitChanged =
      product &&
      item.displayUnitLabel !== undefined &&
      (item.displayUnitLabel ?? 'komad') !== (product.unitLabel ?? 'komad');

    if (
      !product ||
      !product.isActive ||
      !product.isAvailable ||
      !product.categoryIsActive ||
      unitChanged
    ) {
      unavailableItems.push({
        productId: item.productId,
        productName: unitChanged
          ? `${product.name} — jedinica prodaje je promenjena; ponovo dodajte proizvod.`
          : (product?.name ?? null),
      });
      continue;
    }

    if (
      item.displayPriceMinor !== undefined &&
      item.displayPriceMinor !== product.priceMinor
    ) {
      changedPriceItems.push({
        productId: item.productId,
        productName: product.name,
        previousPriceMinor: item.displayPriceMinor,
        currentPriceMinor: product.priceMinor,
      });
      continue;
    }

    const subtotalMinor = product.priceMinor * item.quantity;
    snapshots.push({
      productId: product.id,
      productName: product.name,
      unitLabel: product.unitLabel,
      unitPriceMinor: product.priceMinor,
      quantity: item.quantity,
      subtotalMinor,
    });
  }

  if (unavailableItems.length > 0) {
    throw new OrderDomainError(
      'PRODUCT_UNAVAILABLE',
      'Jedan ili više proizvoda više nisu dostupni.',
      undefined,
      { items: [...unavailableItems, ...changedPriceItems] },
    );
  }
  if (changedPriceItems.length > 0) {
    throw new OrderDomainError(
      'PRICE_CHANGED',
      'Cena jednog ili više proizvoda je promenjena.',
      undefined,
      { items: changedPriceItems },
    );
  }

  let totalMinor: number;

  try {
    totalMinor = calculateMoneyTotalMinor(
      snapshots,
      ORDER_LIMITS.maximumTotalMinor,
    );
  } catch {
    throw new OrderDomainError(
      'CONFLICT',
      'Ukupan iznos porudžbine nije validan.',
    );
  }

  return { snapshots, totalMinor };
}
