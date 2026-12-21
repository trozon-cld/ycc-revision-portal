import { pool } from "@/lib/db/pool";

// `studying`: candidates whose current test type it is (they see its chapters now).
export type TestAreaOption = { id: string; label: string; handbookNo: number; testTypes: { id: string; name: string; studying: number }[] };

// Every test type under its test area, in test area order, for the chapter-side test type pickers.
export async function loadTestAreas(): Promise<TestAreaOption[]> {
  const { rows } = await pool.query<{ test_area_id: string; test_area_name: string; handbook_no: number; id: string | null; name: string | null; studying: number }>(
    `select g.id as test_area_id, g.name as test_area_name, g.handbook_no, c.id, c.name,
            (select count(*) from users u where u.role = 'candidate' and u.current_test_type_id = c.id)::int as studying
     from test_areas g
     left join test_types c on c.test_area_id = g.id
     order by g.position, c.position`
  );
  const testAreas: TestAreaOption[] = [];
  for (const row of rows) {
    let testArea = testAreas.find((item) => item.id === row.test_area_id);
    if (!testArea) {
      testArea = { id: row.test_area_id, label: row.test_area_name, handbookNo: row.handbook_no, testTypes: [] };
      testAreas.push(testArea);
    }
    if (row.id && row.name) testArea.testTypes.push({ id: row.id, name: row.name, studying: row.studying });
  }
  return testAreas;
}

// Which test types include each chapter.
export async function loadChapterTestTypeIds(chapterIds?: string[]): Promise<Map<string, string[]>> {
  const { rows } = await pool.query<{ chapter_id: string; test_type_id: string }>(
    `select chapter_id, test_type_id from test_type_chapters
     where $1::uuid[] is null or chapter_id = any($1::uuid[])`,
    [chapterIds ?? null]
  );
  const links = new Map<string, string[]>();
  for (const row of rows) links.set(row.chapter_id, [...(links.get(row.chapter_id) ?? []), row.test_type_id]);
  return links;
}

// "A, B and 3 more": keeps log details and notes short.
export function listNames(names: string[], max = 8): string {
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}
