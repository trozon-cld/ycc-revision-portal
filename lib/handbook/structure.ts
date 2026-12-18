import type { PoolClient } from "pg";
import { TITLE_MAX_LENGTH } from "@/lib/limits";
import { cleanLine } from "@/lib/text";
import type { FormState } from "@/lib/forms";

export type StructureActionState = FormState;

export const MAX_SECTIONS = 26;

// Test areas with the same Handbook number share its sections and chapters (0045). 1: General and Specialist.
export const SHARED_HANDBOOK = 1;
export const MAX_HANDBOOK_NO = 32767;

// The Handbook page opened on one Handbook; the shared one is its default.
export const handbookPath = (no: number) => (no === SHARED_HANDBOOK ? "/admin/handbook" : `/admin/handbook?handbook=${no}`);

// For queries with `chapters c join sections s`: Handbook order, a chapter's place in it, and its
// fixed number within its own Handbook.
export const HANDBOOK_ORDER = "s.handbook_no, s.position, c.position";
export const HANDBOOK_PLACE = `(row_number() over (order by ${HANDBOOK_ORDER}))::int`;
export const CHAPTER_NUMBER = "(row_number() over (partition by s.handbook_no order by s.position, c.position))::int";

// Serialises every change to the items' order within chapters; reads are not blocked.
export async function lockHandbookOrder(client: PoolClient) {
  await client.query(`lock table handbook_items in share row exclusive mode`);
}

// Serialises every change to section/chapter order; reads are not blocked.
export async function lockHandbookStructure(client: PoolClient) {
  await client.query(`lock table sections, chapters in share row exclusive mode`);
}

export function normaliseTitle(value: FormDataEntryValue | string | null | undefined): string {
  return cleanLine(value);
}

export function validateTitle(title: string, noun: "Section" | "Chapter" | "Page"): string | null {
  if (!title) return `${noun} title is required.`;
  if (title.length > TITLE_MAX_LENGTH) return `${noun} title must be ${TITLE_MAX_LENGTH} characters or fewer.`;
  return null;
}

export function sectionLetter(position: number): string {
  return String.fromCharCode(64 + position);
}

export function chapterNumber(number: number): string {
  return String(number).padStart(2, "0");
}

// Chapters as a reader numbers them: across their Handbook (staff lists), or within a test type's book
// (its linked chapters, drafts included), so a specialist chapter is 17. Chapters outside that book get no number.
export function numberedChapters(testTypeParam?: string): string {
  const columns = `c.id, c.title, c.status, s.position as section_position, s.title as section_title,
         ${HANDBOOK_PLACE} as place`;
  if (!testTypeParam) {
    return `numbered as (
  select ${columns}, ${CHAPTER_NUMBER} as number
  from chapters c join sections s on s.id = c.section_id
)`;
  }
  return `numbered as (
  select ${columns},
         case when tc.chapter_id is null then null
              else (row_number() over (partition by tc.chapter_id is null order by s.position, c.position))::int end as number
  from chapters c join sections s on s.id = c.section_id
  left join test_type_chapters tc on tc.chapter_id = c.id and tc.test_type_id = ${testTypeParam}
)`;
}

// "17 Supervisory"; a chapter outside the book shows its title alone.
export const chapterLabel = (row: { number: number | null; title: string }) =>
  row.number === null ? row.title : `${chapterNumber(row.number)} ${row.title}`;
