import type { ReactNode } from "react";

/** A label over whatever you type in. */
export default function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between gap-3 text-ui font-medium text-ink">
        {label}
        {hint && <span className="text-note font-normal text-quiet">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
