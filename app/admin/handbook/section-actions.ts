"use server";

import type { PoolClient } from "pg";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guard";
import { CONTENT_EDITORS } from "@/lib/auth/content-editors";
import { getErrorCode, withTransaction } from "@/lib/db/transaction";
import { logActivity } from "@/lib/audit/log";
import { structureLockedError } from "@/lib/handbook/structure-lock";
import { EVERY_TEST_TYPE } from "@/lib/handbook/sharing";
import { isUuid } from "@/lib/ids";
import {
  MAX_HANDBOOK_NO,
  MAX_SECTIONS,
  SHARED_HANDBOOK,
  lockHandbookStructure,
  normaliseTitle,
  validateTitle,
  type StructureActionState,
} from "@/lib/handbook/structure";
import { ownHandbookDetail } from "@/lib/handbook/handbooks";
import { titleInUse } from "@/lib/db/names";

const DUPLICATE_TITLE = "A section with this title already exists.";
const HANDBOOK_GONE = "Choose which Handbook the section goes in. If the list has changed, close this panel and open it again.";
const NOT_FOUND = "This section no longer exists.";
const PAGE_PATH = "/admin/handbook";
const LINKED = "Linked to every test type";
const NOT_LINKED = "One test type per chapter";

export async function createSection(
  _prevState: StructureActionState,
  formData: FormData
): Promise<StructureActionState> {
  const session = await requireRole(CONTENT_EDITORS);

  const title = normaliseTitle(formData.get("title"));
  const linkedToAll = formData.get("linkedToAll") === "on";
  // Only sent when there is more than one Handbook.
  const handbookNo = formData.has("handbookNo") ? Number(formData.get("handbookNo")) : SHARED_HANDBOOK;
  const invalid = validateTitle(title, "Section");
  if (invalid) return { error: invalid };

  let result: StructureActionState;
  try {
    result = await withTransaction<StructureActionState>(async (client) => {
      const locked = await structureLockedError(client);
      if (locked) return { error: locked };
      await lockHandbookStructure(client);
      if (!(await handbookInUse(client, handbookNo))) return { error: HANDBOOK_GONE };
      if (await titleInUse(client, "sections", title, handbookNo, null)) return { error: DUPLICATE_TITLE };

      const { rows } = await client.query<{ count: number }>(`select count(*)::int as count from sections where handbook_no = $1`, [handbookNo]);
      if (rows[0].count >= MAX_SECTIONS) return { error: `The Handbook can have up to ${MAX_SECTIONS} sections (A–Z).` };

      const { rows: created } = await client.query<{ id: string }>(
        `insert into sections (handbook_no, position, title, linked_to_all)
         select $3, coalesce(max(position), 0) + 1, $1, $2 from sections where handbook_no = $3
         returning id`,
        [title, linkedToAll, handbookNo]
      );
      await logActivity(
        client,
        session,
        "section.created",
        { type: "section", id: created[0].id, label: title },
        { ...(await ownHandbookDetail(client, "sections", created[0].id)), ...(linkedToAll ? { testTypes: EVERY_TEST_TYPE } : {}) }
      );
      return { success: true };
    });
  } catch (error) {
    if (getErrorCode(error) === "23505") return { error: DUPLICATE_TITLE };
    throw error;
  }

  revalidatePath(PAGE_PATH);
  return result;
}

export async function renameSection(
  _prevState: StructureActionState,
  formData: FormData
): Promise<StructureActionState> {
  const session = await requireRole(CONTENT_EDITORS);

  const sectionId = String(formData.get("sectionId") ?? "");
  const title = normaliseTitle(formData.get("title"));
  const invalid = validateTitle(title, "Section");
  if (invalid) return { error: invalid };

  let result: StructureActionState;
  try {
    result = await withTransaction<StructureActionState>(async (client) => {
      const locked = await structureLockedError(client);
      if (locked) return { error: locked };
      const { rows } = await client.query<{ title: string; handbook_no: number }>(
        `select title, handbook_no from sections where id = $1 for update`,
        [sectionId]
      );
      if (!rows[0]) return { error: NOT_FOUND };
      if (rows[0].title === title) return { success: true };
      if (await titleInUse(client, "sections", title, rows[0].handbook_no, sectionId)) return { error: DUPLICATE_TITLE };

      await client.query(`update sections set title = $2, updated_at = now() where id = $1`, [sectionId, title]);
      await logActivity(
        client,
        session,
        "section.renamed",
        { type: "section", id: sectionId, label: title },
        { from: rows[0].title, to: title, ...(await ownHandbookDetail(client, "sections", sectionId)) }
      );
      return { success: true };
    });
  } catch (error) {
    const code = getErrorCode(error);
    if (code === "23505") return { error: DUPLICATE_TITLE };
    if (code === "22P02") return { error: NOT_FOUND };
    throw error;
  }

  revalidatePath(PAGE_PATH);
  return result;
}

export async function moveSection(id: string, direction: "up" | "down"): Promise<StructureActionState> {
  const session = await requireRole(CONTENT_EDITORS);

  const sectionId = String(id ?? "");
  if (direction !== "up" && direction !== "down") return { error: "Unknown direction." };

  let result: StructureActionState;
  try {
    result = await withTransaction<StructureActionState>(async (client) => {
      const locked = await structureLockedError(client);
      if (locked) return { error: locked };
      await lockHandbookStructure(client);

      const { rows } = await client.query<{ position: number; title: string; handbook_no: number }>(
        `select position, title, handbook_no from sections where id = $1`,
        [sectionId]
      );
      if (!rows[0]) return { error: NOT_FOUND };

      const from = rows[0].position;
      const to = direction === "up" ? from - 1 : from + 1;
      const { rows: neighbours } = await client.query<{ id: string }>(
        `select id from sections where handbook_no = $1 and position = $2`,
        [rows[0].handbook_no, to]
      );
      if (!neighbours[0]) {
        return { error: direction === "up" ? "This section is already first." : "This section is already last." };
      }

      await client.query(
        `update sections
         set position = case when id = $1 then $3::int else $4::int end, updated_at = now()
         where id in ($1, $2)`,
        [sectionId, neighbours[0].id, to, from]
      );
      await logActivity(
        client,
        session,
        "section.reordered",
        { type: "section", id: sectionId, label: rows[0].title },
        { from: `Position ${from}`, to: `Position ${to}`, ...(await ownHandbookDetail(client, "sections", sectionId)) }
      );
      return { success: true };
    });
  } catch (error) {
    if (getErrorCode(error) === "22P02") return { error: NOT_FOUND };
    throw error;
  }

  revalidatePath(PAGE_PATH);
  return result;
}

export async function deleteSection(
  _prevState: StructureActionState,
  formData: FormData
): Promise<StructureActionState> {
  const session = await requireRole(CONTENT_EDITORS);

  const sectionId = String(formData.get("sectionId") ?? "");
  if (!sectionId) return { error: NOT_FOUND };

  let result: StructureActionState;
  try {
    result = await withTransaction<StructureActionState>(async (client) => {
      const locked = await structureLockedError(client);
      if (locked) return { error: locked };
      await lockHandbookStructure(client);

      const { rows: counts } = await client.query<{ count: number }>(
        `select count(*)::int as count from chapters where section_id = $1`,
        [sectionId]
      );
      if (counts[0].count > 0) return { error: blockedMessage(counts[0].count) };
      const handbook = isUuid(sectionId) ? await ownHandbookDetail(client, "sections", sectionId) : {};

      const { rows } = await client.query<{ position: number; title: string; handbook_no: number }>(
        `delete from sections where id = $1 returning position, title, handbook_no`,
        [sectionId]
      );
      if (!rows[0]) return { error: "This section has already been deleted." };

      await client.query(
        `update sections set position = position - 1, updated_at = now() where handbook_no = $1 and position > $2`,
        [rows[0].handbook_no, rows[0].position]
      );
      await logActivity(client, session, "section.deleted", { type: "section", id: sectionId, label: rows[0].title }, handbook);
      return { success: true };
    });
  } catch (error) {
    const code = getErrorCode(error);
    if (code === "22P02") return { error: NOT_FOUND };
    if (code === "23503") return { error: blockedMessage(1) };
    throw error;
  }

  revalidatePath(PAGE_PATH);
  return result;
}

// Linked to every test type, or one test type per chapter: chosen while the section has no chapters.
export async function setSectionLinking(
  _prevState: StructureActionState,
  formData: FormData
): Promise<StructureActionState> {
  const session = await requireRole(CONTENT_EDITORS);

  const sectionId = String(formData.get("sectionId") ?? "");
  const linkedToAll = formData.get("linkedToAll") === "on";
  if (!sectionId) return { error: NOT_FOUND };

  let result: StructureActionState;
  try {
    result = await withTransaction<StructureActionState>(async (client) => {
      const locked = await structureLockedError(client);
      if (locked) return { error: locked };
      await lockHandbookStructure(client);

      const { rows } = await client.query<{ title: string; linked_to_all: boolean }>(
        `select title, linked_to_all from sections where id = $1 for update`,
        [sectionId]
      );
      if (!rows[0]) return { error: NOT_FOUND };
      if (rows[0].linked_to_all === linkedToAll) return { success: true };
      const { rows: counts } = await client.query<{ count: number }>(
        `select count(*)::int as count from chapters where section_id = $1`,
        [sectionId]
      );
      if (counts[0].count > 0) return { error: "This can only be changed while the section has no chapters." };

      await client.query(`update sections set linked_to_all = $2, updated_at = now() where id = $1`, [sectionId, linkedToAll]);
      await logActivity(
        client,
        session,
        "section.sharing_changed",
        { type: "section", id: sectionId, label: rows[0].title },
        { from: linkedToAll ? NOT_LINKED : LINKED, to: linkedToAll ? LINKED : NOT_LINKED, ...(await ownHandbookDetail(client, "sections", sectionId)) }
      );
      return { success: true };
    });
  } catch (error) {
    if (getErrorCode(error) === "22P02") return { error: NOT_FOUND };
    throw error;
  }

  revalidatePath(PAGE_PATH);
  return result;
}

// The shared Handbook, or one a test area uses (held, so the test area can't be deleted meanwhile).
async function handbookInUse(client: PoolClient, handbookNo: number): Promise<boolean> {
  if (handbookNo === SHARED_HANDBOOK) return true;
  if (!Number.isInteger(handbookNo) || handbookNo < 1 || handbookNo > MAX_HANDBOOK_NO) return false;
  const { rows } = await client.query(`select 1 from test_areas where handbook_no = $1 for key share`, [handbookNo]);
  return rows.length > 0;
}

function blockedMessage(chapterCount: number) {
  return `This section still has ${chapterCount} chapter${
    chapterCount === 1 ? "" : "s"
  }. Move or delete them before deleting the section.`;
}
