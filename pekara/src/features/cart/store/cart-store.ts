'use client';

import { create } from 'zustand';
import { toast } from '../../../lib/toast';
import { persist } from 'zustand/middleware';

import { CART_LIMITS } from '../../../config/limits.ts';
import type {
  CartActionResult,
  CartItem,
  CartState,
  PersistedCartState,
} from '../types.ts';
import {
  CART_STORAGE_KEY,
  CART_STORAGE_VERSION,
  cartStorage,
} from './cart-storage.ts';

import {
  isValidAddItem,
  isValidCartPrice,
  isValidCartItems,
  sameSaleUnit,
} from '../lib/cart-validation.ts';

const SUCCESS: CartActionResult = { ok: true };

function failure(
  reason: Extract<CartActionResult, { ok: false }>['reason'],
): CartActionResult {
  toast.warning(
    'Promena korpe nije moguća. Proverite proizvod i dozvoljenu količinu.',
  );
  return { ok: false, reason };
}

function totalQuantity(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.quantity, 0);
}

function validateQuantity(quantity: number): CartActionResult | undefined {
  if (!Number.isInteger(quantity) || quantity < CART_LIMITS.minItemQuantity) {
    return failure('INVALID_QUANTITY');
  }

  if (quantity > CART_LIMITS.maxItemQuantity) {
    return failure('ITEM_QUANTITY_LIMIT');
  }
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],

      addItem(item, quantity = 1) {
        if (!isValidAddItem(item)) {
          return failure('INVALID_ITEM');
        }

        const quantityFailure = validateQuantity(quantity);
        if (quantityFailure) {
          return quantityFailure;
        }

        const { items } = get();
        const existingItem = items.find(
          (cartItem) => cartItem.productId === item.productId,
        );
        if (existingItem && !sameSaleUnit(existingItem, item)) {
          toast.warning(
            'Jedinica prodaje je promenjena. Uklonite proizvod iz korpe i dodajte ga ponovo.',
          );
          return { ok: false, reason: 'INVALID_ITEM' };
        }
        const nextItemQuantity = (existingItem?.quantity ?? 0) + quantity;

        if (nextItemQuantity > CART_LIMITS.maxItemQuantity) {
          return failure('ITEM_QUANTITY_LIMIT');
        }

        if (!existingItem && items.length >= CART_LIMITS.maxDistinctItems) {
          return failure('DISTINCT_ITEM_LIMIT');
        }

        if (totalQuantity(items) + quantity > CART_LIMITS.maxTotalQuantity) {
          return failure('TOTAL_QUANTITY_LIMIT');
        }

        const nextItems = existingItem
          ? items.map((cartItem) =>
              cartItem.productId === item.productId
                ? {
                    ...cartItem,
                    ...item,
                    quantity: nextItemQuantity,
                  }
                : cartItem,
            )
          : [...items, { ...item, quantity, lineId: crypto.randomUUID() }];
        if (!isValidCartItems(nextItems)) return failure('INVALID_ITEM');
        set({ items: nextItems });

        toast.success(`${item.name} je dodat u korpu.`);
        return SUCCESS;
      },

      removeItem(productId) {
        const { items } = get();

        if (!items.some((item) => item.productId === productId)) {
          return failure('ITEM_NOT_FOUND');
        }

        set({ items: items.filter((item) => item.productId !== productId) });
        toast.info('Proizvod je uklonjen iz korpe.');
        return SUCCESS;
      },

      setQuantity(productId, quantity) {
        const quantityFailure = validateQuantity(quantity);
        if (quantityFailure) {
          return quantityFailure;
        }

        const { items } = get();
        const item = items.find((cartItem) => cartItem.productId === productId);

        if (!item) {
          return failure('ITEM_NOT_FOUND');
        }

        if (
          totalQuantity(items) - item.quantity + quantity >
          CART_LIMITS.maxTotalQuantity
        ) {
          return failure('TOTAL_QUANTITY_LIMIT');
        }

        const nextItems = items.map((cartItem) =>
          cartItem.productId === productId
            ? { ...cartItem, quantity }
            : cartItem,
        );
        if (!isValidCartItems(nextItems)) return failure('INVALID_ITEM');
        set({ items: nextItems });
        return SUCCESS;
      },

      increment(productId) {
        const item = get().items.find(
          (cartItem) => cartItem.productId === productId,
        );
        return item
          ? get().setQuantity(productId, item.quantity + 1)
          : failure('ITEM_NOT_FOUND');
      },

      decrement(productId) {
        const item = get().items.find(
          (cartItem) => cartItem.productId === productId,
        );
        return item
          ? get().setQuantity(productId, item.quantity - 1)
          : failure('ITEM_NOT_FOUND');
      },

      updateItemPrice(productId, displayPriceMinor) {
        if (!isValidCartPrice(displayPriceMinor)) {
          return failure('INVALID_ITEM');
        }
        const { items } = get();
        if (!items.some((item) => item.productId === productId)) {
          return failure('ITEM_NOT_FOUND');
        }
        const nextItems = items.map((item) =>
          item.productId === productId ? { ...item, displayPriceMinor } : item,
        );
        if (!isValidCartItems(nextItems)) return failure('INVALID_ITEM');
        set({ items: nextItems });
        return SUCCESS;
      },

      clear() {
        set({ items: [] });
        return SUCCESS;
      },
      consumeSubmitted(submitted) {
        set((state) => ({
          items: state.items.flatMap((item) => {
            const sent = submitted.find(
              (row) => row.productId === item.productId,
            );
            if (!sent) return [item];
            // An edited line is retained for review; never clear a newer cart.
            if (
              item.displayPriceMinor !== sent.displayPriceMinor ||
              item.lineId !== sent.lineId ||
              !sameSaleUnit(item, sent) ||
              item.quantity < sent.quantity
            )
              return [item];
            const quantity = item.quantity - sent.quantity;
            return quantity > 0 ? [{ ...item, quantity }] : [];
          }),
        }));
        return SUCCESS;
      },
    }),
    {
      name: CART_STORAGE_KEY,
      version: CART_STORAGE_VERSION,
      storage: cartStorage,
      partialize: (state): PersistedCartState => ({ items: state.items }),
    },
  ),
);
