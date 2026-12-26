import type { ReactNode } from "react";

/** The no-data placeholder for a list: a blank sheet, waiting. */
export default function EmptyState({ title, message, action }: { title?: string; message: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <span className="grid w-16 gap-1.5" aria-hidden="true">
        {["70%", "100%", "88%", "46%"].map((width) => (
          <i key={width} className="h-1.5 rounded-full bg-well" style={{ width }} />
        ))}
      </span>
      {title && <h3 className="mt-5 text-heading font-semibold">{title}</h3>}
      <p className={`max-w-sm text-ui ${title ? "mt-1" : "mt-5"}`}>{message}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
