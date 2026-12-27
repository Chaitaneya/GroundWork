import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  createNote,
  deleteNote,
  fetchNoteSources,
  listNotes,
  updateNote,
  type Note,
} from "../api";
import { invalidate } from "../cache";
import Button from "./Button";
import EmptyState from "./EmptyState";
import GenerateBar from "./GenerateBar";
import NoteText from "./NoteText";
import Skeleton from "./Skeleton";
import SourcesView from "./SourcesView";
import { useToast } from "./Toast";
import { PencilIcon, XIcon } from "./icons";

export default function NotesSection({ topicId }: { topicId: number }) {
  const toast = useToast();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ id: number; title: string; content: string } | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () => listNotes(topicId).then(setNotes).catch((e: Error) => setError(e.message)),
    [topicId],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const note = await createNote(topicId, title.trim(), content);
      setNotes((prev) => [...(prev ?? []), note]);
      invalidate("dashboard");
      setTitle("");
      setContent("");
      toast.success("Note added");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Check your connection and try again.");
    }
  }

  async function onSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      const updated = await updateNote(editing.id, {
        title: editing.title.trim(),
        content_md: editing.content,
      });
      setNotes((prev) => (prev ?? []).map((n) => (n.id === updated.id ? updated : n)));
      invalidate("dashboard");
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "This note didn’t save. Try again.");
    }
  }

  async function onDelete(id: number) {
    const removed = notes?.find((n) => n.id === id) ?? null;
    if (!confirm(`Delete “${removed?.title}”? You can’t undo this.`)) return;
    setNotes((prev) => (prev ?? []).filter((n) => n.id !== id));
    try {
      await deleteNote(id);
      invalidate("dashboard");
      toast.success("Note deleted");
    } catch (err) {
      setNotes((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "This note didn’t get deleted. Try again.");
    }
  }

  return (
    <div className="space-y-3">
      <GenerateBar topicId={topicId} kind="notes" onDone={() => { void load(); invalidate("dashboard"); }} />
      {notes === null && (
        <div className="card p-6">
          <Skeleton className="h-4 w-2/3 max-w-xs" />
        </div>
      )}
      {notes?.length === 0 && <EmptyState title="No notes yet" message="Let GroundWork write them from your files, or start your own below." />}
      <ul className="space-y-3">
        {(notes ?? []).map((n) => {
          const open = openId === n.id;
          return (
            <li key={n.id} className="card">
              {editing?.id === n.id ? (
                <form onSubmit={onSaveEdit} className="space-y-2 p-5">
                  <input required value={editing.title} aria-label="Title" onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="field font-semibold" />
                  <textarea rows={12} value={editing.content} aria-label="Note" onChange={(e) => setEditing({ ...editing, content: e.target.value })} className="field font-mono !text-[0.875rem] leading-relaxed" />
                  <div className="flex gap-2 pt-1">
                    <Button type="submit" className="btn-sm">Save</Button>
                    <Button variant="quiet" onClick={() => setEditing(null)} className="btn-sm">Cancel</Button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="group flex items-center gap-2 pr-2 pl-6">
                    <button type="button" onClick={() => setOpenId(open ? null : n.id)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 py-5 text-left">
                      <span className={`min-w-0 text-heading font-semibold text-ink ${open ? "" : "truncate"}`}>{n.title}</span>
                      {n.origin === "ai" && <span className="badge max-sm:hidden">from your files</span>}
                    </button>
                    <Button variant="icon" onClick={() => setEditing({ id: n.id, title: n.title, content: n.content_md })} aria-label={`Edit ${n.title}`} title="Edit">
                      <PencilIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="icon" danger onClick={() => onDelete(n.id)} aria-label={`Delete ${n.title}`} title="Delete">
                      <XIcon className="h-4 w-4" />
                    </Button>
                  </div>
                  {open && (
                    <div className="rise px-6 pb-6">
                      <div className="note max-w-[68ch]">
                        <NoteText fromAi={n.origin === "ai"}>{n.content_md || "*This note is empty.*"}</NoteText>
                      </div>
                      {n.origin === "ai" && (
                        <div className="mt-6">
                          <SourcesView fetch={() => fetchNoteSources(n.id)} />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>

      {(notes || error) && (
        <form onSubmit={onCreate} className="!mt-8 max-w-2xl rounded-box p-6 shadow-[inset_0_0_0_1.5px_var(--color-line)]">
          <h2 className="mb-3 text-heading font-semibold">Write a note</h2>
          <div className="space-y-2">
            <input required maxLength={255} placeholder="Title" aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="field" />
            <textarea rows={6} placeholder="Markdown works: # heading, **bold**, - list" aria-label="Note" value={content} onChange={(e) => setContent(e.target.value)} className="field font-mono !text-[0.875rem] leading-relaxed" />
          </div>
          {error && <p role="alert" className="mt-2 text-ui text-bad">{error}</p>}
          <Button type="submit" className="btn-sm mt-3">Add note</Button>
        </form>
      )}
    </div>
  );
}
