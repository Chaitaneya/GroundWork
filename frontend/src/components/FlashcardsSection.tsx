import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  acceptFlashcard,
  ApiError,
  createFlashcard,
  deleteFlashcard,
  fetchFlashcardSources,
  listFlashcards,
  updateFlashcard,
  type Flashcard,
} from "../api";
import EmptyState from "./EmptyState";
import GenerateBar from "./GenerateBar";
import PendingBanner from "./PendingBanner";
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

export default function FlashcardsSection({ topicId }: { topicId: number }) {
  const toast = useToast();
  const [cards, setCards] = useState<Flashcard[] | null>(null);
  const [editing, setEditing] = useState<{ id: number; front: string; back: string } | null>(null);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () => listFlashcards(topicId).then(setCards).catch((e: Error) => setError(e.message)),
    [topicId],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function onAccept(id: number) {
    await acceptFlashcard(id);
    setCards((prev) => (prev ?? []).map((c) => (c.id === id ? { ...c, pending: false } : c)));
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const card = await createFlashcard(topicId, front.trim(), back.trim());
      setCards((prev) => [...(prev ?? []), card]);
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
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save this flashcard");
    }
  }

  async function onDelete(id: number) {
    if (!confirm("Delete this flashcard and its review history?")) return;
    try {
      await deleteFlashcard(id);
      setCards((prev) => (prev ?? []).filter((c) => c.id !== id));
      toast.success("Flashcard deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete this flashcard");
    }
  }

  return (
    <div className="space-y-6">
      <GenerateBar topicId={topicId} kind="flashcards" onDone={load} />
      <PendingBanner
        topicId={topicId}
        kind="flashcards"
        label="flashcards"
        count={(cards ?? []).filter((c) => c.pending).length}
        onChanged={load}
      />
      {cards === null && <p className="text-dust">Loading…</p>}
      {cards !== null && cards.length === 0 && (
        <EmptyState message="No flashcards yet — add one below, then review it from the Review page." />
      )}
      <ul className="space-y-2">
        {(cards ?? []).map((c) => (
          <li
            key={c.id}
            className={`rounded-lg border bg-lamp px-4 py-3 shadow-sm ${
              c.pending ? "border-blue/30 bg-blue/5" : "border-edge"
            }`}
          >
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
                  <button type="submit" className="rounded-lg bg-blue px-3 py-1.5 text-sm font-medium text-white hover:bg-bluedark">
                    Save
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 text-sm text-dust hover:text-ink">
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  {c.pending && (
                    <span className="rounded-full bg-blue/10 px-2 py-0.5 text-xs font-medium text-blue">
                      AI-generated — awaiting your review
                    </span>
                  )}
                  <p className="font-medium text-ink">{c.front}</p>
                  <p className="text-sm text-dust">{c.back}</p>
                  <p className="text-xs text-dust/80">
                    {dueLabel(c)} · ease {c.ease_factor.toFixed(2)} · {c.repetitions} reps
                    {c.lapses > 0 && ` · ${c.lapses} lapses`}
                  </p>
                  {c.origin === "ai" && (
                    <SourcesView fetch={() => fetchFlashcardSources(c.id)} />
                  )}
                  {c.pending && (
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => onAccept(c.id)}
                        className="rounded-lg bg-[#4c7a4f] px-3 py-1 text-xs font-semibold text-white hover:bg-[#5b8f5e]"
                      >
                        Accept
                      </button>
                      <button
                        onClick={() => onDelete(c.id)}
                        className="rounded-lg bg-lamp px-3 py-1 text-xs font-medium text-[#B4231F] ring-1 ring-rule/40 hover:bg-rule/15"
                      >
                        Discard
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    onClick={() => setEditing({ id: c.id, front: c.front, back: c.back })}
                    className="text-sm text-dust/80 hover:text-bluedark"
                    title="Edit card"
                  ><PencilIcon /></button>
                  <button onClick={() => onDelete(c.id)} className="text-sm text-dust/80 hover:text-[#B4231F]" title="Delete card"><XIcon /></button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={onCreate} className="max-w-xl space-y-3 rounded-xl border border-edge bg-lamp p-5 shadow-sm">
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
        <button type="submit" className="rounded-lg bg-blue px-4 py-2 font-medium text-white hover:bg-bluedark">
          Add card
        </button>
      </form>
    </div>
  );
}
