import type { ResolvedMedia } from "@/lib/content/book";
import type { ClientQuestion } from "@/lib/questions/public";
import type { NextStep, TopicResult } from "./results";

// Mock test shapes shared by the server and the browser. Pure types and constants only.

// A full mock test, as in the real test: 50 questions in 45 minutes.
export const MOCK_QUESTIONS = 50;
export const MOCK_MINUTES = 45;
// Questions a specialist test type's mock takes from its own chapters (CITB doesn't publish the split).
export const MOCK_SPECIALIST_QUESTIONS = 8;
// Readiness target: 45 of 50 (90%), never described as a pass.
export const READINESS_TARGET = 0.9;
// Tests that keep their questions and answers for review; older ones keep totals only.
export const MOCK_KEEP_ANSWERS = 10;
// Answers arriving this long after the deadline still count (slow networks).
export const SAVE_GRACE_SECONDS = 10;
// Tests a candidate can start in any hour (a real one takes up to 45 minutes); stops scripted piles of records.
export const MOCK_STARTS_PER_HOUR = 10;

// Time for a test of `total` questions: the full test's pace, rounded up to whole minutes.
export function mockMinutes(total: number): number {
  return Math.max(1, Math.ceil((total * MOCK_MINUTES) / MOCK_QUESTIONS));
}

// A score as a whole percentage (0 when nothing counted).
export function scorePercent(right: number, outOf: number): number {
  return outOf > 0 ? Math.round((right / outOf) * 100) : 0;
}

// How much is done, as a whole percentage rounded down: 100% only once everything is done.
export function donePercent(done: number, total: number): number {
  return total > 0 ? Math.floor((done / total) * 100) : 0;
}

// "36 of 50 (72%)".
export function scoreText(right: number, outOf: number): string {
  return `${right} of ${outOf} correct (${scorePercent(right, outOf)}%)`;
}

// "32 minutes left", for pages that show the time without a running clock.
export function timeLeftText(seconds: number): string {
  if (seconds < 60) return "Less than a minute left";
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"} left`;
}

export type MockEnd = "submitted" | "time_up" | "away" | "moved";

// The start page: what a test would hold now, and the one in progress if any.
export type MockHome = {
  testTypeName: string;
  // Questions a new test would have (up to 50) and its time.
  size: number;
  minutes: number;
  open: OpenMock | null;
};

export type OpenMock = { id: string; total: number; answered: number; secondsLeft: number };

// A test in progress, as the test screen gets it: every question without its answer.
export type MockRun = {
  attemptId: string;
  total: number;
  position: number;
  secondsLeft: number;
  // A question deleted from the bank since the start is null.
  questions: (ClientQuestion | null)[];
  // Same order as `questions`; null = not answered.
  responses: unknown[];
  flags: boolean[];
  media: ResolvedMedia;
};

// A test that has ended, as its results page shows it. Topics are chapters, in Handbook order.
// Results by chapter, grouped by the book's sections. Per question (wrong/not answered split, question list) only
// while the test's answers are kept; older tests have right and out-of only.
export type MockChapterQuestion = { position: number; mark: MockMark };
export type MockChapterResult = TopicResult & { unanswered: number | null; questions: MockChapterQuestion[] | null };
export type MockSectionResult = { key: string; label: string; right: number; outOf: number; chapters: MockChapterResult[] };

export type MockResults = {
  how: MockEnd;
  rightCount: number;
  outOf: number;
  answered: number;
  total: number;
  secondsTaken: number;
  topics: TopicResult[];
  weakest: TopicResult[];
  next: NextStep;
  // Only the newest tests keep their questions and answers for review.
  answersKept: boolean;
  // Wrong or unanswered questions that can be practised now (in the current test type's Practice).
  practiceCount: number;
  sections: MockSectionResult[];
  // Chapters of the test's book that had no questions in this test.
  notInTest: string[];
  // The test's test type is still the candidate's current one (practice links only then).
  sameTestType: boolean;
  testTypeName: string;
  // Its test area's booking link (the Well prepared panel's button), if set.
  bookingUrl: string | null;
};

// An ended test in the candidate's history.
export type MockHistoryEntry = { id: string; endedAt: string; how: MockEnd; rightCount: number; outOf: number; secondsTaken: number };
export type MockHistory = { count: number; best: MockHistoryEntry | null; items: MockHistoryEntry[]; average: number | null; averagePercent: number | null };

export type MockMark = "R" | "W" | "U";

// One question of an ended test, with the candidate's answer and the correct one.
export type MockReviewItem = {
  position: number;
  mark: MockMark;
  flaggedInTest: boolean;
  chapterId: string;
  chapterLabel: string;
  question: ClientQuestion;
  response: unknown;
  answer: unknown;
  explanation: string | null;
  // Flag for review in Practice: its current state, or null where the question isn't in Practice now.
  practiceFlag: boolean | null;
};

export type MockReview = { kept: boolean; total: number; items: MockReviewItem[]; media: ResolvedMedia };

export type MockChange = { position: number; response?: unknown; flagged?: boolean };
export type MockSaveReply = { ok: true; secondsLeft: number } | { ok: false; reason: "ended" | "invalid" };

// Past tests shown at first on the Mock test page, and how many more each "Show more" adds.
export const MOCK_HISTORY_STEP = 10;
