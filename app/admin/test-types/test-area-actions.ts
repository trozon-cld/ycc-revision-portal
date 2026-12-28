"use server";

import type { PoolClient } from "pg";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guard";
import { getErrorCode, withTransaction } from "@/lib/db/transaction";
import { logActivity } from "@/lib/audit/log";
import { TEST_TYPE_NAME_MAX_LENGTH } from "@/lib/limits";
import { bookingUrlProblem } from "@/lib/booking";
import { cleanLine } from "@/lib/text";
import { countOf } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { SHARED_HANDBOOK } from "@/lib/handbook/structure";
import { loadHandbooks } from "@/lib/handbook/handbooks";
import { nameInUse } from "@/lib/db/names";

export type TestAreaActionState = FormState;

const MAX_TEST_AREAS = 20;
const DUPLICATE_NAME = "A test area with this name already exists.";
const CHOOSE_HANDBOOK = "Choose which Handbook the test area uses. If the list has changed, close this panel and open it again.";
const NOT_FOUND = "This test area no longer exists.";

export async function createTestArea(_prevState: TestAreaActionState, formData: FormData): Promise<TestAreaActionState> {
  const session = await requireRole(["superadmin"]);

  const name = cleanLine(formData.get("name"));
  // A Handbook number to share, or "own" for new sections and chapters of its own.
  const choice = String(formData.get("handbook") ?? "");
  const invalid = validateName(name);
  if (invalid) return { error: invalid };

  let result: TestAreaActionState;
  try {
    result = await withTransaction<TestAreaActionState>(async (client) => {
      await lockTestAreaOrder(client);
      const shared = (await loadHandbooks(client)).find((handbook) => String(handbook.no) === choice);
      if (!shared && choice !== "own") return { error: CHOOSE_HANDBOOK };
      if (await nameInUse(client, "test_areas", name, null)) return { error: DUPLICATE_NAME };

      const { rows: counts } = await client.query<{ count: number }>(
        `select count(*)::int as count from test_areas`
      );
      if (counts[0].count >= MAX_TEST_AREAS) return { error: `You can have up to ${MAX_TEST_AREAS} test areas.` };

      const { rows } = await client.query<{ id: string }>(
        `insert into test_areas (position, name, handbook_no)
         select coalesce(max(position), 0) + 1, $1,
                coalesce($2::smallint, greatest(max(handbook_no), (select max(handbook_no) from sections), $3::smallint) + 1)
         from test_areas
         returning id`,
        [name, shared?.no ?? null, SHARED_HANDBOOK]
      );
      await logActivity(
        client,
        session,
        "test_area.created",
        { type: "test_area", id: rows[0].id, label: name },
        { handbook: shared ? `Shared with ${shared.name}` : "Its own" }
      );
      return { success: true };
    });
  } catch (error) {
    if (getErrorCode(error) === "23505") return { error: DUPLICATE_NAME };
    throw error;
  }

  revalidateTestAreaPages();
  return result;
}

export async function renameTestArea(_prevState: TestAreaActionState, formData: FormData): Promise<TestAreaActionState> {
  const session = await requireRole(["superadmin"]);

  const testAreaId = String(formData.get("testAreaId") ?? "");
  const name = cleanLine(formData.get("name"));
  const invalid = validateName(name);
  if (invalid) return { error: invalid };

  let result: TestAreaActionState;
  try {
    result = await withTransaction<TestAreaActionState>(async (client) => {
      const { rows } = await client.query<{ name: string }>(
        `select name from test_areas where id = $1 for update`,
        [testAreaId]
      );
      if (!rows[0]) return { error: NOT_FOUND };
      if (rows[0].name === name) return { success: true };
      if (await nameInUse(client, "test_areas", name, testAreaId)) return { error: DUPLICATE_NAME };

      await client.query(`update test_areas set name = $2, updated_at = now() where id = $1`, [testAreaId, name]);
      await logActivity(
        client,
        session,
        "test_area.renamed",
        { type: "test_area", id: testAreaId, label: name },
        { from: rows[0].name, to: name }
      );
      return { success: true };
    });
  } catch (error) {
    const code = getErrorCode(error);
    if (code === "23505") return { error: DUPLICATE_NAME };
    if (code === "22P02") return { error: NOT_FOUND };
    throw error;
  }

  revalidateTestAreaPages();
  return result;
}

// Where this test area's candidates book their test; empty removes it (no Book your test button).
export async function setTestAreaBookingLink(_prevState: TestAreaActionState, formData: FormData): Promise<TestAreaActionState> {
  const session = await requireRole(["superadmin"]);

  const testAreaId = String(formData.get("testAreaId") ?? "");
  const url = String(formData.get("bookingUrl") ?? "").trim() || null;
  const invalid = bookingUrlProblem(url);
  if (invalid) return { error: invalid };

  let result: TestAreaActionState;
  try {
    result = await withTransaction<TestAreaActionState>(async (client) => {
      const { rows } = await client.query<{ name: string; booking_url: string | null }>(
        `select name, booking_url from test_areas where id = $1 for update`,
        [testAreaId]
      );
      if (!rows[0]) return { error: NOT_FOUND };
      if (rows[0].booking_url === url) return { success: true };

      await client.query(`update test_areas set booking_url = $2, updated_at = now() where id = $1`, [testAreaId, url]);
      await logActivity(
        client,
        session,
        "test_area.booking_link_changed",
        { type: "test_area", id: testAreaId, label: rows[0].name },
        { from: rows[0].booking_url ?? "None", to: url ?? "None" }
      );
      return { success: true };
    });
  } catch (error) {
    if (getErrorCode(error) === "22P02") return { error: NOT_FOUND };
    throw error;
  }

  revalidateTestAreaPages();
  return result;
}

export async function moveTestArea(id: string, direction: "up" | "down"): Promise<TestAreaActionState> {
  const session = await requireRole(["superadmin"]);

  const testAreaId = String(id ?? "");
  if (direction !== "up" && direction !== "down") return { error: "Unknown direction." };

  let result: TestAreaActionState;
  try {
    result = await withTransaction<TestAreaActionState>(async (client) => {
      await lockTestAreaOrder(client);

      const { rows } = await client.query<{ position: number; name: string }>(
        `select position, name from test_areas where id = $1`,
        [testAreaId]
      );
      if (!rows[0]) return { error: NOT_FOUND };

      const from = rows[0].position;
      const to = direction === "up" ? from - 1 : from + 1;
      const { rows: neighbours } = await client.query<{ id: string }>(
        `select id from test_areas where position = $1`,
        [to]
      );
      if (!neighbours[0]) {
        return { error: direction === "up" ? "This test area is already first." : "This test area is already last." };
      }

      await client.query(
        `update test_areas
         set position = case when id = $1 then $3::int else $4::int end, updated_at = now()
         where id in ($1, $2)`,
        [testAreaId, neighbours[0].id, to, from]
      );
      await logActivity(
        client,
        session,
        "test_area.reordered",
        { type: "test_area", id: testAreaId, label: rows[0].name },
        { from: `Position ${from}`, to: `Position ${to}` }
      );
      return { success: true };
    });
  } catch (error) {
    if (getErrorCode(error) === "22P02") return { error: NOT_FOUND };
    throw error;
  }

  revalidateTestAreaPages();
  return result;
}

export async function deleteTestArea(_prevState: TestAreaActionState, formData: FormData): Promise<TestAreaActionState> {
  const session = await requireRole(["superadmin"]);

  const testAreaId = String(formData.get("testAreaId") ?? "");
  if (!testAreaId) return { error: NOT_FOUND };

  let result: TestAreaActionState;
  try {
    result = await withTransaction<TestAreaActionState>(async (client) => {
      await lockTestAreaOrder(client);

      const { rows: counts } = await client.query<{ count: number }>(
        `select count(*)::int as count from test_types where test_area_id = $1`,
        [testAreaId]
      );
      if (counts[0].count > 0) return { error: blockedMessage(counts[0].count) };
      // Its own Handbook would be left with no test area.
      await client.query(`select id from test_areas where id = $1 for update`, [testAreaId]);
      const { rows: left } = await client.query<{ count: number }>(
        `select count(*)::int as count from sections s join test_areas a on a.handbook_no = s.handbook_no
         where a.id = $1 and a.handbook_no <> $2
           and not exists (select 1 from test_areas o where o.handbook_no = a.handbook_no and o.id <> a.id)`,
        [testAreaId, SHARED_HANDBOOK]
      );
      if (left[0].count > 0) return { error: sectionsLeftMessage(left[0].count) };

      const { rows } = await client.query<{ position: number; name: string }>(
        `delete from test_areas where id = $1 returning position, name`,
        [testAreaId]
      );
      if (!rows[0]) return { error: "This test area has already been deleted." };

      await client.query(
        `update test_areas set position = position - 1, updated_at = now() where position > $1`,
        [rows[0].position]
      );
      await logActivity(client, session, "test_area.deleted", {
        type: "test_area",
        id: testAreaId,
        label: rows[0].name,
      });
      return { success: true };
    });
  } catch (error) {
    const code = getErrorCode(error);
    if (code === "22P02") return { error: NOT_FOUND };
    if (code === "23503") return { error: blockedMessage(1) };
    throw error;
  }

  revalidateTestAreaPages();
  return result;
}

// Serialises changes to test area order; reads are not blocked.
async function lockTestAreaOrder(client: PoolClient) {
  await client.query(`lock table test_areas in share row exclusive mode`);
}

function validateName(name: string): string | null {
  if (!name) return "Test area name is required.";
  if (name.length > TEST_TYPE_NAME_MAX_LENGTH) return `Test area name must be ${TEST_TYPE_NAME_MAX_LENGTH} characters or fewer.`;
  return null;
}

function blockedMessage(testTypeCount: number) {
  return `This test area still has ${testTypeCount} test type${
    testTypeCount === 1 ? "" : "s"
  }. Move or delete them before deleting the test area.`;
}

function sectionsLeftMessage(sectionCount: number) {
  return `This test area's own Handbook still has ${countOf(sectionCount, "section")}. Delete ${sectionCount === 1 ? "it" : "them"} on the Handbook page first.`;
}

function revalidateTestAreaPages() {
  revalidatePath("/admin/handbook", "layout");
  revalidatePath("/admin/test-types");
  revalidatePath("/admin/candidates");
}
