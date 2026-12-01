'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { buttonVariants } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { SectionDescription, SectionTitle } from '@/components/ui/typography';
import { useCartHydration } from '@/features/cart/hooks/use-cart-hydration';
import { useCartStore } from '@/features/cart/store/cart-store';
import type { PickupAvailability } from '@/server/services/pickup-slots';
import {
  checkoutFormSchema,
  type CheckoutFormInput,
  type CheckoutFormValues,
} from '@/validation/checkout';
import { usePickupAvailability } from '../hooks/use-pickup-availability';
import { useCheckoutSubmission } from '../hooks/use-checkout-submission';
import { useCheckoutConflicts } from '../hooks/use-checkout-conflicts';
import { CheckoutContactFields } from './checkout-contact-fields';
import { CheckoutRecovery } from './checkout-recovery';
import { CheckoutCartSummary } from './checkout-cart-summary';
import { CheckoutConflicts } from './checkout-conflicts';
import { CheckoutSubmitButton } from './checkout-submit-button';
import { PickupSelector } from './pickup-selector';
export function CheckoutForm({
  pickupAvailability,
}: {
  pickupAvailability: PickupAvailability;
}) {
  const items = useCartStore((state) => state.items);
  const hasHydrated = useCartHydration();
  const submittingRef = useRef(false);
  const submitErrorRef = useRef<HTMLParagraphElement>(null);
  const [submitMessage, setSubmitMessage] = useState('');
  const {
    register,
    handleSubmit,
    setValue,
    clearErrors,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutFormInput, unknown, CheckoutFormValues>({
    resolver: zodResolver(checkoutFormSchema),
    defaultValues: {
      customerName: '',
      customerPhone: '',
      customerEmail: '',
      note: '',
      pickupDate: '',
      pickupAt: '',
    },
  });
  const conflicts = useCheckoutConflicts(clearErrors);
  const { conflict } = conflicts;
  const {
    availability,
    slots,
    selectedDate,
    selectedTime,
    isLoadingSlots,
    slotLoadError,
    loadSlots,
    selectTime,
  } = usePickupAvailability({
    pickupAvailability,
    setValue,
    clearErrors,
    submittingRef,
    setSubmitMessage,
  });
  const {
    pendingSubmission,
    confirmedOrderId,
    checkingSubmission,
    retryUntil,
    submitOrder,
    retrySubmission,
  } = useCheckoutSubmission({
    items,
    submittingRef,
    loadSlots,
    clearErrors,
    setError,
    setConflict: conflicts.setConflict,
    setSubmitMessage,
  });
  useEffect(() => {
    if (errors.root?.message) submitErrorRef.current?.focus();
  }, [errors.root?.message]);
  if (!hasHydrated) {
    return (
      <div role="status" aria-busy="true" className="animate-pulse">
        <span className="sr-only">Učitavanje checkout-a</span>
        <div className="border-border bg-surface-muted h-72 rounded-xl border" />
      </div>
    );
  }

  if (confirmedOrderId)
    return (
      <div role="status">
        <p>Porudžbina je uspešno kreirana.</p>
        <Link href={`/porudzbina/${confirmedOrderId}`}>Prati porudžbinu</Link>
      </div>
    );

  if (items.length === 0 && !pendingSubmission) {
    return (
      <div
        className={cardVariants({
          variant: 'muted',
          className: 'px-6 py-12 text-center sm:px-10',
        })}
      >
        <SectionTitle className="text-xl">Korpa je prazna</SectionTitle>
        <SectionDescription className="mx-auto mt-3 max-w-lg">
          Dodajte bar jedan proizvod pre nego što nastavite sa poručivanjem.
        </SectionDescription>
        <Link
          href="/proizvodi"
          className={buttonVariants({ className: 'mt-6' })}
        >
          Pogledaj proizvode
        </Link>
      </div>
    );
  }

  const dateRegistration = register('pickupDate');
  const timeRegistration = register('pickupAt');

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
      {pendingSubmission ? (
        <CheckoutRecovery
          retryUntil={retryUntil}
          checkingSubmission={checkingSubmission}
          isSubmitting={isSubmitting}
          retrySubmission={retrySubmission}
        />
      ) : null}
      <form
        noValidate
        onSubmit={(event) => {
          void handleSubmit(submitOrder)(event);
        }}
        className="min-w-0 space-y-6"
      >
        <CheckoutContactFields register={register} errors={errors} />

        <PickupSelector
          availability={availability}
          dateRegistration={dateRegistration}
          timeRegistration={timeRegistration}
          dateError={errors.pickupDate}
          timeError={errors.pickupAt}
          slots={slots}
          selectedDate={selectedDate}
          selectedTime={selectedTime}
          isLoading={isLoadingSlots}
          loadError={slotLoadError}
          onDateChange={(date) => {
            if (!submittingRef.current) void loadSlots(date);
          }}
          onTimeChange={selectTime}
        />

        <div className="lg:hidden">
          <CheckoutCartSummary items={items} collapsible />
        </div>

        {conflict ? (
          <CheckoutConflicts
            code={conflict.code}
            details={conflict.details}
            cartNames={
              new Map(items.map((item) => [item.productId, item.name]))
            }
            onAcceptAll={conflicts.acceptAll}
            onAcceptPrice={conflicts.acceptPrice}
            onRemove={conflicts.remove}
          />
        ) : null}

        {errors.root?.message ? (
          <p
            ref={submitErrorRef}
            role="alert"
            tabIndex={-1}
            className="mt-5 text-sm text-red-700 focus:outline-none"
          >
            {errors.root.message}
          </p>
        ) : null}
        <p role="status" aria-live="polite" className="mt-5 min-h-6 text-sm">
          {submitMessage}
        </p>

        <p className="text-muted text-sm">
          Plaćanje je prilikom preuzimanja u pekari.
        </p>
        <CheckoutSubmitButton
          disabled={
            Boolean(pendingSubmission) ||
            Boolean(conflict?.details.items.length) ||
            isSubmitting ||
            isLoadingSlots ||
            slots.length === 0 ||
            !selectedTime ||
            !availability.orderAcceptingEnabled ||
            retryUntil > 0
          }
          isSubmitting={isSubmitting}
        />
      </form>

      <div className="hidden lg:block">
        <CheckoutCartSummary items={items} />
      </div>
    </div>
  );
}
