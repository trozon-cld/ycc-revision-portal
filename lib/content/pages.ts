import { pool } from "@/lib/db/pool";
import { CHAPTER_NUMBER, chapterNumber, sectionLetter } from "@/lib/handbook/structure";
import { getSignedUrls, isStorageConfigured } from "@/lib/storage/storage";
import { isUuid } from "@/lib/ids";
import { OWN_HANDBOOK_SQL, ownHandbookName, taggedChapter, taggedSection } from "@/lib/handbook/handbooks";
import { PICTURE_LINK_SECONDS, type ResolvedMedia } from "./book";

// Server-only reads for Handbook pages and their pictures (admin and candidate pages).

export type ChapterContext = {
  id: string;
  title: string;
  number: string;
  sectionLabel: string;
  chapterLabel: string;
  // For breadcrumbs: with the Handbook's name when it isn't the shared one.
  staffSectionLabel: string;
  staffChapterLabel: string;
  handbookNo: number;
  status: "draft" | "published";
};

export async function getChapterContext(chapterId: string): Promise<ChapterContext | null> {
  if (!isUuid(chapterId)) return null;
  const { rows } = await pool.query<{ id: string; title: string; status: "draft" | "published"; number: number; section_position: number; section_title: string; handbook_no: number; own: string[] | null }>(
    `select * from (
       select c.id, c.title, c.status, s.position as section_position, s.title as section_title, s.handbook_no, ${OWN_HANDBOOK_SQL} as own,
              ${CHAPTER_NUMBER} as number
       from chapters c join sections s on s.id = c.section_id
     ) ranked
     where id = $1`,
    [chapterId]
  );
  const row = rows[0];
  if (!row) return null;
  const number = chapterNumber(row.number);
  const own = ownHandbookName(row.own);
  const sectionLabel = `${sectionLetter(row.section_position)} · ${row.section_title}`;
  const chapterLabel = `${number} ${row.title}`;
  return {
    id: row.id,
    title: row.title,
    number,
    sectionLabel,
    chapterLabel,
    staffSectionLabel: taggedSection(sectionLabel, own),
    staffChapterLabel: taggedChapter(chapterLabel, own),
    handbookNo: row.handbook_no,
    status: row.status,
  };
}

// Full-size pictures for the reader, keyed by media id; `thumbIds` also get their small copy.
// Everything is signed in one storage request.
export async function resolveMedia(mediaIds: string[], thumbIds: string[] = []): Promise<ResolvedMedia> {
  const ids = [...new Set([...mediaIds, ...thumbIds])].filter(isUuid);
  if (ids.length === 0) return {};
  const { rows } = await pool.query<{ id: string; storage_path: string; thumb_path: string; width: number; height: number; alt_text: string }>(
    `select id, storage_path, thumb_path, width, height, alt_text from media where id = any($1::uuid[])`,
    [ids]
  );
  if (!isStorageConfigured() || rows.length === 0) return {};
  const withThumb = new Set(thumbIds);
  const urls = await getSignedUrls(
    [...rows.map((row) => row.storage_path), ...rows.filter((row) => withThumb.has(row.id)).map((row) => row.thumb_path)],
    PICTURE_LINK_SECONDS
  );
  const media: ResolvedMedia = {};
  for (const row of rows) {
    const src = urls.get(row.storage_path);
    const thumb = withThumb.has(row.id) ? urls.get(row.thumb_path) : undefined;
    if (src) media[row.id] = { src, width: row.width, height: row.height, alt: row.alt_text, ...(thumb ? { thumb } : {}) };
  }
  return media;
}
