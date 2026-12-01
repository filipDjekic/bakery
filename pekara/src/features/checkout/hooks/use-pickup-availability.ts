'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { UseFormClearErrors, UseFormSetValue } from 'react-hook-form';
import type { CheckoutFormInput } from '@/validation/checkout';
import type {
  PickupAvailability,
  PickupSlot,
} from '@/server/services/pickup-slots';
import {
  pickupAvailabilitySchema,
  pickupSlotsResponseSchema,
} from '@/validation/checkout-responses';

export function usePickupAvailability({
  pickupAvailability,
  setValue,
  clearErrors,
  submittingRef,
  setSubmitMessage,
}: {
  pickupAvailability: PickupAvailability;
  setValue: UseFormSetValue<CheckoutFormInput>;
  clearErrors: UseFormClearErrors<CheckoutFormInput>;
  submittingRef: RefObject<boolean>;
  setSubmitMessage: (message: string) => void;
}) {
  const requestController = useRef<AbortController | null>(null);
  const [availability, setAvailability] = useState(pickupAvailability);
  const [slots, setSlots] = useState<PickupSlot[]>([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [slotLoadError, setSlotLoadError] = useState<string | null>(null);

  useEffect(
    () => () => {
      requestController.current?.abort();
      requestController.current = null;
    },
    [],
  );
  const loadSlots = useCallback(
    async (date: string, preserveTime = '') => {
      requestController.current?.abort();
      setSelectedDate(date);
      setSelectedTime('');
      setValue('pickupDate', date, { shouldValidate: true });
      setValue('pickupAt', '');
      clearErrors('pickupAt');
      setSubmitMessage('');
      setSlots([]);
      setSlotLoadError(null);

      const controller = new AbortController();
      requestController.current = controller;
      setIsLoadingSlots(true);

      try {
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10_000),
        ]);
        const [availabilityResponse, response] = await Promise.all([
          fetch('/api/pickup-availability', { signal, cache: 'no-store' }),
          date
            ? fetch(`/api/pickup-slots?date=${encodeURIComponent(date)}`, {
                signal,
                cache: 'no-store',
              })
            : Promise.resolve(null),
        ]);
        const availabilityResult = pickupAvailabilitySchema.safeParse(
          await availabilityResponse.json(),
        );
        if (!availabilityResponse.ok || !availabilityResult.success)
          throw new Error('Invalid availability');
        if (requestController.current !== controller) return;
        const fresh = availabilityResult.data;
        setAvailability(fresh);
        if (!date || !response) return;
        if (!fresh.dates.some((option) => option.date === date)) {
          setSelectedDate('');
          setValue('pickupDate', '');
          return;
        }
        const slotsResult = pickupSlotsResponseSchema.safeParse(
          await response.json(),
        );

        if (!response.ok || !slotsResult.success) {
          throw new Error('Pickup slot response is invalid.');
        }

        if (requestController.current !== controller) {
          return;
        }

        const data = slotsResult.data;
        setSlots(data.slots);
        if (
          preserveTime &&
          data.slots.some((slot) => slot.value === preserveTime)
        ) {
          setSelectedTime(preserveTime);
          setValue('pickupAt', preserveTime);
        }
      } catch (error) {
        if (requestController.current !== controller) return;
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }

        setSlotLoadError(
          'Termine trenutno nije moguće učitati. Pokušajte ponovo.',
        );
      } finally {
        if (requestController.current === controller) {
          setIsLoadingSlots(false);
        }
      }
    },
    [setValue, clearErrors, setSubmitMessage],
  );

  useEffect(() => {
    const refresh = () => {
      if (!submittingRef.current && document.visibilityState === 'visible')
        void loadSlots(selectedDate, selectedTime);
    };
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [selectedDate, selectedTime, loadSlots, submittingRef]);

  function selectTime(value: string) {
    if (submittingRef.current) return;
    setSelectedTime(value);
    setValue('pickupAt', value, { shouldValidate: true });
    clearErrors('pickupAt');
  }
  return {
    availability,
    slots,
    selectedDate,
    selectedTime,
    isLoadingSlots,
    slotLoadError,
    loadSlots,
    selectTime,
  };
}
