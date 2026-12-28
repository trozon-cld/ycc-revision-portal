import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CARD, PAGE_TITLE, PRIMARY_BUTTON, SECONDARY_BUTTON } from "@/components/candidate/buttons";
import { LogoutButton } from "@/components/logout-button";
import { PageLogo } from "@/components/candidate/page-logo";
import { SESSION_ENDED_LOGIN } from "@/lib/auth/constants";
import { ACCESS_EXPIRED_PATH, getSignedInAccount, hasAccess, hasWaitingWarning } from "@/lib/auth/guard";
import { getSession } from "@/lib/auth/session";
import { acknowledgeWarning } from "./actions";

export const metadata: Metadata = { title: "About Your Account" };

// Shown before anything else after an Admin sends a sharing warning, until the candidate says they understand.
export default async function AccountWarningPage() {
  if (!(await getSession())) redirect("/login");
  const live = await getSignedInAccount();
  if (!live) redirect(SESSION_ENDED_LOGIN);
  if (live.account.role !== "candidate") redirect("/admin");
  if (!hasAccess(live.account)) redirect(ACCESS_EXPIRED_PATH);
  if (!hasWaitingWarning(live.account)) redirect("/dashboard");

  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-page p-4">
      <PageLogo />
      <div className={`${CARD} flex w-full max-w-md flex-col items-center gap-4 p-6 text-center sm:p-8`}>
        <h1 className={PAGE_TITLE}>About your account</h1>
        <p className="text-base text-ink">We noticed this account being used from several devices and places.</p>
        <p className="text-base text-ink">
          Your access is for you only. Sharing your login can lead to your access being blocked.
        </p>
        <p className="text-base text-muted">If this wasn&apos;t you, contact our support team.</p>
        <form action={acknowledgeWarning} className="w-full">
          <button type="submit" className={`${PRIMARY_BUTTON} w-full`}>
            I understand
          </button>
        </form>
        <LogoutButton className={`${SECONDARY_BUTTON} w-full`} />
      </div>
    </main>
  );
}
