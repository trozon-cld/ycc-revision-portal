import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/guard";
import { testTypeListen, languageName, listeningLanguageIn } from "@/lib/voice/language-store";
import { accessEndLabel, accessEnded, customDateBounds, expiresSoon, formatUkDateTime } from "@/lib/candidates/access";
import { loadCandidateDetail } from "@/lib/candidates/detail";
import { candidateProgressPath } from "@/lib/candidates/paths";
import { countOf, formatDuration } from "@/lib/format";
import { loadMockHistory, settleMocks } from "@/lib/mock/attempts";
import { withTransaction } from "@/lib/db/transaction";
import { READINESS_TARGET, donePercent, scorePercent, scoreText, type MockEnd, type MockHistoryEntry } from "@/lib/mock/types";
import { firstParam } from "@/lib/params";
import { loadProgress } from "@/lib/progress/overview";
import { Badge } from "@/components/admin/badge";
import { PersonLabel } from "@/components/admin/person-label";
import { PageHeader } from "@/components/admin/page-header";
import { Breadcrumbs } from "@/components/admin/breadcrumbs";
import { Pagination, pageFromParam } from "@/components/admin/pagination";
import { buttonClass, cardClass } from "@/components/admin/styles";
import { Cell, Row, Table } from "@/components/admin/table";
import { CandidateStatusBadge, SigninFlagBadge } from "../status-badge";
import { loadSigninSummary } from "@/lib/candidates/signins";
import { SIGNIN_FLAG } from "@/lib/limits";
import { warnNoteClass } from "@/components/admin/styles";
import { AdminCandidateActions, SuperadminCandidateActions } from "../candidate-row-actions";
import { loadAdminOptions, loadTestTypeChoices } from "../options";
import { toRowCandidate } from "../row-candidate";
import { LinkPending } from "@/components/admin/link-pending";

export const metadata: Metadata = { title: "Candidate" };

const HISTORY_PAGE_SIZE = 10;

// How a test ended, as staff read it.
const ENDED: Record<MockEnd, string> = {
  submitted: "Submitted",
  time_up: "Time ran out",
  away: "Time ran out while away",
  moved: "Ended by a test type change",
};

const score = (entry: Pick<MockHistoryEntry, "rightCount" | "outOf">) => scoreText(entry.rightCount, entry.outOf);

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h3 id={id} className="text-base font-semibold text-ink">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Summary({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className={`${cardClass} grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3`}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-slate-600">{label}</dt>
          <dd className="mt-0.5 font-medium text-ink [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// A candidate's progress for staff: Admins see their own candidates, the Superadmin everyone's.
export default async function CandidateProgressPage({ params, searchParams }: PageProps<"/admin/candidates/[id]">) {
  const session = await requireRole(["admin", "superadmin"]);
  const { id } = await params;
  const candidate = await loadCandidateDetail(id, session);
  if (!candidate) notFound();
  // A test left to run out of time counts as soon as staff look, not only once the candidate returns.
  await withTransaction((client) => settleMocks(client, [candidate.id]));
  // Their choice, and what they hear in their current test type when that differs (Listen off, or not offered there).
  const current = candidate.current;
  const [chosenName, hears, currentListen] = await Promise.all([
    languageName(candidate.language),
    listeningLanguageIn(candidate.language, current.id),
    testTypeListen(current.id),
  ]);
  const listeningLabel =
    currentListen?.mode === "off"
      ? `${chosenName} (Listen is off for ${current.name})`
      : hears.code === candidate.language
        ? hears.name
        : `${chosenName} (hears ${hears.name} in ${current.name})`;
  const query = await searchParams;

  const asked = firstParam(query.testType);
  const testType = candidate.testAreaTestTypes.find((item) => item.id === asked) ?? candidate.testAreaTestTypes.find((item) => item.isCurrent)!;
  const historyPage = (page: number) =>
    loadMockHistory(candidate.id, HISTORY_PAGE_SIZE, { testTypeId: testType.id, offset: (page - 1) * HISTORY_PAGE_SIZE });
  // Loaded together; the history page is loaded again only if the asked page is past the end.
  const askedPage = pageFromParam(firstParam(query.page), Number.MAX_SAFE_INTEGER, HISTORY_PAGE_SIZE);
  const isSuperadmin = session.role === "superadmin";
  const [progress, askedHistory, admins, testTypes, signins] = await Promise.all([
    loadProgress(candidate.id, testType.id),
    historyPage(askedPage),
    isSuperadmin ? loadAdminOptions() : Promise.resolve([]),
    isSuperadmin ? Promise.resolve([]) : loadTestTypeChoices(),
    loadSigninSummary(candidate.id),
  ]);
  if (!progress || !signins) notFound();
  const { handbook, practice, mock, readiness } = progress;
  const page = pageFromParam(firstParam(query.page), mock.count, HISTORY_PAGE_SIZE);
  const history = page === askedPage ? askedHistory : await historyPage(page);

  const isExpired = accessEnded(candidate.accessExpiresAt);
  const path = candidateProgressPath(candidate.id);
  const testTypeQuery: Record<string, string> = { testType: testType.isCurrent ? "" : testType.id };
  const last = mock.items[0];
  const { min: minDate, max: maxDate } = customDateBounds();
  const rowCandidate = toRowCandidate({
    id: candidate.id,
    email: candidate.email,
    name: candidate.name,
    testTypeId: candidate.assigned.id,
    testTypeName: candidate.assigned.name,
    currentTestTypeName: candidate.current.name,
    adminId: candidate.admin.id,
    isBlocked: candidate.isBlocked,
    accessExpiresAt: candidate.accessExpiresAt,
    showAccessEnd: candidate.showAccessEnd,
    signinFlag: signins.flag,
  });

  return (
    <>
      <Breadcrumbs items={[{ label: "Candidates", href: "/admin/candidates", list: "candidates" }, { label: candidate.name ?? candidate.email, current: true }]} />
      <PageHeader
        title={candidate.name ?? candidate.email}
        description={candidate.name ? candidate.email : "No name yet"}
        actions={
          isSuperadmin ? (
            <SuperadminCandidateActions candidate={rowCandidate} admins={admins} onProgressPage />
          ) : (
            <AdminCandidateActions candidate={rowCandidate} testTypes={testTypes} minDate={minDate} maxDate={maxDate} onProgressPage />
          )
        }
      />

      <div className="space-y-8">
        <Summary
          items={[
            [
              "Status",
              <span key="status" className="flex flex-wrap gap-1">
                <CandidateStatusBadge isBlocked={candidate.isBlocked} isExpired={isExpired} />
                <SigninFlagBadge flag={signins.flag} />
                {!candidate.isBlocked && expiresSoon(candidate.accessExpiresAt) && <Badge tone="warning">Expires soon</Badge>}
              </span>,
            ],
            [
              "Access until",
              candidate.showAccessEnd ? (
                accessEndLabel(candidate.accessExpiresAt)
              ) : (
                <span key="access">
                  {accessEndLabel(candidate.accessExpiresAt)}
                  <span className="block text-xs font-normal text-slate-600">Date hidden from candidate</span>
                </span>
              ),
            ],
            ["Last login", candidate.lastLoginAt ? formatUkDateTime(candidate.lastLoginAt) : "No logins recorded"],
            ["Assigned test type", candidate.assigned.name],
            ["Current test type", candidate.current.name],
            ["Listening language", listeningLabel],
            ...(session.role === "superadmin" ? [["Admin", <PersonLabel key="admin" name={candidate.admin.name} email={candidate.admin.email} />] as [string, ReactNode]] : []),
          ]}
        />

        <Section id="signins-heading" title="Sign-ins">
          {signins.flag && (
            <p className={warnNoteClass}>
              Signed in from many different places and devices.{" "}
              {isSuperadmin
                ? "Their Admin can send a sharing warning, block them, or mark the sign-ins as reviewed."
                : "If you think the login is being shared, send a sharing warning (or block them) from Actions; if it looks fine, mark the sign-ins as reviewed."}
            </p>
          )}
          <p className="text-sm text-ink">
            {signins.addresses === 1 ? "1 place (internet address)" : `${signins.addresses} different places (internet addresses)`} and{" "}
            {countOf(signins.devices, "device")} in the last {SIGNIN_FLAG.days} days
            {signins.reviewedAt || signins.warnedAt ? ", since the last review or warning" : ""}. Flagged at{" "}
            {SIGNIN_FLAG.addresses} places and {SIGNIN_FLAG.devices} devices.
          </p>
          {(signins.warningCount > 0 || signins.reviewedAt) && (
            <p className="text-sm text-ink">
              {signins.warningCount > 0 && signins.warnedAt && (
                <>
                  {signins.warningCount === 1 ? "1 warning sent" : `${signins.warningCount} warnings sent`}, the last on{" "}
                  {formatUkDateTime(signins.warnedAt)}:{" "}
                  {signins.acknowledgedAt && signins.acknowledgedAt >= signins.warnedAt
                    ? `they tapped "I understand" on ${formatUkDateTime(signins.acknowledgedAt)}.`
                    : "not seen yet (they see it when they next sign in)."}{" "}
                </>
              )}
              {signins.reviewedAt && <>Last reviewed on {formatUkDateTime(signins.reviewedAt)}.</>}
            </p>
          )}
          {signins.devicesUsed.length > 0 ? (
            <Table columns={["Device", "Sign-ins", "Places", "Last sign-in"]} isEmpty={false} emptyMessage="">
              {signins.devicesUsed.map((device, index) => (
                <Row key={index}>
                  <Cell kind="primary">{device.label ?? "Not recorded"}</Cell>
                  <Cell label="Sign-ins" nowrap>
                    {device.signins}
                  </Cell>
                  <Cell label="Places" nowrap>
                    {device.places}
                  </Cell>
                  <Cell label="Last sign-in" nowrap>
                    {formatUkDateTime(device.lastAt)}
                  </Cell>
                </Row>
              ))}
            </Table>
          ) : (
            <p className="text-sm text-slate-600">No sign-ins in the last {SIGNIN_FLAG.days} days.</p>
          )}
        </Section>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-2 text-lg font-semibold text-ink">Progress in {testType.name}</h2>
            {candidate.testAreaTestTypes.length > 1 && (
              <nav aria-label="Choose a test type" className="flex flex-wrap gap-2">
                {candidate.testAreaTestTypes.map((item) => (
                  <Link
                    key={item.id}
                    href={item.isCurrent ? path : `${path}?testType=${item.id}`}
                    aria-current={item.id === testType.id ? "page" : undefined}
                    className={`relative ${buttonClass(item.id === testType.id ? "primary" : "secondary", "sm")}`}
                  >
                    {item.name}
                    {item.isCurrent && <span className="sr-only"> (current test type)</span>}
                    {item.isCurrent && <span aria-hidden="true">·&nbsp;current</span>}
                    <LinkPending />
                  </Link>
                ))}
              </nav>
            )}
          </div>
          <p className="text-sm text-slate-600">Each test type has its own Handbook progress, Practice results and mock tests.</p>
        </div>

        <Section id="readiness-heading" title="Readiness">
          {readiness ? (
            <div className={`${cardClass} p-4`}>
              <p className="text-sm text-ink">
                <span className="text-2xl font-semibold">{readiness.score}%</span> · {readiness.label}
              </p>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                {readiness.parts.map((part) => (
                  <div key={part.key} className="flex justify-between gap-4 border-t border-slate-100 pt-2">
                    <dt className="text-slate-600">
                      {part.name} ({Math.round(part.weight * 100)}%)
                    </dt>
                    <dd className="font-medium text-ink">{part.percent}%</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <p className="text-sm text-slate-600">No readiness score yet: it appears after the first mock test in this test type.</p>
          )}
        </Section>

        <Section id="handbook-heading" title="Handbook">
          {handbook.total === 0 ? (
            <p className="text-sm text-slate-600">This test type has no Handbook yet.</p>
          ) : (
            <>
              <p className="text-sm text-ink">
                {donePercent(handbook.done, handbook.total)}% done · {handbook.done} of {handbook.total} pages and questions
              </p>
              <Table columns={["Chapter", "Done"]} isEmpty={false} emptyMessage="">
                {handbook.chapters.map((chapter) => (
                  <Row key={chapter.id}>
                    <Cell kind="primary">{chapter.label}</Cell>
                    <Cell label="Done" nowrap>
                      {chapter.done} of {chapter.total}
                    </Cell>
                  </Row>
                ))}
              </Table>
            </>
          )}
        </Section>

        <Section id="practice-heading" title="Practice">
          {practice.pool === 0 ? (
            <p className="text-sm text-slate-600">This test type has no practice questions yet.</p>
          ) : (
            <>
              <p className="text-sm text-ink">
                {practice.practised} of {countOf(practice.pool, "question")} practised
                {practice.tries > 0 && ` · ${scorePercent(practice.right, practice.tries)}% of answers correct (${practice.right} of ${practice.tries})`}
                {` · ${practice.flagged} flagged`}
              </p>
              <Table columns={["Chapter", "Practised", "Correct", "Area"]} isEmpty={false} emptyMessage="">
                {practice.chapters.map((chapter) => (
                  <Row key={chapter.id}>
                    <Cell kind="primary">{chapter.label}</Cell>
                    <Cell label="Practised" nowrap>
                      {chapter.answered} of {chapter.pool}
                    </Cell>
                    <Cell label="Correct" nowrap>
                      {chapter.tries > 0 ? `${chapter.right} of ${chapter.tries} (${scorePercent(chapter.right, chapter.tries)}%)` : "—"}
                    </Cell>
                    <Cell label="Area" nowrap>
                      {chapter.area === "weak" ? <Badge tone="warning">Weak</Badge> : chapter.area === "strong" ? <Badge tone="success">Strong</Badge> : "—"}
                    </Cell>
                  </Row>
                ))}
              </Table>
            </>
          )}
        </Section>

        <Section id="mock-heading" title="Mock tests">
          {mock.count === 0 ? (
            <p className="text-sm text-slate-600">No mock tests in this test type yet.</p>
          ) : (
            <>
              <Summary
                items={[
                  ["Tests taken", String(mock.count)],
                  ["Last score", last ? score(last) : "—"],
                  ["Average score", `${mock.averagePercent ?? 0}%`],
                  ["Best score", mock.best ? score(mock.best) : "—"],
                ]}
              />
              <Table columns={["Date", "Score", "Time taken", "How it ended"]} isEmpty={false} emptyMessage="">
                {history.items.map((entry) => (
                  <Row key={entry.id}>
                    <Cell kind="primary">
                      {formatUkDateTime(entry.endedAt)}
                    </Cell>
                    <Cell label="Score" nowrap>
                      {score(entry)}
                      {entry.outOf > 0 && entry.rightCount / entry.outOf >= READINESS_TARGET && (
                        <span className="ml-1">
                          {" "}
                          <Badge tone="success">Target reached</Badge>
                        </span>
                      )}
                    </Cell>
                    <Cell label="Time taken" nowrap>
                      {formatDuration(entry.secondsTaken)}
                    </Cell>
                    <Cell label="How it ended">{ENDED[entry.how]}</Cell>
                  </Row>
                ))}
              </Table>
              <Pagination
                basePath={path}
                page={page}
                hasMore={page * HISTORY_PAGE_SIZE < mock.count}
                query={testTypeQuery}
                total={mock.count}
                pageSize={HISTORY_PAGE_SIZE}
              />
            </>
          )}
        </Section>
      </div>
    </>
  );
}
