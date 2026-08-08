import type { ReactNode } from "react";
import { EmptyIcon } from "./icons";

/** The no-data placeholder for a list screen — one consistent glyph and
 *  layout everywhere, instead of a bare paragraph in a dashed box. */
export default function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-edge p-8 text-center">
      <EmptyIcon className="h-10 w-10 text-dust/50" />
      <p className="max-w-sm text-dust">{message}</p>
      {action}
    </div>
  );
}
