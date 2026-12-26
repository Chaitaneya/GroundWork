import type { ReactNode } from "react";
import { Logo } from "../brand";

/** The frame every signed-out page sits in: one sheet on the desk. */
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
    <div className="flex min-h-dvh flex-col">
      <header className="topbar mx-auto w-full max-w-[80rem]">
        <a href="/" aria-label="GroundWork, home" className="flex transition-transform duration-300 ease-quick active:scale-95">
          <Logo />
        </a>
        <a href="/library" className="ml-auto rounded-full px-3.5 py-2 text-ui font-medium text-quiet transition-colors hover:text-ink">
          About the library
        </a>
      </header>
      <main className="flex flex-1 items-center justify-center px-3 pt-4 pb-24">
        <div className="w-full max-w-[27rem]">
          <div className="sheet rise p-6 sm:p-9">
            <h1 className="text-[2rem] leading-[1.05] font-bold tracking-[-0.037em]">{title}</h1>
            <p className="mt-2 text-body">{subtitle}</p>
            <div className="mt-7">{children}</div>
          </div>
          {footer && <div className="mt-6 text-center text-ui">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
