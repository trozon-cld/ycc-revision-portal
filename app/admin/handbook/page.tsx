import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guard";
import { CONTENT_EDITORS } from "@/lib/auth/content-editors";
import { pool } from "@/lib/db/pool";
import { loadHandbooks } from "@/lib/handbook/handbooks";
import { loadTestAreas, loadChapterTestTypeIds, type TestAreaOption } from "@/lib/handbook/test-types";
import { CHAPTER_NUMBER, HANDBOOK_ORDER, chapterNumber, sectionLetter } from "@/lib/handbook/structure";
import { Badge } from "@/components/admin/badge";
import { PageHeader } from "@/components/admin/page-header";
import { buttonClass, linkClass } from "@/components/admin/styles";
import { Cell, Row, Table } from "@/components/admin/table";
import { countOf } from "@/lib/format";
import { ChapterRowActions, NewChapterButton } from "./chapter-row-actions";
import { NewSectionButton, SectionRowActions, type SectionOption } from "./section-row-actions";
import { loadStructureLockView } from "@/lib/handbook/structure-lock";
import { LANGUAGES_MANAGE_PATH } from "@/lib/voice/language-tabs";
import { StructureLockBar } from "./structure-lock-bar";

export const metadata: Metadata = { title: "Handbook" };

interface SectionRow {
  id: string;
  position: number;
  title: string;
  linked_to_all: boolean;
  handbook_no: number;
}

interface ChapterRow {
  id: string;
  section_id: string;
  position: number;
  number: number;
  title: string;
  status: "draft" | "published";
  page_count: number;
  question_count: number;
  item_count: number;
  draft_count: number;
  studying: number;
}

export default async function HandbookPage() {
  await requireRole(CONTENT_EDITORS);

  const [{ rows: sections }, { rows: chapters }, testAreas, chapterTestTypes, lock, handbooks] = await Promise.all([
    pool.query<SectionRow>(`select id, position, title, linked_to_all, handbook_no from sections order by handbook_no, position`),
    pool.query<ChapterRow>(
      `select c.id, c.section_id, c.position, c.title, c.status,
              ${CHAPTER_NUMBER} as number,
              (select count(*) from handbook_items i where i.chapter_id = c.id and i.content_page_id is not null)::int as page_count,
              (select count(*) from questions q where q.chapter_id = c.id)::int as question_count,
              (select count(*) from handbook_items i where i.chapter_id = c.id)::int as item_count,
              (select count(*) from handbook_items i
                 left join content_pages p on p.id = i.content_page_id
                 left join questions q on q.id = i.question_id
                 where i.chapter_id = c.id and coalesce(p.status, q.status) <> 'published')::int as draft_count,
              (select count(*) from users u join test_type_chapters l on l.test_type_id = u.current_test_type_id
                 where u.role = 'candidate' and l.chapter_id = c.id)::int as studying
       from chapters c
       join sections s on s.id = c.section_id
       order by ${HANDBOOK_ORDER}`
    ),
    loadTestAreas(),
    loadChapterTestTypeIds(),
    loadStructureLockView(),
    loadHandbooks(pool),
  ]);
  const several = handbooks.length > 1;

  const sectionOptions: SectionOption[] = sections.map((section) => ({
    id: section.id,
    label: `${sectionLetter(section.position)} · ${section.title}`,
    linkedToAll: section.linked_to_all,
    handbookNo: section.handbook_no,
  }));

  return (
    <>
      <PageHeader
        title="Handbook"
        description={`${countOf(sections.length, "section")} · ${countOf(chapters.length, "chapter")}`}
        actions={
          <>
            <Link href="/admin/handbook/preview" className={buttonClass("secondary")}>
              Preview book
            </Link>
            <Link href={LANGUAGES_MANAGE_PATH} className={buttonClass("secondary")}>
              Languages and Audio
            </Link>
            {!lock.locked && (
              <>
                <NewSectionButton handbooks={handbooks} />
                <NewChapterButton sections={sectionOptions} testAreas={testAreas} handbooks={handbooks} />
              </>
            )}
          </>
        }
      />

      <StructureLockBar lock={lock} />

      {several && (
        <nav aria-label="Handbooks" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {handbooks.map((handbook) => (
            <a key={handbook.no} href={`#handbook-${handbook.no}`} className={linkClass}>
              {handbook.name}
            </a>
          ))}
        </nav>
      )}

      {handbooks.map((handbook) => {
        const own = sections.filter((section) => section.handbook_no === handbook.no);
        const list = (
          <HandbookSections
            sections={own}
            options={sectionOptions.filter((option) => option.handbookNo === handbook.no)}
            chapters={chapters}
            testAreas={testAreas.filter((testArea) => testArea.handbookNo === handbook.no)}
            chapterTestTypes={chapterTestTypes}
            locked={lock.locked}
            perHandbook={several}
          />
        );
        if (!several) return <Fragment key={handbook.no}>{list}</Fragment>;
        const chapterCount = chapters.filter((chapter) => own.some((section) => section.id === chapter.section_id)).length;
        return (
          <section key={handbook.no} id={`handbook-${handbook.no}`} aria-labelledby={`handbook-${handbook.no}-heading`} className="mb-10 scroll-mt-20">
            <div className="mb-4 border-b border-slate-300 pb-2">
              <h2 id={`handbook-${handbook.no}-heading`} className="text-lg font-semibold text-ink [overflow-wrap:anywhere]">
                {handbook.name}
              </h2>
              <p className="text-sm text-slate-600">{`${countOf(own.length, "section")} · ${countOf(chapterCount, "chapter")}`}</p>
            </div>
            {list}
          </section>
        );
      })}
    </>
  );
}

// One Handbook's sections and chapters. With more than one Handbook each has its own heading above.
function HandbookSections({
  sections,
  options,
  chapters,
  testAreas,
  chapterTestTypes,
  locked,
  perHandbook,
}: {
  sections: SectionRow[];
  // The same sections, in the same order.
  options: SectionOption[];
  chapters: ChapterRow[];
  testAreas: TestAreaOption[];
  chapterTestTypes: Map<string, string[]>;
  locked: boolean;
  perHandbook: boolean;
}) {
  const testTypeTotal = testAreas.reduce((sum, testArea) => sum + testArea.testTypes.length, 0);
  const Heading = perHandbook ? "h3" : "h2";
  return (
    <>
      {sections.length === 0 && (
        <p className="rounded-lg border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-600">
          No sections yet. Add a section, then add chapters to it.
        </p>
      )}

      <div className="space-y-8">
        {sections.map((section, sectionIndex) => {
          const sectionChapters = chapters.filter((chapter) => chapter.section_id === section.id);
          const headingId = `section-${section.id}`;
          const option = options[sectionIndex];
          const label = option.label;
          const withoutTestType = sectionChapters.filter((chapter) => !chapterTestTypes.get(chapter.id)?.length).length;

          return (
            <section key={section.id} aria-labelledby={headingId}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Heading id={headingId} className="text-base font-semibold text-ink [overflow-wrap:anywhere]">
                    {label}
                  </Heading>
                  <p className="text-sm text-slate-600">
                    {countOf(sectionChapters.length, "chapter")}
                    {section.linked_to_all && " · In every test type"}
                    {/* A section is in the book once one of its chapters is published. */}
                    {!sectionChapters.some((chapter) => chapter.status === "published") && " · Not in the book yet"}
                    {withoutTestType > 0 && (
                      <span className="font-medium text-warn-strong">
                        {" · "}
                        {withoutTestType === 1 ? "1 chapter isn't" : `${withoutTestType} chapters aren't`} in any test type
                      </span>
                    )}
                  </p>
                </div>
                {!locked && (
                <SectionRowActions
                  id={section.id}
                  label={label}
                  title={section.title}
                  chapterCount={sectionChapters.length}
                  linkedToAll={section.linked_to_all}
                  isFirst={sectionIndex === 0}
                  isLast={sectionIndex === sections.length - 1}
                  perHandbook={perHandbook}
                />
                )}
              </div>

              <Table
                columns={["Chapter", "Pages", "Questions", "Test types", "Status", ""]}
                widths={["", "md:w-20", "md:w-24", "md:w-28", "md:w-44", "md:w-14"]}
                isEmpty={sectionChapters.length === 0}
                emptyMessage="No chapters in this section yet."
              >
                {sectionChapters.map((chapter, index) => (
                  <Row key={chapter.id}>
                    <Cell kind="primary">
                      <span className="mr-1 font-mono text-slate-600 tabular-nums">{chapterNumber(chapter.number)}</span>{" "}
                      <Link
                        href={`/admin/handbook/chapters/${chapter.id}`}
                        className="text-ink underline-offset-2 hover:text-primary hover:underline"
                      >
                        {chapter.title}
                      </Link>
                    </Cell>
                    <Cell label="Pages">{chapter.page_count}</Cell>
                    <Cell label="Questions">{chapter.question_count}</Cell>
                    <Cell label="Test types">
                      <TestTypeCount linked={chapterTestTypes.get(chapter.id)?.length ?? 0} total={testTypeTotal} />
                    </Cell>
                    <Cell label="Status">
                      <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1 md:justify-start">
                        <Badge tone={chapter.status === "published" ? "success" : "neutral"}>
                          {chapter.status === "published" ? "Published" : "Draft"}
                        </Badge>
                        <Readiness status={chapter.status} items={chapter.item_count} drafts={chapter.draft_count} />
                      </span>
                    </Cell>
                    <Cell kind="actions">
                      <ChapterRowActions
                        id={chapter.id}
                        title={chapter.title}
                        number={chapterNumber(chapter.number)}
                        isFirst={index === 0}
                        isLast={index === sectionChapters.length - 1}
                        otherSections={options.filter((other) => other.id !== section.id)}
                        pageCount={chapter.page_count}
                        questionCount={chapter.question_count}
                        itemCount={chapter.item_count}
                        draftCount={chapter.draft_count}
                        status={chapter.status}
                        testAreas={testAreas}
                        testTypeIds={chapterTestTypes.get(chapter.id) ?? []}
                        linking={option}
                        studying={chapter.studying}
                        locked={locked}
                      />
                    </Cell>
                  </Row>
                ))}
              </Table>
            </section>
          );
        })}
      </div>
    </>
  );
}

function TestTypeCount({ linked, total }: { linked: number; total: number }) {
  if (linked === 0) return <Badge tone="warning">None</Badge>;
  return <>{linked === total ? `All ${total}` : `${linked} of ${total}`}</>;
}

// Whether a draft chapter can be published, or what a published one is missing.
function Readiness({ status, items, drafts }: { status: "draft" | "published"; items: number; drafts: number }) {
  const itemsWord = (n: number) => (n === 1 ? "1 item is a draft" : `${n} items are drafts`);
  if (status === "published") {
    if (items === 0) return <span className="text-sm font-medium text-warn-strong">No pages or questions</span>;
    if (drafts > 0) return <span className="text-sm font-medium text-warn-strong">{itemsWord(drafts)}</span>;
    return null;
  }
  if (items === 0) return <span className="text-sm text-slate-600">Empty</span>;
  if (drafts > 0) return <span className="text-sm text-slate-600">{drafts} of {items} items are drafts</span>;
  return <span className="text-sm font-medium text-ok-strong">Ready to publish</span>;
}
