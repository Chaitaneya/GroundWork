import { ApiError, acceptAllPending, discardAllPending, type GenerationKind } from "../api";
import { useToast } from "./Toast";

/** One-click bulk review for AI-generated items (the standard low-friction
 *  companion to per-item accept/discard). */
export default function PendingBanner({
  topicId,
  kind,
  count,
  label,
  onChanged,
}: {
  topicId: number;
  kind: GenerationKind;
  count: number;
  label: string; // e.g. "flashcards"
  onChanged: () => void;
}) {
  const toast = useToast();

  if (count === 0) return null;

  async function keepAll() {
    try {
      await acceptAllPending(topicId, kind);
      onChanged();
      toast.success(`Kept all ${count} ${label}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Could not keep these ${label}`);
    }
  }

  async function discardAll() {
    if (!confirm(`Discard all ${count} AI-generated ${label}?`)) return;
    try {
      await discardAllPending(topicId, kind);
      onChanged();
      toast.success(`Discarded ${count} ${label}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Could not discard these ${label}`);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue/30 bg-blue/10 px-4 py-3">
      <p className="text-sm text-[#ffe070]">
        <span className="font-semibold">{count}</span> AI-generated {label} awaiting review —
        check them below, or handle them all at once.
      </p>
      <div className="flex gap-2">
        <button
          onClick={keepAll}
          className="rounded-lg bg-[#4c7a4f] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#5b8f5e]"
        >
          Keep all
        </button>
        <button
          onClick={discardAll}
          className="rounded-lg bg-lamp px-3 py-1.5 text-sm font-medium text-[#B4231F] ring-1 ring-rule/40 hover:bg-rule/15"
        >
          Discard all
        </button>
      </div>
    </div>
  );
}
