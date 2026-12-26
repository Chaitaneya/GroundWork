// The mark: five lines of text that form a G. The crossbar is the line the
// highlighter found. The same drawing is in public/icon.svg.

const TILE = "M0 32C0 6.4 6.4 0 32 0s32 6.4 32 32-6.4 32-32 32S0 57.6 0 32Z";
const MARK = "M28.93 28.52Q29.2 27.25 30.5 27.25L51.9 27.25Q53.2 27.25 52.93 28.52L51.47 35.48Q51.2 36.75 49.9 36.75L28.5 36.75Q27.2 36.75 27.47 35.48Z";
const LINES = [
  [18, 12.2, 27.5],
  [13, 20.7, 10.5],
  [13, 29.2, 10.5],
  [13, 37.7, 10.5],
  [36.5, 37.7, 10.5],
  [18, 46.2, 25],
];

export function Icon({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <path d={TILE} className="fill-[light-dark(#0e1116,#262b33)]" />
      <g fill="#fff">
        {LINES.map(([x, y, w]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width={w} height="5.6" rx="2.8" />
        ))}
      </g>
      <path d={MARK} fill="#ffe14d" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <Icon />
      <span className="text-[1.1875rem] leading-none font-bold tracking-[-0.035em] text-ink">GroundWork</span>
    </span>
  );
}

/** Lines being read. Shown while something is on its way. */
export function Reading({ className = "" }: { className?: string }) {
  return (
    <span className={`reading inline-grid w-9 gap-[3px] text-quiet ${className}`} aria-hidden="true">
      {["100%", "82%", "94%", "58%"].map((width, i) => (
        <i key={i} className="h-[3px]" style={{ width, "--i": i } as React.CSSProperties} />
      ))}
    </span>
  );
}
