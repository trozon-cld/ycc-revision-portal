import { pool } from "@/lib/db/pool";
import { SIGNIN_FLAG } from "@/lib/limits";

// Unusual sign-ins: many different addresses AND devices in a few days suggests a shared login. Candidates only.

// "unusual" (amber), "again" (red: flagged after SIGNIN_FLAG.warningsForRed warnings), or null.
export type SigninFlag = "unusual" | "again" | null;

// Sign-ins of candidate `u` that count: successful ones in the last days, after their last review or warning.
const COUNTED = `from auth_events e
  where e.user_id = u.id and e.event = 'login_success'
    and e.created_at > greatest(now() - interval '${SIGNIN_FLAG.days} days', coalesce(u.signins_reviewed_at, '-infinity'), coalesce(u.warned_at, '-infinity'))`;

// True when candidate `u` is flagged (for filters and counts; blocked candidates are left out).
export const SIGNINS_FLAGGED_SQL = `(not u.is_blocked and (select count(distinct e.ip_address) >= ${SIGNIN_FLAG.addresses}
  and count(distinct e.device_id) >= ${SIGNIN_FLAG.devices} ${COUNTED}))`;

// The flag of candidate `u` as text: 'unusual', 'again' or null.
export const SIGNIN_FLAG_SQL = `(case when ${SIGNINS_FLAGGED_SQL}
  then case when u.warning_count >= ${SIGNIN_FLAG.warningsForRed} then 'again' else 'unusual' end end)`;

export const SIGNIN_FLAG_LABELS: Record<Exclude<SigninFlag, null>, string> = {
  unusual: "Unusual sign-ins",
  again: "Unusual sign-ins again",
};

export type SigninSummary = {
  flag: SigninFlag;
  // Counted as for the flag (since the last review or warning, within the last days).
  addresses: number;
  devices: number;
  reviewedAt: Date | null;
  warnedAt: Date | null;
  acknowledgedAt: Date | null;
  warningCount: number;
  // Each device used in the last days, most recent first: never the addresses themselves.
  devicesUsed: { label: string | null; signins: number; places: number; lastAt: Date }[];
};

const DEVICES_SHOWN = 10;

export async function loadSigninSummary(candidateId: string): Promise<SigninSummary | null> {
  const [{ rows }, { rows: recent }] = await Promise.all([
    pool.query<{ flag: SigninFlag; addresses: number; devices: number; signins_reviewed_at: Date | null; warned_at: Date | null; warning_acknowledged_at: Date | null; warning_count: number }>(
      `select ${SIGNIN_FLAG_SQL} as flag,
              (select count(distinct e.ip_address)::int ${COUNTED}) as addresses,
              (select count(distinct e.device_id)::int ${COUNTED}) as devices,
              u.signins_reviewed_at, u.warned_at, u.warning_acknowledged_at, u.warning_count
       from users u where u.id = $1 and u.role = 'candidate'`,
      [candidateId]
    ),
    pool.query<{ label: string | null; signins: number; places: number; last_at: Date }>(
      `select (array_agg(device_label order by created_at desc))[1] as label, count(*)::int as signins,
              count(distinct ip_address)::int as places, max(created_at) as last_at
       from auth_events
       where user_id = $1 and event = 'login_success' and created_at > now() - interval '${SIGNIN_FLAG.days} days'
       group by coalesce(device_id::text, 'none')
       order by max(created_at) desc limit ${DEVICES_SHOWN}`,
      [candidateId]
    ),
  ]);
  const row = rows[0];
  if (!row) return null;
  return {
    flag: row.flag,
    addresses: row.addresses,
    devices: row.devices,
    reviewedAt: row.signins_reviewed_at,
    warnedAt: row.warned_at,
    acknowledgedAt: row.warning_acknowledged_at,
    warningCount: row.warning_count,
    devicesUsed: recent.map((item) => ({ label: item.label, signins: item.signins, places: item.places, lastAt: item.last_at })),
  };
}
