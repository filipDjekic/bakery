'use client';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { useRouter } from 'next/navigation';
import type { UseFormClearErrors, UseFormSetError } from 'react-hook-form';
import type {
  CheckoutFormInput,
  CheckoutFormValues,
} from '@/validation/checkout';
import type { CartItem } from '@/features/cart/types';
import { useCartStore } from '@/features/cart/store/cart-store';
import { toast } from '@/lib/toast';
import {
  createPendingSubmissionStore,
  type PendingSubmission,
} from '../lib/pending-submission';
import { createCheckoutIdempotency } from '../lib/idempotency-storage';
import {
  createDraftSignature,
  CreateOrderApiError,
  createOrderRequest,
} from '../api/create-order';
import type { CheckoutConflict } from './use-checkout-conflicts';
const orderErrorMessages: Partial<Record<CreateOrderApiError['code'], string>> =
  {
    VALIDATION_ERROR: 'Proverite unesene podatke i pokušajte ponovo.',
    PRODUCT_UNAVAILABLE:
      'Jedan ili više proizvoda više nisu dostupni. Vratite se u korpu.',
    PRICE_CHANGED:
      'Cena jednog ili više proizvoda je promenjena. Osvežite korpu pre ponovnog slanja.',
    INVALID_PICKUP_SLOT:
      'Izabrani termin više nije dostupan. Izaberite novi termin.',
    ORDERS_DISABLED: 'Pekara trenutno ne prima nove porudžbine.',
    IDEMPOTENCY_CONFLICT:
      'Podaci su promenjeni tokom ponovnog slanja. Pokušajte još jednom.',
    RATE_LIMITED: 'Previše pokušaja. Sačekajte pre ponovnog slanja.',
    INTERNAL_ERROR:
      'Porudžbinu trenutno nije moguće poslati. Pokušajte ponovo.',
  };

export function useCheckoutSubmission({
  items,
  submittingRef,
  loadSlots,
  clearErrors,
  setError,
  setConflict,
  setSubmitMessage,
}: {
  items: CartItem[];
  submittingRef: RefObject<boolean>;
  loadSlots: (date: string) => Promise<void>;
  clearErrors: UseFormClearErrors<CheckoutFormInput>;
  setError: UseFormSetError<CheckoutFormInput>;
  setConflict: (conflict: CheckoutConflict) => void;
  setSubmitMessage: (message: string) => void;
}) {
  const router = useRouter();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [idempotency] = useState(createCheckoutIdempotency);
  const [pendingStore] = useState(createPendingSubmissionStore);
  const pendingSubmission = useSyncExternalStore(
    pendingStore.subscribe,
    pendingStore.getSnapshot,
    pendingStore.getServerSnapshot,
  );
  const setPendingSubmission = pendingStore.set;
  const [confirmedOrderId, setConfirmedOrderId] = useState<string | null>(null);
  const [checkingSubmission, setCheckingSubmission] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const consumeSubmitted = useCartStore((state) => state.consumeSubmitted);
  useEffect(() => {
    if (!retryUntil) return;
    const timer = window.setTimeout(
      () => setRetryUntil(0),
      Math.max(0, retryUntil - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [retryUntil]);

  async function submitOrder(values: CheckoutFormValues) {
    if (submittingRef.current || pendingSubmission || retryUntil > 0) return;
    submittingRef.current = true;
    setSubmitMessage('');
    clearErrors('root');
    const submittedItems = items.map((item) => ({ ...item }));
    try {
      const draft = {
        customerName: values.customerName,
        customerPhone: values.customerPhone,
        customerEmail: values.customerEmail,
        note: values.note,
        pickupAt: values.pickupAt,
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          displayPriceMinor: item.displayPriceMinor,
          displayUnitLabel: item.unitLabel ?? null,
        })),
      };
      const signature = await createDraftSignature(draft);
      if (!mounted.current) return;
      const idempotencyKey = idempotency.keyFor(signature);

      const submission: PendingSubmission = {
        request: { idempotencyKey, ...draft },
        items: submittedItems,
        pickupDate: values.pickupDate,
      };
      setPendingSubmission(submission);
      await sendSubmission(submission);
    } catch (error) {
      showSubmissionError(error);
    } finally {
      submittingRef.current = false;
    }
  }

  function showSubmissionError(error: unknown) {
    if (!mounted.current) return;
    const message =
      error instanceof CreateOrderApiError
        ? (orderErrorMessages[error.code] ?? error.message)
        : 'Mrežna greška. Proverite vezu i proverite poslatu porudžbinu.';
    setError('root', { message });
    toast.error(message);
    setSubmitMessage('Korpa je sačuvana.');
  }

  async function sendSubmission(submission: PendingSubmission) {
    try {
      const confirmation = await createOrderRequest(submission.request);
      // A remounted checkout owns recovery. An old response must not consume
      // its cart or clear the new instance's durable pending request.
      if (!mounted.current) return;
      idempotency.complete(submission.request.idempotencyKey);
      setPendingSubmission(null);
      consumeSubmitted(submission.items);
      setConfirmedOrderId(confirmation.orderId);
      toast.success('Porudžbina je uspešno kreirana.');
      try {
        router.push(`/porudzbina/${confirmation.orderId}`);
      } catch {
        /* A status link remains available if navigation fails. */
      }
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof CreateOrderApiError) {
        if (error.code !== 'INTERNAL_ERROR' && error.code !== 'RATE_LIMITED') {
          setPendingSubmission(null);
        }
        if (
          error.code === 'INVALID_PICKUP_SLOT' ||
          error.code === 'ORDERS_DISABLED'
        )
          await loadSlots(submission.pickupDate);
        if (error.code === 'RATE_LIMITED')
          setRetryUntil(
            Date.now() + Math.min(3600, error.retryAfterSeconds ?? 60) * 1000,
          );
        if (
          (error.code === 'PRICE_CHANGED' ||
            error.code === 'PRODUCT_UNAVAILABLE') &&
          error.details
        )
          setConflict({ code: error.code, details: error.details });
      }
      showSubmissionError(error);
    }
  }

  async function retrySubmission() {
    if (!pendingSubmission || submittingRef.current || retryUntil > 0) return;
    submittingRef.current = true;
    clearErrors('root');
    setCheckingSubmission(true);
    try {
      await sendSubmission(pendingSubmission);
    } finally {
      submittingRef.current = false;
      setCheckingSubmission(false);
    }
  }

  return {
    pendingSubmission,
    confirmedOrderId,
    checkingSubmission,
    retryUntil,
    submitOrder,
    retrySubmission,
  };
}
