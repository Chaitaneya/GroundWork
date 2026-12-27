import { useEffect, useState } from "react";
import {
  ApiError,
  listGenerationJobs,
  startGeneration,
  type GenerationJob,
  type GenerationKind,
  type QuizDifficulty,
} from "../api";
import { Reading } from "../brand";
import Button from "./Button";

const KIND: Record<GenerationKind, { make: string; about: string; writing: string }> = {
  flashcards: { make: "Make flashcards", about: "From this topic’s files. Each card names its page.", writing: "Writing cards from your files" },
  notes: { make: "Write notes", about: "From this topic’s files. Each note names its pages.", writing: "Writing notes from your files" },
  quiz: { make: "Make a quiz", about: "From this topic’s files. Each question names its page.", writing: "Writing questions from your files" },
};

// What is going on during the 10 to 30 seconds it takes.
const stagesFor = (kind: GenerationKind) => ["Reading your files", "Finding the passages that matter", KIND[kind].writing, "Checking each one against its source", "Almost done"];

const STAGE_SECONDS = 6; // advance to the next message every N seconds
const LONGEST = 5 * 60_000; // the server gives up on a job after this

export default function GenerateBar({
  topicId,
  kind,
  onDone,
}: {
  topicId: number;
  kind: GenerationKind;
  onDone: () => void;
}) {
  const [job, setJob] = useState<GenerationJob | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>("standard");
  const [error, setError] = useState<string | null>(null);

  const active = job !== null && (job.status === "queued" || job.status === "running");

  // You may have started this earlier and come back to see it.
  useEffect(() => {
    let gone = false;
    listGenerationJobs(topicId)
      .then((jobs) => {
        const latest = jobs.find((j) => j.kind === kind);
        if (!gone && latest && !latest.finished_at && Date.now() - Date.parse(latest.created_at) < LONGEST) setJob((mine) => mine ?? latest);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [topicId, kind]);

  // poll the job while it runs
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(async () => {
      const jobs = await listGenerationJobs(topicId).catch(() => null);
      if (!jobs) return; // the connection dropped, so ask again in a moment
      const latest = jobs.find((j) => j.kind === kind) ?? null;
      setJob(latest);
      if (latest?.status === "done") onDone();
    }, 2500);
    return () => clearInterval(timer);
  }, [active, topicId, kind, onDone]);

  // tick the elapsed clock for staged messages
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [active]);

  async function onGenerate() {
    setError(null);
    setElapsed(0);
    try {
      setJob(await startGeneration(topicId, kind, 10, difficulty));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again.");
    }
  }

  const stages = stagesFor(kind);
  const stage = stages[Math.min(Math.floor(elapsed / STAGE_SECONDS), stages.length - 1)];

  return (
    <div className="card p-6">
      {active ? (
        <div className="flex min-h-11 items-center gap-4" role="status">
          <Reading />
          <p key={stage} className="rise text-ui font-medium text-ink">
            {stage}
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Button onClick={() => void onGenerate()}>{KIND[kind].make}</Button>
          {kind === "quiz" && (
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)} className="field !w-36" aria-label="Difficulty">
              <option value="intro">Easy start</option>
              <option value="standard">Standard</option>
              <option value="exam">Exam level</option>
            </select>
          )}
          <p className="text-ui text-quiet">{KIND[kind].about}</p>
        </div>
      )}
      {job?.status === "done" && job.created_count === 0 && <p className="mt-3 text-ui">The AI wrote nothing that we could trace back to your files. Try again.</p>}
      {job?.status === "done" && job.created_count > 0 && (
        <p className="mt-3 text-ui text-good">
          Made {job.created_count}.
          {job.rejected_count > 0 && ` ${job.rejected_count} didn’t match your files, so we dropped ${job.rejected_count === 1 ? "it" : "them"}.`}
        </p>
      )}
      {job?.status === "failed" && <p role="alert" className="mt-3 text-ui text-bad">{job.error}</p>}
      {error && <p role="alert" className="mt-3 text-ui text-bad">{error}</p>}
    </div>
  );
}
