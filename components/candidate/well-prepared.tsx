import { Icon } from "@/components/icons";
import { OK_BOX, PRIMARY_BUTTON, SECTION_TITLE } from "./buttons";

// Shown when a mock test scores at the readiness target: well done, and where to book the real test (if the test area has a link).
export function WellPrepared({ id, title, text, bookingUrl }: { id: string; title: string; text: string; bookingUrl: string | null }) {
  return (
    <section aria-labelledby={id} className={`${OK_BOX} p-4 lg:p-5`}>
      <h2 id={id} className={`${SECTION_TITLE} flex items-center gap-2 text-ok-strong`}>
        <Icon name="well-prepared" weight="fill" />
        {title}
      </h2>
      <p className="mt-2 text-base text-ink">
        {text} {bookingUrl ? "You’ve put in the work, so now is a good time to book your test." : "You’ve put in the work, so now is a good time to think about booking your test."}
      </p>
      {bookingUrl && (
        <a href={bookingUrl} target="_blank" rel="noopener noreferrer" className={`${PRIMARY_BUTTON} mt-4 w-full sm:w-auto`}>
          Book your test
          <Icon name="opens-elsewhere" size={20} />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
      <p className="mt-3 text-base text-muted">This is a guide to help you prepare, not a prediction of your official result.</p>
    </section>
  );
}
