import type { PoolClient } from "pg";

// Names that must be unique whatever their capitals (each has a unique lower(...) index in schema.sql).
const NAMED = { test_types: "name", test_areas: "name" } as const;

export type NamedTable = keyof typeof NAMED;

// True when another row of this table already has this name; exceptId is the row being renamed.
export async function nameInUse(client: PoolClient, table: NamedTable, name: string, exceptId: string | null): Promise<boolean> {
  const { rows } = await client.query(
    `select 1 from ${table} where lower(${NAMED[table]}) = lower($1) and ($2::uuid is null or id <> $2::uuid)`,
    [name, exceptId]
  );
  return rows.length > 0;
}

// Section and chapter titles are unique within one Handbook (0045), so another Handbook may use the same title.
export async function titleInUse(client: PoolClient, table: "sections" | "chapters", title: string, handbookNo: number, exceptId: string | null): Promise<boolean> {
  const { rows } = await client.query(
    `select 1 from ${table} where handbook_no = $2 and lower(title) = lower($1) and ($3::uuid is null or id <> $3::uuid)`,
    [title, handbookNo, exceptId]
  );
  return rows.length > 0;
}
