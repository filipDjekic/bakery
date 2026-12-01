import { buttonVariants } from '@/components/ui/button';
export function CheckoutRecovery({
  retryUntil,
  checkingSubmission,
  isSubmitting,
  retrySubmission,
}: {
  retryUntil: number;
  checkingSubmission: boolean;
  isSubmitting: boolean;
  retrySubmission: () => Promise<void>;
}) {
  return (
    <section className="lg:col-span-2" aria-label="Provera poslate porudžbine">
      <p>
        Odgovor na prethodno slanje nije potvrđen. Proverite poslatu porudžbinu
        pre novog slanja.
      </p>
      <button
        type="button"
        disabled={retryUntil > 0 || checkingSubmission || isSubmitting}
        className={buttonVariants()}
        onClick={() => {
          void retrySubmission();
        }}
      >
        {checkingSubmission
          ? 'Provera je u toku…'
          : 'Proveri poslatu porudžbinu'}
      </button>
    </section>
  );
}
