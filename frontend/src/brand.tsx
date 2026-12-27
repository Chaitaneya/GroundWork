// The mark is a page with a cut corner that is also a G. One line is marked and
// sticks out, because that's the product: you ask, and it hands you the line.
// Drawn on a 64 grid. The left, top and bottom strokes of the G are 19 wide.
// The same shapes are in public/favicon.svg.

const PAGE = "M15 3h22l14 14v5H28v9h23v24a6 6 0 0 1-6 6H15a6 6 0 0 1-6-6V9a6 6 0 0 1 6-6z";
const LINE = "M28 31h32.5a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H28z";

export function Icon({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <path d={PAGE} className="fill-[light-dark(#2440e0,#6a81ff)]" />
      <path d={LINE} fill="#ffc928" />
    </svg>
  );
}

/** One line high. Where the name doesn't fit next to the mark it wraps below, out
 *  of sight, so a small phone keeps the mark and all its buttons. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex h-[31px] min-w-0 flex-wrap content-start items-center gap-x-2 overflow-hidden ${className}`}>
      <Icon size={31} className="-ml-1" />
      <span className="text-[1.25rem] leading-none font-bold tracking-[-0.035em] text-ink">GroundWork</span>
    </span>
  );
}

/** Lines being read. Shown while something is on its way. */
export function Reading({ className = "" }: { className?: string }) {
  return (
    <span className={`reading inline-grid w-8 shrink-0 gap-[3px] text-pen ${className}`} aria-hidden="true">
      {["100%", "82%", "94%", "58%"].map((width, i) => (
        <i key={i} className="h-[3px]" style={{ width, "--i": i } as React.CSSProperties} />
      ))}
    </span>
  );
}
