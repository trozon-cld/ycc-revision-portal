import type { PoolClient } from "pg";
import { firstParam } from "@/lib/params";
import { SHARED_HANDBOOK } from "./structure";

// Each test area uses one Handbook (0045). General and Specialist share Handbook 1; another test area can have its own
// (e.g. Leader). On staff screens only items of an own Handbook carry its name, so the shared one looks as it always did.

type Db = Pick<PoolClient, "query">;
// `name` is made of the test areas using it: "General and Specialist", "Leader". `own`: not the shared one.
export type Handbook = { no: number; name: string; own: boolean };

function joinNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// Every Handbook in use, the shared one first (there even before it has a test area).
export async function loadHandbooks(db: Db): Promise<Handbook[]> {
  const { rows } = await db.query<{ no: number; names: string[] }>(
    `select handbook_no as no, array_agg(name::text order by position) as names from test_areas group by handbook_no order by handbook_no`
  );
  const handbooks = rows.map((row) => ({ no: row.no, name: joinNames(row.names), own: row.no !== SHARED_HANDBOOK }));
  return handbooks.some((handbook) => !handbook.own) ? handbooks : [{ no: SHARED_HANDBOOK, name: "Shared", own: false }, ...handbooks];
}

// The Handbook a page's ?handbook= names; null when there is none or it isn't one of these.
export function handbookFromParam(handbooks: Handbook[], value: string | string[] | undefined): Handbook | null {
  const no = firstParam(value);
  return handbooks.find((handbook) => String(handbook.no) === no) ?? null;
}

// For queries with a section or chapter as `s`: the names behind its own Handbook, null for the shared one.
export const OWN_HANDBOOK_SQL = `case when s.handbook_no <> ${SHARED_HANDBOOK} then
  (select array_agg(ha.name::text order by ha.position) from test_areas ha where ha.handbook_no = s.handbook_no) end`;

export const ownHandbookName = (names: string[] | null): string | null => (names ? joinNames(names) : null);

// "Leader · A · Legal and management", "08 Noise and vibration (Leader)"; shared ones as they are.
export const taggedSection = (label: string, own: string | null) => (own ? `${own} · ${label}` : label);
export const taggedChapter = (label: string, own: string | null) => (own ? `${label} (${own})` : label);

// A log detail naming the test area of a section or chapter in its own Handbook, as titles can repeat; none for the shared one.
export async function ownHandbookDetail(db: Db, table: "sections" | "chapters", id: string): Promise<{ testArea?: string }> {
  const { rows } = await db.query<{ own: string[] | null }>(`select ${OWN_HANDBOOK_SQL} as own from ${table} s where s.id = $1`, [id]);
  const own = ownHandbookName(rows[0]?.own ?? null);
  return own ? { testArea: own } : {};
}
