import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guard";
import { pool } from "@/lib/db/pool";
import { EXPIRES_SOON_DAYS, accessEndLabel, accessEnded, customDateBounds, expiresSoon, formatUkDate } from "@/lib/candidates/access";
import { uuidOrNull } from "@/lib/ids";
import { firstParam } from "@/lib/params";
import { escapeLike } from "@/lib/db/like";
import { FilterBar, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { Breakable } from "@/components/admin/breakable";
import { PersonLabel } from "@/components/admin/person-label";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination, listSearch, pageFromParam } from "@/components/admin/pagination";
import { RememberListPlace } from "@/components/admin/list-place";
import { Cell, Row, Table } from "@/components/admin/table";
import { NewCandidateButton } from "./create-candidate-form";
import { AdminCandidateActions, SuperadminCandidateActions } from "./candidate-row-actions";
import { TestTypeOptions } from "./test-type-options";
import { loadAdminOptions, loadTestTypeChoices } from "./options";
import { toRowCandidate } from "./row-candidate";
import { FlashToast } from "@/components/admin/flash-toast";
import { CandidateStatusBadge, SigninFlagBadge } from "./status-badge";
import Link from "next/link";
import { Badge } from "@/components/admin/badge";
import { warnNoteClass } from "@/components/admin/styles";
import { SIGNIN_FLAG } from "@/lib/limits";
import { SIGNINS_FLAGGED_SQL, SIGNIN_FLAG_SQL, type SigninFlag } from "@/lib/candidates/signins";
import { candidateProgressPath } from "@/lib/candidates/paths";
import { LAST_LOGIN_SQL } from "@/lib/candidates/detail";
import { scoreText } from "@/lib/mock/types";
import { STALE_MOCK_SQL, settleMocks } from "@/lib/mock/attempts";
import { withTransaction } from "@/lib/db/transaction";

export const metadata: Metadata = { title: "Candidates" };

interface CandidateRow {
  id: string;
  email: string;
  full_name: string | null;
  test_type_id: string;
  test_type_name: string;
  current_test_type_name: string;
  admin_id: string;
  admin_email: string;
  admin_name: string | null;
  access_expires_at: string | null;
  show_access_end: boolean;
  is_blocked: boolean;
  // The latest ended mock test in the current test type, if any.
  mock_right: number | null;
  mock_out_of: number | null;
  last_login_at: Date | null;
  stale_mock: boolean;
  signin_flag: SigninFlag;
}

const PAGE_SIZE = 50;
const STATUSES = ["active", "expiring", "expired", "blocked", "signins"] as const;
type Status = (typeof STATUSES)[number];

export default async function CandidatesPage({ searchParams }: PageProps<"/admin/candidates">) {
  const session = await requireRole(["admin", "superadmin"]);
  const isSuperadmin = session.role === "superadmin";
  const params = await searchParams;
  const { min: minDate, max: maxDate } = customDateBounds();

  const search = (firstParam(params.q) ?? "").trim().slice(0, 100);
  const testTypeFilter = uuidOrNull(firstParam(params.testType));
  const statusParam = firstParam(params.status) ?? "";
  const status = (STATUSES as readonly string[]).includes(statusParam) ? (statusParam as Status) : null;
  // Admins are always pinned to their own candidates, whatever the URL says.
  const ownerFilter = isSuperadmin ? uuidOrNull(firstParam(params.admin)) : session.sub;
  const isFiltered = Boolean(search || testTypeFilter || status || (isSuperadmin && ownerFilter));

  // Shared by the count and the page, so both always use the same filters.
  const where = `u.role = 'candidate'
         and ($1::uuid is null or u.admin_id = $1::uuid)
         and ($2::text is null or u.email ilike '%' || $2::text || '%' or u.full_name ilike '%' || $2::text || '%')
         and ($3::uuid is null or u.test_type_id = $3::uuid or u.current_test_type_id = $3::uuid)
         and ($4::text is null
              or ($4::text = 'blocked' and u.is_blocked)
              or ($4::text = 'expired' and not u.is_blocked and u.access_expires_at <= now())
              or ($4::text = 'active' and not u.is_blocked
                  and (u.access_expires_at is null or u.access_expires_at > now()))
              or ($4::text = 'expiring' and not u.is_blocked and u.access_expires_at > now()
                  and u.access_expires_at < now() + interval '${EXPIRES_SOON_DAYS} days')
              or ($4::text = 'signins' and ${SIGNINS_FLAGGED_SQL}))`;
  const filterValues = [ownerFilter, search ? escapeLike(search) : null, testTypeFilter, status];
  // Flagged candidates of this Admin (all for the Superadmin), for the note above the list.
  const [{ rows: counted }, { rows: flagged }, testTypes, admins] = await Promise.all([
    pool.query<{ total: number }>(`select count(*)::int as total from users u where ${where}`, filterValues),
    pool.query<{ total: number }>(
      `select count(*)::int as total from users u where u.role = 'candidate' and ($1::uuid is null or u.admin_id = $1::uuid) and ${SIGNINS_FLAGGED_SQL}`,
      [isSuperadmin ? null : session.sub]
    ),
    loadTestTypeChoices(),
    isSuperadmin ? loadAdminOptions() : Promise.resolve([]),
  ]);
  const total = counted[0].total;
  const page = pageFromParam(firstParam(params.page), total, PAGE_SIZE);

  // A test left to run out of time shows as the last mock straight away: such tests on this page end first.
  const loadPage = () =>
    pool.query<CandidateRow>(
      `select u.id, u.email, u.full_name, u.test_type_id, c.name as test_type_name, cc.name as current_test_type_name,
              u.admin_id, a.email as admin_email, a.full_name as admin_name, u.access_expires_at, u.show_access_end, u.is_blocked,
              lm.right_count as mock_right, lm.out_of as mock_out_of, ${LAST_LOGIN_SQL} as last_login_at,
              exists (select 1 from mock_attempts a where a.user_id = u.id and ${STALE_MOCK_SQL}) as stale_mock,
              ${SIGNIN_FLAG_SQL} as signin_flag
       from users u
       join test_types c on c.id = u.test_type_id
       join test_types cc on cc.id = u.current_test_type_id
       join users a on a.id = u.admin_id
       left join lateral (
         select m.right_count, m.out_of from mock_attempts m
         where m.user_id = u.id and m.ended_at is not null and m.test_type_id = u.current_test_type_id
         order by m.ended_at desc limit 1
       ) lm on true
       where ${where}
       order by u.created_at desc, u.id
       limit $5 offset $6`,
      [...filterValues, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );
  let { rows: candidates } = await loadPage();
  const stale = candidates.filter((candidate) => candidate.stale_mock).map((candidate) => candidate.id);
  if (stale.length > 0) {
    await withTransaction((client) => settleMocks(client, stale));
    ({ rows: candidates } = await loadPage());
  }

  const columns = isSuperadmin
    ? ["Candidate", "Test type", "Admin", "Status", "Access until", "Recent activity", ""]
    : ["Candidate", "Test type", "Status", "Access until", "Recent activity", ""];
  const countLabel = `${total.toLocaleString("en-GB")} candidate${total === 1 ? "" : "s"}`;
  const query: Record<string, string> = {
    q: search,
    testType: testTypeFilter ?? "",
    status: status ?? "",
    admin: isSuperadmin ? (ownerFilter ?? "") : "",
  };

  return (
    <>
      {firstParam(params.done) === "deleted" && <FlashToast message="Candidate deleted." />}
      <RememberListPlace list="candidates" search={listSearch(query, page)} />
      <PageHeader
        title="Candidates"
        description={isFiltered ? `${countLabel} match your filters` : countLabel}
        actions={
          !isSuperadmin && (
            <NewCandidateButton
              testTypes={testTypes}
              minDate={minDate}
              maxDate={maxDate}
            />
          )
        }
      />

      {flagged[0].total > 0 && status !== "signins" && (
        <p className={`${warnNoteClass} mb-4`}>
          {flagged[0].total === 1 ? "1 candidate has" : `${flagged[0].total.toLocaleString("en-GB")} candidates have`} unusual sign-ins
          (many different places and devices in the last {SIGNIN_FLAG.days} days).{" "}
          <Link href="/admin/candidates?status=signins" className="font-medium underline underline-offset-2">
            Show them
          </Link>
        </p>
      )}
      <FilterBar action="/admin/candidates" clearHref="/admin/candidates" isFiltered={isFiltered}>
        <FilterSearch name="q" label="Search by name or email" defaultValue={search} />
        <FilterSelect name="testType" label="Test type" defaultValue={testTypeFilter ?? ""}>
          <option value="">All test types</option>
          <TestTypeOptions testTypes={testTypes} />
        </FilterSelect>
        <FilterSelect name="status" label="Status" defaultValue={status ?? ""}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="blocked">Blocked</option>
          <option value="expiring">Expiring in the next {EXPIRES_SOON_DAYS} days</option>
          <option value="signins">Unusual sign-ins</option>
        </FilterSelect>
        {isSuperadmin && (
          <FilterSelect name="admin" label="Admin" defaultValue={ownerFilter ?? ""}>
            <option value="">All Admins</option>
            {admins.map((admin) => (
              <option key={admin.id} value={admin.id}>
                {admin.label}
              </option>
            ))}
          </FilterSelect>
        )}
      </FilterBar>

      <Table
        columns={columns}
        isEmpty={candidates.length === 0}
        emptyMessage={isFiltered ? "No candidates match these filters." : "No candidates yet."}
      >
        {candidates.map((candidate) => {
          const expiresAt = candidate.access_expires_at;
          const isExpired = accessEnded(expiresAt);
          const expiryDate = accessEndLabel(expiresAt);
          const rowCandidate = toRowCandidate({
            id: candidate.id,
            email: candidate.email,
            name: candidate.full_name,
            testTypeId: candidate.test_type_id,
            testTypeName: candidate.test_type_name,
            currentTestTypeName: candidate.current_test_type_name,
            adminId: candidate.admin_id,
            isBlocked: candidate.is_blocked,
            accessExpiresAt: expiresAt,
            showAccessEnd: candidate.show_access_end,
            signinFlag: candidate.signin_flag,
          });

          return (
            <Row key={candidate.id}>
              <Cell kind="primary">
                <PersonLabel name={candidate.full_name} email={candidate.email} href={candidateProgressPath(candidate.id)} />
              </Cell>
              <Cell label="Test type">
                {candidate.current_test_type_name}
                {candidate.current_test_type_name !== candidate.test_type_name && (
                  <span className="block text-xs text-slate-600">Assigned: {candidate.test_type_name}</span>
                )}
              </Cell>
              {isSuperadmin && (
                <Cell label="Admin" breakAnywhere>
                  <Breakable text={candidate.admin_name ?? candidate.admin_email} />
                </Cell>
              )}
              <Cell label="Status">
                <CandidateStatusBadge isBlocked={candidate.is_blocked} isExpired={isExpired} />
                {!candidate.is_blocked && expiresSoon(expiresAt) && (
                  <span className="mt-1 block">
                    <Badge tone="warning">Expires soon</Badge>
                  </span>
                )}
                {candidate.signin_flag && (
                  <span className="mt-1 block">
                    <SigninFlagBadge flag={candidate.signin_flag} />
                  </span>
                )}
              </Cell>
              <Cell label="Access until" nowrap>
                {expiryDate}
              </Cell>
              <Cell label="Recent activity">
                <span className="block">
                  <span className="text-slate-600">Last mock:</span>{" "}
                  <span>{candidate.mock_right !== null && candidate.mock_out_of !== null ? scoreText(candidate.mock_right, candidate.mock_out_of) : "None"}</span>
                </span>
                <span className="block">
                  <span className="text-slate-600">Last login:</span>{" "}
                  <span className="whitespace-nowrap">{candidate.last_login_at ? formatUkDate(candidate.last_login_at) : "None"}</span>
                </span>
              </Cell>
              <Cell kind="actions">
                {isSuperadmin ? (
                  <SuperadminCandidateActions
                    candidate={rowCandidate}
                    admins={admins}
                  />
                ) : (
                  <AdminCandidateActions
                    candidate={rowCandidate}
                    testTypes={testTypes}
                    minDate={minDate}
                    maxDate={maxDate}
                  />
                )}
              </Cell>
            </Row>
          );
        })}
      </Table>

      <Pagination
        basePath="/admin/candidates"
        page={page}
        hasMore={page * PAGE_SIZE < total}
        query={query}
        total={total}
        pageSize={PAGE_SIZE}
      />
    </>
  );
}


