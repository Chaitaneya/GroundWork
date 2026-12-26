// Building blocks for the public pages. Each page is a document: numbered
// sheets, with lines the panel's answers can point at.

import { Children, cloneElement, isValidElement, type CSSProperties, type ReactNode } from "react";
import { FileIcon } from "../../components/icons";

export const REPO_URL = "https://github.com/Chaitaneya/GroundWork";

export function Sheet({ n, first, children }: { n: number; first?: boolean; children: ReactNode }) {
  return (
    <section
      data-page={n}
      className={`sheet @container relative ${first ? "flex flex-col" : ""}`}
      style={first ? ({ viewTransitionName: "first-page" } as CSSProperties) : undefined}
    >
      <div
        className={`px-(--pad) [--pad:clamp(1.375rem,7.5cqi,5rem)] ${
          first
            ? "flex flex-1 flex-col pt-[clamp(2.25rem,7.5cqi,5rem)] pb-[clamp(4rem,8.5cqi,5.5rem)]"
            : "pt-[clamp(2.5rem,7cqi,4.5rem)] pb-[clamp(4rem,8cqi,5.25rem)]"
        }`}
      >
        {children}
      </div>
      <span className="folio absolute right-[clamp(1.375rem,3.5cqi,2.25rem)] bottom-[clamp(1.25rem,3cqi,2rem)]">p. {n}</span>
    </section>
  );
}

/** Keep the last two words together, so no paragraph ends on a lone word.
 *  The browser's own fix, text-wrap: pretty, skips paragraphs that hold a line
 *  you can mark. */
function tie(node: ReactNode): ReactNode {
  let tied = false;
  const walk = (inside: ReactNode): ReactNode =>
    Children.toArray(inside)
      .reverse()
      .map((part) => {
        if (tied) return part;
        if (typeof part === "string") {
          const space = part.trimEnd().lastIndexOf(" ");
          if (space < 1) return part;
          tied = true;
          return `${part.slice(0, space)}\u00a0${part.slice(space + 1)}`;
        }
        return isValidElement<{ children?: ReactNode }>(part) && part.props.children ? cloneElement(part, undefined, walk(part.props.children)) : part;
      })
      .reverse();
  return walk(node);
}

export const P = ({ children, className }: { children: ReactNode; className?: string }) => <p className={className}>{tie(children)}</p>;

/** A line the panel can point at. Lines that share a key get marked together. */
export function L({ k, children, className = "" }: { k: string; children: ReactNode; className?: string }) {
  return (
    <span data-line={k} className={`line ${className}`}>
      {children}
    </span>
  );
}

/** Wrap each sentence in a span and it starts on its own line. */
export const Headline = ({ children }: { children: ReactNode }) => <h1 className="headline max-w-[21ch]">{children}</h1>;

/** The top of the first page: words on one side, the product on the other. */
export const Beside = ({ children, show }: { children: ReactNode; show: ReactNode }) => (
  <div className="grid flex-1 content-center items-center gap-x-[clamp(2rem,6cqi,4.25rem)] gap-y-12 @2xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
    <div>{children}</div>
    {show}
  </div>
);

export const Lead = ({ children }: { children: ReactNode }) => <p className="mt-5 max-w-[36ch] text-lead text-soft">{children}</p>;

export const Title = ({ children }: { children: ReactNode }) => (
  <h2 className="title max-w-[26ch]">{children}</h2>
);

export const Text = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`max-w-[62ch] space-y-4 text-body ${className}`}>{children}</div>
);

export const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} className="link" {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
    {children}
  </a>
);

/** A label for the one file input on the page, so choosing a file works before
 *  any script has loaded. */
export function OpenPdf({ note }: { note?: ReactNode }) {
  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label htmlFor="pdf-file" data-open className="btn btn-primary btn-lg max-sm:w-full">
          <FileIcon className="-ml-1 h-5 w-5" />
          Choose a PDF
        </label>
        <span className="hidden text-ui text-quiet pointer-fine:inline">or drop one anywhere on this page</span>
      </div>
      <p className="mt-5 text-ui text-quiet">
        {note ?? (
          <>
            No PDF nearby?{" "}
            <a href="/sample.pdf" data-sample className="link">
              Open a sample
            </a>
          </>
        )}
      </p>
    </div>
  );
}

/** Steps in a real order, so the numbers mean something. */
export function Steps({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <ol className="max-w-[62ch] space-y-5 text-body">
      {items.map(([name, text], i) => (
        <li key={i} className="grid grid-cols-[1.75rem_1fr] gap-x-3">
          <span aria-hidden="true" className="font-head pt-px font-medium text-ink">
            {i + 1}
          </span>
          <div>
            <strong className="font-semibold text-ink">{name}</strong>
            <div className="mt-0.5">{tie(text)}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-10 gap-y-7 text-body @2xl:grid-cols-2">
      {items.map(([name, text]) => (
        <div key={name}>
          <dt className="font-semibold text-ink">{name}</dt>
          <dd className="mt-1">{tie(text)}</dd>
        </div>
      ))}
    </dl>
  );
}
