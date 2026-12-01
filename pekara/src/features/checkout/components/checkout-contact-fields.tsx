import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { CheckoutFormInput } from '@/validation/checkout';
import { cardVariants } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
export function CheckoutContactFields({
  register,
  errors,
}: {
  register: UseFormRegister<CheckoutFormInput>;
  errors: FieldErrors<CheckoutFormInput>;
}) {
  return (
    <section className={cardVariants({ className: 'p-5 sm:p-7' })}>
      <h2 className="text-foreground text-xl font-bold">1. Kontakt</h2>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="customerName" className="text-sm font-semibold">
            Ime i prezime
          </label>
          <Input
            {...register('customerName')}
            id="customerName"
            autoComplete="name"
            aria-invalid={errors.customerName ? true : undefined}
            aria-describedby={
              errors.customerName ? 'customerName-error' : undefined
            }
            className="mt-2"
          />
          {errors.customerName ? (
            <p id="customerName-error" className="mt-2 text-sm text-red-700">
              {errors.customerName.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="customerPhone" className="text-sm font-semibold">
            Telefon
          </label>
          <Input
            {...register('customerPhone')}
            id="customerPhone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="064 123 4567"
            aria-invalid={errors.customerPhone ? true : undefined}
            aria-describedby={
              errors.customerPhone ? 'customerPhone-error' : undefined
            }
            className="mt-2"
          />
          {errors.customerPhone ? (
            <p id="customerPhone-error" className="mt-2 text-sm text-red-700">
              {errors.customerPhone.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="customerEmail" className="text-sm font-semibold">
            Email <span className="text-muted font-normal">(opciono)</span>
          </label>
          <Input
            {...register('customerEmail')}
            id="customerEmail"
            type="email"
            autoComplete="email"
            aria-invalid={errors.customerEmail ? true : undefined}
            aria-describedby={
              errors.customerEmail ? 'customerEmail-error' : undefined
            }
            className="mt-2"
          />
          {errors.customerEmail ? (
            <p id="customerEmail-error" className="mt-2 text-sm text-red-700">
              {errors.customerEmail.message}
            </p>
          ) : null}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="note" className="text-sm font-semibold">
            Napomena <span className="text-muted font-normal">(opciono)</span>
          </label>
          <Textarea
            {...register('note')}
            id="note"
            rows={4}
            maxLength={500}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={errors.note ? 'note-error' : undefined}
            className="mt-2"
          />
          {errors.note ? (
            <p id="note-error" className="mt-2 text-sm text-red-700">
              {errors.note.message}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
