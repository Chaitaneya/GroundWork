import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  createFlashcard,
  deleteFlashcard,
  exportAnkiCsv,
  fetchFlashcardSources,
  listFlashcards,
  updateFlashcard,
  type Flashcard,
} from "../api";
import { invalidate } from "../cache";
import Button from "./Button";
import EmptyState from "./EmptyState";
import GenerateBar from "./GenerateBar";
import Skeleton from "./Skeleton";
import SourcesView from "./SourcesView";
import { useToast } from "./Toast";
import { PencilIcon, XIcon } from "./icons";

function dueLabel(card: Flashcard): string {
  if (card.suspended) return "suspended";
  const due = new Date(card.due_at).getTime();
  const now = Date.now();
  if (due <= now) return "due now";
  const days = (due - now) / 86_400_000;
  if (days < 1) return `due in ${Math.max(1, Math.round(days * 24))}h`;
  return `due in ${Math.round(days)}d`;
}

export default function FlashcardsSection({ topicId, topicName }: { topicId: number; topicName: string }) {
  const toast = useToast();
  const [cards, setCards] = useState<Flashcard[] | null>(null);
  const [editing, setEditing] = useState<{ id: number; front: string; back: string } | null>(null);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(
    () => listFlashcards(topicId).then(setCards).catch((e: Error) => setError(e.message)),
    [topicId],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const card = await createFlashcard(topicId, front.trim(), back.trim());
      setCards((prev) => [...(prev ?? []), card]);
      invalidate("dashboard");
      setFront("");
      setBack("");
      toast.success("Flashcard added");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    }
  }

  async function onSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      const updated = await updateFlashcard(editing.id, {
        front: editing.front.trim(),
        back: editing.back.trim(),
      });
      setCards((prev) => (prev ?? []).map((c) => (c.id === updated.id ? updated : c)));
      invalidate("dashboard");
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save this flashcard");
    }
  }

  async function onDelete(id: number) {
    if (!confirm("Delete this flashcard and its review history?")) return;
    const removed = cards?.find((c) => c.id === id) ?? null;
    setCards((prev) => (prev ?? []).filter((c) => c.id !== id));
    try {
      await deleteFlashcard(id);
      invalidate("dashboard");
      toast.success("Flashcard deleted");
    } catch (err) {
      setCards((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "Could not delete this flashcard");
    }
  }

  async function onExport() {
    setExporting(true);
    try {
      await exportAnkiCsv(topicId, topicName);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not export flashcards");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <GenerateBar topicId={topicId} kind="flashcards" onDone={() => { load(); invalidate("dashboard"); }} />
        <Button variant="quiet" onClick={onExport} disabled={exporting} className="!py-1.5 !text-[13px]">
          {exporting ? "Exporting…" : "Export to Anki"}
        </Button>
      </div>
      {cards === null && (
        <ul className="space-y-2">
          {[0, 1, 2].map((i) => (
            <li key={i} className="card space-y-1.5 px-4 py-3">
              <Skeleton className="h-4 w-1/2 max-w-sm" />
              <Skeleton className="h-3.5 w-1/3 max-w-xs" />
            </li>
          ))}
        </ul>
      )}
      {cards !== null && cards.length === 0 && (
        <EmptyState message="No flashcards yet — add one below, then review it from the Review page." />
      )}
      <ul className="space-y-2">
        {(cards ?? []).map((c) => (
          <li key={c.id} className="card px-4 py-3">
            {editing?.id === c.id ? (
              <form onSubmit={onSaveEdit} className="space-y-2">
                <textarea
                  required
                  rows={2}
                  value={editing.front}
                  onChange={(e) => setEditing({ ...editing, front: e.target.value })}
                  className="w-full rounded-lg border border-edge px-3 py-1.5 text-sm focus:border-blue/60 focus:outline-none"
                />
                <textarea
                  required
                  rows={2}
                  value={editing.back}
                  onChange={(e) => setEditing({ ...editing, back: e.target.value })}
                  className="w-full rounded-lg border border-edge px-3 py-1.5 text-sm focus:border-blue/60 focus:outline-none"
                />
                <div className="flex gap-2">
                  <Button type="submit" className="!px-3 !py-1.5 !text-[13px]">
                    Save
                  </Button>
                  <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 text-sm text-dust hover:text-ink">
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-medium text-ink">{c.front}</p>
                  <p className="text-sm text-dust">{c.back}</p>
                  <p className="text-xs text-dust/80">
                    {dueLabel(c)} · ease {c.ease_factor.toFixed(2)} · {c.repetitions} reps
                    {c.lapses > 0 && ` · ${c.lapses} lapses`}
                  </p>
                  {c.origin === "ai" && (
                    <SourcesView fetch={() => fetchFlashcardSources(c.id)} />
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="icon"
                    onClick={() => setEditing({ id: c.id, front: c.front, back: c.back })}
                    title="Edit card"
                  >
                    <PencilIcon className="h-4 w-4" />
                  </Button>
                  <Button variant="icon" danger onClick={() => onDelete(c.id)} title="Delete card">
                    <XIcon className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={onCreate} className="card max-w-xl space-y-3 p-5">
        <h4 className="font-semibold text-ink">Add a flashcard</h4>
        <textarea
          required
          rows={2}
          maxLength={5000}
          placeholder="Front — the question or prompt"
          value={front}
          onChange={(e) => setFront(e.target.value)}
          className="w-full rounded-lg border border-edge px-3 py-2 text-sm focus:border-blue/60 focus:outline-none"
        />
        <textarea
          required
          rows={2}
          maxLength={5000}
          placeholder="Back — the answer"
          value={back}
          onChange={(e) => setBack(e.target.value)}
          className="w-full rounded-lg border border-edge px-3 py-2 text-sm focus:border-blue/60 focus:outline-none"
        />
        {error && <p className="text-sm text-[#B4231F]">{error}</p>}
        <Button type="submit">Add card</Button>
      </form>
    </div>
  );
}
