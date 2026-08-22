import { useCallback, useEffect, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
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
      invalidate("dashboard");
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save this note");
    }
  }

  async function onDelete(id: number) {
    if (!confirm("Delete this note?")) return;
    const removed = notes?.find((n) => n.id === id) ?? null;
    setNotes((prev) => (prev ?? []).filter((n) => n.id !== id));
    try {
      await deleteNote(id);
      invalidate("dashboard");
      toast.success("Note deleted");
    } catch (err) {
      setNotes((prev) => (removed ? [...(prev ?? []), removed] : prev));
      toast.error(err instanceof ApiError ? err.message : "Could not delete this note");
    }
  }

  return (
    <div className="space-y-6">
      <GenerateBar topicId={topicId} kind="notes" onDone={() => { load(); invalidate("dashboard"); }} />
      {notes === null && (
        <ul className="space-y-2">
          {[0, 1, 2].map((i) => (
            <li key={i} className="card px-4 py-3">
              <Skeleton className="h-4 w-2/3 max-w-xs" />
            </li>
          ))}
        </ul>
      )}
      {notes !== null && notes.length === 0 && (
        <EmptyState message="No notes yet — write your first note below." />
      )}
      <ul className="space-y-2">
        {(notes ?? []).map((n) => (
          <li key={n.id} className="card">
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
