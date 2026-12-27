import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  createFlashcard,
  deleteFlashcard,
  fetchFlashcardSources,
  listFlashcards,
  updateFlashcard,
  type Flashcard,
} from "../api";
import { invalidate } from "../cache";
import ExportMenu from "../tool/ExportMenu";
import Button from "./Button";
import EmptyState from "./EmptyState";
import GenerateBar from "./GenerateBar";
import Skeleton from "./Skeleton";
import SourcesView from "./SourcesView";
import { useToast } from "./Toast";
import { PencilIcon, XIcon } from "./icons";

function dueLabel(card: Flashcard): string {
  if (card.suspended) return "Paused";
  const days = (new Date(card.due_at).getTime() - Date.now()) / 86_400_000;
  if (days <= 0) return "Ready now";
  if (days < 1) return `Back in ${Math.max(1, Math.round(days * 24))} h`;
  return `Back in ${Math.round(days)} ${Math.round(days) === 1 ? "day" : "days"}`;
}

export default function FlashcardsSection({ topicId, topicName }: { topicId: number; topicName: string }) {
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
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again.");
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
      setCards((prev) => (prev ?? []).map((c) => (c.id === updated.id ? { ...updated, source: c.source } : c)));
      invalidate("dashboard");
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "This card didn’t save. Try again.");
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
      toast.error(err instanceof ApiError ? err.message : "This card didn’t get deleted. Try again.");
    }
  }

  return (
    <div className="space-y-3">
      <GenerateBar topicId={topicId} kind="flashcards" onDone={() => { void load(); invalidate("dashboard"); }} />
      {cards === null && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="card p-6">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="mt-3 h-4 w-1/2" />
            </div>
          ))}
        </div>
      )}
      {cards?.length === 0 && <EmptyState title="No cards yet" message="Make them from your files, or write your own below. They show up in Review when they’re due." />}
      {cards && cards.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-3 pt-4">
            <h2 className="text-heading font-semibold">
              {cards.length} {cards.length === 1 ? "card" : "cards"}
            </h2>
            <ExportMenu
              // An id of its own lets Anki update a card you edited here, instead of adding it twice.
              cards={cards.map((c) => ({ question: c.front, answer: c.back, quote: "", source: c.source ?? "", id: `${c.id} ${c.created_at}` }))}
              name={topicName || "Flashcards"}
            />
          </div>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {cards.map((c) => (
              <li key={c.id} className="card group relative flex flex-col p-6">
                {editing?.id === c.id ? (
                  <form onSubmit={onSaveEdit} className="space-y-2">
                    <textarea required rows={2} aria-label="Question" value={editing.front} onChange={(e) => setEditing({ ...editing, front: e.target.value })} className="field" />
                    <textarea required rows={3} aria-label="Answer" value={editing.back} onChange={(e) => setEditing({ ...editing, back: e.target.value })} className="field" />
                    <div className="flex gap-2 pt-1">
                      <Button type="submit" className="btn-sm">Save</Button>
                      <Button variant="quiet" onClick={() => setEditing(null)} className="btn-sm">Cancel</Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p className="text-body font-semibold whitespace-pre-line text-ink">{c.front}</p>
                    <p className="mt-2 text-body whitespace-pre-line">{c.back}</p>
                    <div className="mt-auto space-y-2 pt-5">
                      {c.origin === "ai" && <SourcesView fetch={() => fetchFlashcardSources(c.id)} />}
                      <p className="pr-16 text-note text-quiet">
                        {dueLabel(c)}
                        {c.lapses > 0 && `, forgotten ${c.lapses === 1 ? "once" : `${c.lapses} times`}`}
                      </p>
                    </div>
                    <div className="absolute right-3 bottom-3.5 flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                      <Button variant="icon" onClick={() => setEditing({ id: c.id, front: c.front, back: c.back })} aria-label="Edit card" title="Edit">
                        <PencilIcon className="h-4 w-4" />
                      </Button>
                      <Button variant="icon" danger onClick={() => onDelete(c.id)} aria-label="Delete card" title="Delete">
                        <XIcon className="h-4 w-4" />
                      </Button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {(cards || error) && (
        <form onSubmit={onCreate} className="!mt-8 max-w-xl rounded-box p-6 shadow-[inset_0_0_0_1.5px_var(--color-line)]">
          <h2 className="mb-3 text-heading font-semibold">Write a card</h2>
          <div className="space-y-2">
            <textarea required rows={2} maxLength={5000} placeholder="Question" aria-label="Question" value={front} onChange={(e) => setFront(e.target.value)} className="field" />
            <textarea required rows={2} maxLength={5000} placeholder="Answer" aria-label="Answer" value={back} onChange={(e) => setBack(e.target.value)} className="field" />
          </div>
          {error && <p role="alert" className="mt-2 text-ui text-bad">{error}</p>}
          <Button type="submit" className="btn-sm mt-3">Add card</Button>
        </form>
      )}
    </div>
  );
}
