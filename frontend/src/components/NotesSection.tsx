import { useCallback, useEffect, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import {
  acceptNote,
  ApiError,
  createNote,
  deleteNote,
  fetchNoteSources,
  listNotes,
  updateNote,
  type Note,
} from "../api";
import Button from "./Button";
import EmptyState from "./EmptyState";
import GenerateBar from "./GenerateBar";
import PendingBanner from "./PendingBanner";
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

  async function onAccept(id: number) {
    await acceptNote(id);
    setNotes((prev) => (prev ?? []).map((n) => (n.id === id ? { ...n, pending: false } : n)));
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const note = await createNote(topicId, title.trim(), content);
      setNotes((prev) => [...(prev ?? []), note]);
      setTitle("");
      setContent("");
      toast.success("Note added");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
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
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save this note");
    }
  }

  async function onDelete(id: number) {
    if (!confirm("Delete this note?")) return;
    try {
      await deleteNote(id);
      setNotes((prev) => (prev ?? []).filter((n) => n.id !== id));
      toast.success("Note deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete this note");
    }
  }

  return (
    <div className="space-y-6">
      <GenerateBar topicId={topicId} kind="notes" onDone={load} />
      <PendingBanner
        topicId={topicId}
        kind="notes"
        label="notes"
        count={(notes ?? []).filter((n) => n.pending).length}
        onChanged={load}
      />
      {notes === null && <p className="text-dust">Loading…</p>}
      {notes !== null && notes.length === 0 && (
        <EmptyState message="No notes yet — write your first note below." />
      )}
      <ul className="space-y-2">
        {(notes ?? []).map((n) => (
          <li key={n.id} className={`card ${n.pending ? "!border-blue/30" : ""}`}>
            {editing?.id === n.id ? (
              <form onSubmit={onSaveEdit} className="space-y-2 p-4">
                <input
                  required
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full rounded-lg border border-edge px-3 py-1.5 focus:border-blue/60 focus:outline-none"
                />
                <textarea
                  rows={8}
                  value={editing.content}
                  onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                  className="w-full rounded-lg border border-edge px-3 py-2 font-mono text-sm focus:border-blue/60 focus:outline-none"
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
              <>
                <div className="flex items-center justify-between px-4 py-3">
                  <button
                    onClick={() => setOpenId(openId === n.id ? null : n.id)}
                    className="min-w-0 flex-1 text-left font-medium text-ink hover:text-bluedark"
                  >
                    {n.title}
                    {n.pending && (
                      <span className="ml-2 rounded-full bg-blue/10 px-2 py-0.5 text-xs font-medium text-blue">
                        AI — review
                      </span>
                    )}
                  </button>
                  <div className="ml-3 flex gap-1">
                    <Button
                      variant="icon"
                      onClick={() => setEditing({ id: n.id, title: n.title, content: n.content_md })}
                      title="Edit note"
                    >
                      <PencilIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="icon" danger onClick={() => onDelete(n.id)} title="Delete note">
                      <XIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {openId === n.id && (
                  <div className="border-t border-edge px-4 py-3">
                    <div className="prose prose-sm max-w-none text-chalk [&_code]:rounded [&_code]:bg-[#E4E9F0] [&_code]:px-1 [&_h1]:text-lg [&_h2]:text-base [&_h3]:text-sm [&_li]:ml-4 [&_ul]:list-disc">
                      <ReactMarkdown>{n.content_md || "*This note is empty.*"}</ReactMarkdown>
                    </div>
                    {n.origin === "ai" && (
                      <div className="mt-3">
                        <SourcesView fetch={() => fetchNoteSources(n.id)} />
                      </div>
                    )}
                    {n.pending && (
                      <div className="mt-3 flex gap-2">
                        <button onClick={() => onAccept(n.id)} className="btn-mini btn-mini-accept">
                          Accept
                        </button>
                        <button onClick={() => onDelete(n.id)} className="btn-mini btn-mini-discard">
                          Discard
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={onCreate} className="card max-w-xl space-y-3 p-5">
        <h4 className="font-semibold text-ink">Add a note</h4>
        <input
          required
          maxLength={255}
          placeholder="Note title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-lg border border-edge px-3 py-2 focus:border-blue/60 focus:outline-none"
        />
        <textarea
          rows={6}
          placeholder="Write in Markdown — # headings, **bold**, - lists…"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="w-full rounded-lg border border-edge px-3 py-2 font-mono text-sm focus:border-blue/60 focus:outline-none"
        />
        {error && <p className="text-sm text-[#B4231F]">{error}</p>}
        <Button type="submit">Add note</Button>
      </form>
    </div>
  );
}
