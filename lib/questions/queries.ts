import type { Pool, PoolClient } from "pg";
import { pool } from "@/lib/db/pool";
import { OWN_HANDBOOK_SQL, ownHandbookName, taggedChapter, taggedSection } from "@/lib/handbook/handbooks";
import { CHAPTER_NUMBER, HANDBOOK_ORDER, HANDBOOK_PLACE, chapterNumber, sectionLetter } from "@/lib/handbook/structure";
import { sourceSearchPattern } from "@/lib/content/import/format";
import { escapeLike } from "@/lib/db/like";
import { NEEDS_AREAS_SQL } from "./areas";
import { parseQuestionRef } from "./labels";
import type { QuestionStatus, QuestionType, StoredQuestion } from "./types";

// Server-only reads for the question bank.

export const BANK_PAGE_SIZE = 50;

export type BankFilters = {
  search: string;
  sectionId: string | null;
  chapterId: string | null;
  // Questions whose chapter this test type includes.
  testTypeId: string | null;
  type: QuestionType | null;
  status: QuestionStatus | null;
  // Tap the area / Choose the area drafts whose areas aren't drawn yet.
  needsAreas: boolean;
};

export type BankRow = {
  id: string;
  refNo: number;
  type: QuestionType;
  status: QuestionStatus;
  stemText: string;
  hasPicture: boolean;
  chapterLabel: string;
  // Chapter number of the Handbook page order this question is placed in, if any.
  bookChapter: string | null;
  inPractice: boolean;
  inMock: boolean;
  needsAreas: boolean;
};

// `label` as candidates see it; `fullLabel` (section: `group`) names the Handbook too when it isn't the shared one.
export type ChapterOption = { id: string; label: string; fullLabel: string };
export type SectionOptions = { id: string; label: string; group: string; handbookNo: number; chapters: ChapterOption[] };

const NUMBERED_CHAPTERS = `
  numbered as (
    select c.id, c.title, c.section_id, ${HANDBOOK_PLACE} as place, ${OWN_HANDBOOK_SQL} as own,
           ${CHAPTER_NUMBER} as number
    from chapters c join sections s on s.id = c.section_id
  )`;

// One filter, shared by the count and the page, so both always agree.
const BANK_WHERE = `
  where ($1::uuid is null or n.section_id = $1)
    and ($2::uuid is null or q.chapter_id = $2)
    and ($3::text is null or q.type = $3)
    and ($4::content_status is null or q.status = $4)
    and ($5 = '' or q.stem_text ilike '%' || $5 || '%' escape '\\' or q.ref_no = $6::int or q.source_key ~* $8::text)
    and ($7::uuid is null or exists (select 1 from test_type_chapters cc where cc.test_type_id = $7 and cc.chapter_id = q.chapter_id))
    and (not $9::boolean or ${NEEDS_AREAS_SQL})`;

function bankValues(filters: BankFilters) {
  const search = filters.search.trim().slice(0, 100);
  return [filters.sectionId, filters.chapterId, filters.type, filters.status, escapeLike(search), search ? parseQuestionRef(search) : null, filters.testTypeId,
    sourceSearchPattern(search), filters.needsAreas];
}

export async function countBankQuestions(filters: BankFilters): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(
    `with ${NUMBERED_CHAPTERS} select count(*)::int as count from questions q join numbered n on n.id = q.chapter_id ${BANK_WHERE}`,
    bankValues(filters)
  );
  return rows[0].count;
}

// One page of the bank; `page` must already be within range (see pageFromParam).
export async function listBankQuestions(filters: BankFilters, page: number): Promise<BankRow[]> {
  const { rows } = await pool.query<{
    id: string;
    ref_no: number;
    type: QuestionType;
    status: QuestionStatus;
    stem_text: string;
    has_picture: boolean;
    chapter_number: number;
    chapter_title: string;
    own: string[] | null;
    book_chapter: number | null;
    in_practice: boolean;
    in_mock: boolean;
    needs_areas: boolean;
  }>(
    `with ${NUMBERED_CHAPTERS}
     select q.id, q.ref_no, q.type, q.status, q.stem_text, q.stem_media_id is not null as has_picture, ${NEEDS_AREAS_SQL} as needs_areas,
            n.number as chapter_number, n.title as chapter_title, n.own, hn.number as book_chapter,
            q.in_practice, q.in_mock
     from questions q
     join numbered n on n.id = q.chapter_id
     left join handbook_items hi on hi.question_id = q.id
     left join numbered hn on hn.id = hi.chapter_id
     ${BANK_WHERE}
     order by n.place, q.ref_no
     limit $10 offset $11`,
    [...bankValues(filters), BANK_PAGE_SIZE, (page - 1) * BANK_PAGE_SIZE]
  );
  return rows.map((row) => ({
    id: row.id,
    refNo: row.ref_no,
    type: row.type,
    status: row.status,
    stemText: row.stem_text,
    hasPicture: row.has_picture,
    chapterLabel: taggedChapter(`${chapterNumber(row.chapter_number)} ${row.chapter_title}`, ownHandbookName(row.own)),
    bookChapter: row.book_chapter === null ? null : chapterNumber(row.book_chapter),
    inPractice: row.in_practice,
    inMock: row.in_mock,
    needsAreas: row.needs_areas,
  }));
}

export async function countQuestions(): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(`select count(*)::int as count from questions`);
  return rows[0].count;
}

// Sections with their chapters, in book order, for the filters.
export async function listChapterOptions(): Promise<SectionOptions[]> {
  const { rows } = await pool.query<{
    section_id: string;
    section_position: number;
    section_title: string;
    handbook_no: number;
    own: string[] | null;
    chapter_id: string | null;
    chapter_title: string | null;
    number: number | null;
  }>(
    `select s.id as section_id, s.position as section_position, s.title as section_title, s.handbook_no, ${OWN_HANDBOOK_SQL} as own,
            c.id as chapter_id, c.title as chapter_title,
            case when c.id is null then null
                 else row_number() over (partition by c.id is null, s.handbook_no order by s.position, c.position)::int end as number
     from sections s left join chapters c on c.section_id = s.id
     order by ${HANDBOOK_ORDER}`
  );
  const sections: SectionOptions[] = [];
  for (const row of rows) {
    const own = ownHandbookName(row.own);
    let section = sections.at(-1);
    if (!section || section.id !== row.section_id) {
      const label = `${sectionLetter(row.section_position)} · ${row.section_title}`;
      section = { id: row.section_id, label, group: taggedSection(label, own), handbookNo: row.handbook_no, chapters: [] };
      sections.push(section);
    }
    if (row.chapter_id && row.number !== null) {
      const label = `${chapterNumber(row.number)} ${row.chapter_title}`;
      section.chapters.push({ id: row.chapter_id, label, fullLabel: taggedChapter(label, own) });
    }
  }
  return sections;
}

type QuestionRow = {
  id: string;
  ref_no: number;
  chapter_id: string;
  type: QuestionType;
  status: QuestionStatus;
  stem_text: string;
  stem_media_id: string | null;
  stem_media_size: StoredQuestion["stemMediaSize"];
  stem_media_align: StoredQuestion["stemMediaAlign"];
  content: unknown;
  answer: unknown;
  explanation: string | null;
  in_practice: boolean;
  in_mock: boolean;
  content_version: number;
};

const QUESTION_COLUMNS = `id, ref_no, chapter_id, type, status, stem_text, stem_media_id, stem_media_size, stem_media_align,
            content, answer, explanation, in_practice, in_mock, content_version`;

function toStoredQuestion(row: QuestionRow): StoredQuestion {
  return {
    id: row.id,
    refNo: row.ref_no,
    chapterId: row.chapter_id,
    type: row.type,
    status: row.status,
    stemText: row.stem_text,
    stemMediaId: row.stem_media_id,
    stemMediaSize: row.stem_media_size,
    stemMediaAlign: row.stem_media_align,
    content: row.content,
    answer: row.answer,
    explanation: row.explanation,
    inPractice: row.in_practice,
    inMock: row.in_mock,
    version: row.content_version,
  };
}

// Reads and row-locks one question inside a transaction, for the change that follows.
export async function readQuestionForUpdate(client: PoolClient, id: string): Promise<StoredQuestion | null> {
  const { rows } = await client.query<QuestionRow>(`select ${QUESTION_COLUMNS} from questions where id = $1 for update`, [id]);
  return rows[0] ? toStoredQuestion(rows[0]) : null;
}

// A chapter's draft questions, in Q-number order; row-locked when read inside a transaction for a change.
export async function readChapterDraftQuestions(db: Pool | PoolClient, chapterId: string, lock: boolean): Promise<StoredQuestion[]> {
  const { rows } = await db.query<QuestionRow>(
    `select ${QUESTION_COLUMNS} from questions where chapter_id = $1 and status = 'draft' order by ref_no${lock ? " for update" : ""}`,
    [chapterId]
  );
  return rows.map(toStoredQuestion);
}
