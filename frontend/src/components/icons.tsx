// Minimal inline SVG icon set (stroke = currentColor) — no emoji anywhere.
const base = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
  "aria-hidden": true, // the button or link around it has the name
};

type P = { className?: string };

export function HomeIcon({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M9 22V12h6v10" />
    </svg>
  );
}

export function BookIcon({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

export function ZapIcon({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
    </svg>
  );
}

export function PencilIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
    </svg>
  );
}

export function ArrowLeftIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

export function XIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

export function FileIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <path d="M14 2v6h6" />
    </svg>
  );
}

export function LogOutIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

export function PlusIcon({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function GearIcon({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export function CheckIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export function UndoIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </svg>
  );
}

export function ArrowUpIcon({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} strokeWidth={2.25} className={className}>
      <path d="M12 19V5m0 0-6.5 6.5M12 5l6.5 6.5" />
    </svg>
  );
}

export function StopIcon({ className = "h-5 w-5" }: P) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <rect x="7" y="7" width="10" height="10" rx="2.5" />
    </svg>
  );
}

export function CopyIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <rect x="9" y="9" width="11" height="11" rx="3" />
      <path d="M5.5 15H5a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h7a2 2 0 0 1 2 2v.5" />
    </svg>
  );
}

export function KeyIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <circle cx="8" cy="15.5" r="4.5" />
      <path d="m11.5 12 8-8M16 7.5l3 3" />
    </svg>
  );
}

export function MinusIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function PauseIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} strokeWidth={2.25} className={className}>
      <path d="M9 6v12M15 6v12" />
    </svg>
  );
}

export function PlayIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="m8 5 11 7-11 7z" />
    </svg>
  );
}

export function RepeatIcon({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M20 11a8 8 0 1 0-2.3 6.2" />
      <path d="M20 5v6h-6" />
    </svg>
  );
}
