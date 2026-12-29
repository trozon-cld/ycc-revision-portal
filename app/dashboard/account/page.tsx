import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/guard";
import { SESSION_ENDED_LOGIN } from "@/lib/auth/constants";
import { formatUkDate } from "@/lib/candidates/access";
import { loadCandidateHome } from "@/lib/candidates/home";
import { findVoiceLanguage, listeningLanguageIn, offeredLanguages } from "@/lib/voice/language-store";
import { languageNames } from "@/lib/voice/languages";
import { PageBody } from "@/components/candidate/page-body";
import { BackLink } from "@/components/candidate/back-link";
import { CARD, ERROR_BOX, NOTE_BOX, PAGE_TITLE, PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_TITLE } from "@/components/candidate/buttons";
import { LogoutButton } from "@/components/logout-button";
import { LogoutEverywhere, type LogoutEverywhereStyles } from "@/components/logout-everywhere";
import { LanguageForm } from "./language-form";

export const metadata: Metadata = { title: "Account" };

const LOGOUT_EVERYWHERE: LogoutEverywhereStyles = {
  button: `${SECONDARY_BUTTON} w-full sm:w-auto`,
  yes: `${PRIMARY_BUTTON} w-full sm:w-auto`,
  cancel: `${SECONDARY_BUTTON} w-full sm:w-auto`,
  box: `${NOTE_BOX} p-4 lg:p-5`,
  heading: "text-xl font-bold text-ink focus:outline-none",
  text: "mt-2 text-base leading-relaxed text-ink",
  error: `${ERROR_BOX} mt-4`,
};

const ROW = "flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0";
const LABEL = "text-base font-semibold text-muted";
const VALUE = "text-base text-ink [overflow-wrap:anywhere]";

// Account: who you are, what you're studying, until when, your listening language (saved and logged; only when
// Listen is on for the current test type), and signing out.
export default async function AccountPage() {
  const session = await requireRole(["candidate"]);
  const home = await loadCandidateHome(session.sub);
  if (!home) redirect(SESSION_ENDED_LOGIN);
  // Only what the current test type offers; a choice it doesn't offer is kept, and English is used here (0035).
  const [languages, listening, chosen] = await Promise.all([
    offeredLanguages(home.current.id),
    listeningLanguageIn(home.language, home.current.id),
    findVoiceLanguage(home.language, "candidate"),
  ]);
  const notOffered = chosen && chosen.code !== listening.code ? chosen : null;

  return (
    <PageBody>
      <div className="flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col">
          <BackLink />
          <h1 className={`${PAGE_TITLE}`}>Account</h1>
        </div>

        <section aria-labelledby="details-heading" className={`${CARD} p-4 lg:p-5`}>
          <h2 id="details-heading" className={`mb-3 ${SECTION_TITLE}`}>
            Your details
          </h2>
          <dl className="divide-y divide-line-soft">
            <div className={ROW}>
              <dt className={LABEL}>Name</dt>
              <dd className={VALUE}>{home.name ?? "Not set"}</dd>
            </div>
            <div className={ROW}>
              <dt className={LABEL}>Email</dt>
              <dd className={VALUE}>{home.email}</dd>
            </div>
            {home.accessExpiresAt && (
              <div className={ROW}>
                <dt className={LABEL}>Access until</dt>
                <dd className={VALUE}>{formatUkDate(home.accessExpiresAt, "long")}</dd>
              </div>
            )}
          </dl>
          <p className="mt-4 text-base text-muted">To change these, please contact your Admin.</p>
        </section>

        <section aria-labelledby="test-type-heading" className={`${CARD} p-4 lg:p-5`}>
          <h2 id="test-type-heading" className={`${SECTION_TITLE}`}>
            Your test type
          </h2>
          <p className="mt-2 text-xl font-bold text-ink [overflow-wrap:anywhere]">{home.current.name}</p>
          <p className="mt-1 text-base text-muted">Test area: {home.current.testAreaName}</p>
          {home.choices > 1 && (
            <Link href="/dashboard/test-type" className={`${SECONDARY_BUTTON} mt-4 w-full sm:w-auto`}>
              Change test type
            </Link>
          )}
        </section>

        {home.current.listenEnabled && (
          <section aria-labelledby="language-heading" className={`${CARD} p-4 lg:p-5`}>
            <h2 id="language-heading" className={`${SECTION_TITLE}`}>
              Listening language
            </h2>
            <p className="mt-2 text-base leading-relaxed text-ink">
              Listen reads Handbook pages aloud in this language when audio is available.
            </p>
            {notOffered && (
              <p className={`${NOTE_BOX} mt-3 p-4 text-base leading-relaxed text-ink`}>
                {notOffered.name} isn&apos;t available for {home.current.name}, so Listen uses English here. Your choice comes back in a
                test type that has {notOffered.name}.
              </p>
            )}
            <LanguageForm current={listening.code} languages={languageNames(languages)} />
          </section>
        )}

        <section aria-labelledby="signins-heading" className={`${CARD} p-4 lg:p-5`}>
          <h2 id="signins-heading" className={`${SECTION_TITLE}`}>
            Your sign-ins
          </h2>
          <div className="mt-4">
            <LogoutButton className={`${PRIMARY_BUTTON} w-full sm:w-auto`} />
          </div>
          <p className="mt-5 lg:mt-6 mb-4 text-base text-ink">Logged in on a shared phone or computer, or one you’ve lost? You can log out of every device at once.</p>
          <LogoutEverywhere styles={LOGOUT_EVERYWHERE} />
        </section>

        <div>
          <Link href="/dashboard" className={`${SECONDARY_BUTTON} w-full sm:w-auto`}>
            Back to home
          </Link>
        </div>
      </div>
    </PageBody>
  );
}
