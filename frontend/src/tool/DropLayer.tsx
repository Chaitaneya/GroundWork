import { Progress, type ReadingState } from "./Progress";

/** Covers an open PDF while you drag in another one. */
export default function DropLayer({ over, reading }: { over: boolean; reading: ReadingState | null }) {
  if (!over && !reading) return null;
  return (
    <div className="droplayer">
      <div className="page flex h-80 w-60 flex-col items-center justify-center gap-4 p-6 text-center text-[#12141a]">{reading ? <Progress reading={reading} /> : <p className="text-heading font-semibold">Drop it here</p>}</div>
    </div>
  );
}
