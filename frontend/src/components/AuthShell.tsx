import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import Wordmark from "./Wordmark";

/** The frame every signed-out page sits in.
 *
 *  Two things it fixes over the old bare centred card: an auth screen is
 *  never a dead end (the wordmark and the Home link both go back to the
 *  landing page), and the brand is the real Wordmark rather than a plain
 *  "Groundwork" heading that got the capital W wrong.
 */
export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col bg-transparent px-4">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between py-5">
        <Link
          to="/"
          aria-label="GroundWork home"
          className="rounded-lg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-70"
        >
          <Wordmark />
        </Link>
        <Link to="/" className="btn-quiet !px-3.5 !py-1.5 !text-[13px]">
          Home
        </Link>
      </header>

      <div className="flex flex-1 items-center justify-center pb-20">
        <div className="w-full max-w-sm">
          {/* large type gets negative tracking — it reads too loose otherwise */}
          <h1 className="text-center font-display text-[1.75rem] leading-tight font-bold tracking-[-0.02em] text-ink">
            {title}
          </h1>
          <p className="mt-2 mb-6 text-center text-dust">{subtitle}</p>
          <div className="card p-6 shadow-[var(--sh-3)]">{children}</div>
          {footer && <div className="mt-5 text-center text-sm text-dust">{footer}</div>}
        </div>
      </div>
    </main>
  );
}
