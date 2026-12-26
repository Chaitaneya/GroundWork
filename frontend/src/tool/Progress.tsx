export interface ReadingState {
  name: string;
  done: number;
  total: number;
}

/** A PDF being read, page by page. */
export function Progress({ reading: { name, done, total } }: { reading: ReadingState }) {
  return (
    <div role="status" className="w-full max-w-64">
      <p className="truncate text-heading font-semibold">{name}</p>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[color-mix(in_srgb,currentColor_12%,transparent)]">
        <div className="h-full origin-left rounded-full bg-brand transition-transform duration-150 ease-out" style={{ transform: `scaleX(${total ? done / total : 0.04})` }} />
      </div>
      <p className="mt-2.5 text-note opacity-70">{total ? `Page ${done} of ${total}` : "Opening"}</p>
    </div>
  );
}
