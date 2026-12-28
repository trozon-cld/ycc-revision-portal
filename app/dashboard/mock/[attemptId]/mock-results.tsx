import Link from "next/link";
import { countOf, formatDuration } from "@/lib/format";
import { MOCK_KEEP_ANSWERS, READINESS_TARGET, scorePercent, type MockEnd, type MockResults } from "@/lib/mock/types";
import { PageBody } from "@/components/candidate/page-body";
import { CARD, ERROR_BOX, NOTE_BOX, PAGE_TITLE, PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_TITLE } from "@/components/candidate/buttons";
import { ArrivalHeading } from "@/components/candidate/arrival-heading";
import { ChapterSummary } from "./chapter-summary";
import { practiseMockMisses } from "@/app/dashboard/practice/actions";
import { RetryForm } from "@/app/dashboard/practice/[sessionId]/retry-button";
import { ScoreHeadline } from "@/components/candidate/score-headline";
import { WellPrepared } from "@/components/candidate/well-prepared";

const ENDINGS: Record<MockEnd, { title: string; text: string }> = {
  submitted: { title: "Test submitted", text: "Your mock test has been submitted." },
  time_up: { title: "Time ran out", text: "Time ran out. Your test has been submitted automatically." },
  away: { title: "Time ran out", text: "Time ran out while you were away. Your test was submitted with the answers you’d saved." },
  moved: { title: "Test ended", text: "Your test type was changed, so this test was ended with the answers you’d saved." },
};

// A mock test's results: score, readiness, counts, time, the recommended next step and results by chapter.
export function MockResultsView({ attemptId, results, practiceUnavailable }: { attemptId: string; results: MockResults; practiceUnavailable: boolean }) {
  const ending = ENDINGS[results.how];
  const share = results.outOf > 0 ? results.rightCount / results.outOf : 0;
  const target = Math.round(READINESS_TARGET * 100);
  const ready = share >= READINESS_TARGET;
  const wrong = results.answered - results.rightCount;
  const unanswered = results.outOf - results.answered;
  const removed = results.total - results.outOf;
  const { next } = results;

  return (
    <PageBody>
      <div className="max-w-3xl">
        <ArrivalHeading className={`${PAGE_TITLE}`}>{ending.title}</ArrivalHeading>
        <p className="mt-3 text-base leading-relaxed text-ink">{ending.text}</p>

        {ready && (
          <div className="mt-5 lg:mt-6">
            <WellPrepared
              id="well-prepared-heading"
              title="Congratulations, you’re well prepared!"
              text={`You scored ${results.rightCount} of ${results.outOf} (${scorePercent(results.rightCount, results.outOf)}%) in this ${results.testTypeName} mock test.`}
              bookingUrl={results.bookingUrl}
            />
          </div>
        )}

        <section aria-labelledby="score-heading" className={`mt-5 lg:mt-6 ${CARD} p-4 lg:p-5`}>
          <ScoreHeadline right={results.rightCount} outOf={results.outOf} percent={scorePercent(results.rightCount, results.outOf)} fill={share} />
          <p
            className={`mt-4 rounded-xl border-l-4 px-4 py-3 text-base font-semibold ${
              ready ? "border-ok bg-ok-bg text-ok-strong" : "border-primary bg-primary/5 text-ink"
            }`}
          >
            {ready ? `You reached the ${target}% readiness target.` : `Not yet at the ${target}% readiness target.`}
          </p>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              ["Correct", results.rightCount],
              ["Incorrect", wrong],
              ["Not answered", unanswered],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-fill px-2 py-3">
                <dt className="text-base text-muted">{label}</dt>
                <dd className={`${SECTION_TITLE}`}>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-base text-ink">
            <span className="font-semibold">Time taken:</span> {formatDuration(results.secondsTaken)}
          </p>
          {removed > 0 && (
            <p className="mt-3 text-base text-muted">
              {countOf(removed, "question was", "questions were")} removed during the test, so {removed === 1 ? "it doesn’t" : "they don’t"} count.
            </p>
          )}
        </section>

        {results.topics.length > 0 && <ChapterSummary attemptId={attemptId} results={results} />}

        {practiceUnavailable && (
          <p role="alert" className={`mt-4 ${ERROR_BOX}`}>
            These questions can’t be practised right now. Try a new practice instead.
          </p>
        )}
        {results.answersKept ? (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <Link href={`/dashboard/mock/${attemptId}/review`} className={`${SECONDARY_BUTTON} w-full sm:w-auto`}>
              See your answers
            </Link>
            {results.practiceCount > 0 && (
              <RetryForm
                action={practiseMockMisses}
                field="attemptId"
                value={attemptId}
                count={results.practiceCount}
                secondary
                label={`Practise the ${countOf(results.practiceCount, "question")} you missed`}
              />
            )}
          </div>
        ) : (
          <p className="mt-4 text-base text-muted">Answers are kept for your {MOCK_KEEP_ANSWERS} newest mock tests, so this one can’t be reviewed question by question.</p>
        )}

        <section aria-labelledby="next-heading" className={`mt-5 lg:mt-6 ${NOTE_BOX} p-4 lg:p-5`}>
          <h2 id="next-heading" className={`${SECTION_TITLE}`}>
            Recommended next step
          </h2>
          {next.kind === "chapters" ? (
            <>
              <p className="mt-2 text-base text-ink">Practise your weakest {results.weakest.length === 1 ? "chapter" : "chapters"}:</p>
              <ul className="mt-2 flex flex-col gap-1 text-base text-ink">
                {results.weakest.map((topic) => (
                  <li key={topic.id} className="[overflow-wrap:anywhere]">
                    <span className="font-semibold">{topic.label}</span> ({topic.right} of {topic.outOf} correct)
                  </li>
                ))}
              </ul>
              <Link
                href={`/dashboard/practice?${next.chapterIds.map((id) => `chapter=${id}`).join("&")}`}
                className={`${PRIMARY_BUTTON} mt-4 w-full sm:w-auto`}
              >
                Practise {results.weakest.length === 1 ? "this chapter" : "these chapters"}
              </Link>
            </>
          ) : next.kind === "smart" ? (
            <>
              <p className="mt-2 text-base text-ink">Keep practising with Smart practice, then try another mock test.</p>
              <Link href="/dashboard/practice" className={`${PRIMARY_BUTTON} mt-4 w-full sm:w-auto`}>
                Go to Practice
              </Link>
            </>
          ) : (
            <>
              <p className="mt-2 text-base text-ink">
                {ready ? "Well done. Try another mock test to check you can do it again." : "Try another mock test when you’re ready."}
              </p>
              <Link href="/dashboard/mock" className={`${PRIMARY_BUTTON} mt-4 w-full sm:w-auto`}>
                Take another mock test
              </Link>
            </>
          )}
        </section>

        <p className="mt-5 lg:mt-6 text-base text-muted">Mock test results are for practice and aren’t an official CITB result.</p>

        <div className="mt-5 lg:mt-6 flex flex-col gap-3 sm:flex-row">
          <Link href="/dashboard" className={SECONDARY_BUTTON}>
            Back to home
          </Link>
          {next.kind !== "mock" && (
            <Link href="/dashboard/mock" className={SECONDARY_BUTTON}>
              Take another mock test
            </Link>
          )}
        </div>
      </div>
    </PageBody>
  );
}
