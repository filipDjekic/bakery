'use client';
import { useState } from 'react';
import type { UseFormClearErrors } from 'react-hook-form';
import type { CheckoutFormInput } from '@/validation/checkout';
import type { OrderConflictDetails, OrderErrorCode } from '@/types/order';
import { useCartStore } from '@/features/cart/store/cart-store';
export type CheckoutConflict = {
  code: OrderErrorCode;
  details: OrderConflictDetails;
} | null;
export function useCheckoutConflicts(
  clearErrors: UseFormClearErrors<CheckoutFormInput>,
) {
  const [conflict, setConflict] = useState<CheckoutConflict>(null);
  const updateItemPrice = useCartStore((state) => state.updateItemPrice);
  const removeItem = useCartStore((state) => state.removeItem);
  function resolveConflict(productId: string) {
    const remaining =
      conflict?.details.items.filter((item) => item.productId !== productId) ??
      [];
    setConflict(
      remaining.length && conflict
        ? { ...conflict, details: { items: remaining } }
        : null,
    );
    if (!remaining.length) clearErrors('root');
  }

  function acceptPrice(id: string, price: number) {
    if (updateItemPrice(id, price).ok) resolveConflict(id);
  }
  function remove(id: string) {
    removeItem(id);
    resolveConflict(id);
  }
  function acceptAll() {
    if (!conflict) return;
    const remaining = conflict.details.items.filter(
      (item) =>
        item.currentPriceMinor === undefined ||
        !updateItemPrice(item.productId, item.currentPriceMinor).ok,
    );
    setConflict(
      remaining.length ? { ...conflict, details: { items: remaining } } : null,
    );
    if (!remaining.length) clearErrors('root');
  }
  return { conflict, setConflict, acceptPrice, acceptAll, remove };
}
