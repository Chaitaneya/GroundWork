// Building blocks for the public pages. Each page is a document: numbered
// sheets, with lines the panel's answers can point at.

import { Children, cloneElement, isValidElement, type CSSProperties, type ReactNode } from "react";
import { FileIcon } from "../../components/icons";

export const REPO_URL = "https://github.com/Chaitaneya/GroundWork";

export function Sheet({ n, first, children }: { n: number; first?: boolean; children: ReactNode }) {
  return (
    <section
      data-page={n}
      className={`sheet @container relative ${first ? "flex min-h-[min(46rem,calc(100dvh-8.5rem))] flex-col max-lg:min-h-0" : ""}`}
      style={first ? ({ viewTransitionName: "first-page" } as CSSProperties) : undefined}
    >
      <div
        className={`px-(--pad) [--pad:clamp(1.375rem,7.5cqi,5rem)] ${
          first
            ? "flex flex-1 flex-col pt-[clamp(2.25rem,7cqi,4.5rem)] pb-[clamp(3.5rem,7cqi,4.5rem)]"
            : "pt-[clamp(2.75rem,8cqi,5.25rem)] pb-[clamp(4.25rem,9cqi,6rem)]"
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

/** The part of a headline that arrives already marked: the panel's first
 *  answer points at it. */
export function Promise({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <span data-line="promise" className="line on intro" style={{ "--delay": `${700 + delay}ms` } as CSSProperties}>
      {children}
    </span>
  );
}

/** How wide Schibsted Grotesk's letters are at headline weight, in ems. */
const LETTERS: [number, string][] = [
  [0.21, " "], [0.29, "i,’!"], [0.3, "l"], [0.31, "j.:"], [0.37, "f"], [0.38, "t"], [0.41, "1"], [0.43, "I"], [0.46, "r-"], [0.55, "sz"],
  [0.57, "7?"], [0.58, "Lg"], [0.59, "FJc"], [0.6, "ae23"], [0.61, "Ehkovxy"], [0.62, "nu5689"], [0.63, "bdpq04"], [0.64, "Z"], [0.65, "S"],
  [0.66, "Y"], [0.68, "BP"], [0.69, "RT"], [0.72, "CUV"], [0.73, "GK"], [0.74, "ADX"], [0.76, "H"], [0.77, "NOQ"], [0.89, "w"], [0.92, "m"],
  [0.94, "M"], [1.01, "W"],
];
const WIDTH = new Map(LETTERS.flatMap(([width, letters]) => [...letters].map((c): [string, number] => [c, width])));
const TRACKING = -0.047; // the same as .headline in index.css

const textOf = (node: ReactNode): string =>
  Children.toArray(node)
    .map((c) => (isValidElement<{ children?: ReactNode }>(c) ? textOf(c.props.children) : String(c)))
    .join("");
const widthOf = (line: string) => [...line.trim()].reduce((sum, c) => sum + (WIDTH.get(c) ?? 0.65) + TRACKING, 0);

/** One child per printed line. The type is as big as the longest line allows,
 *  so no line ever wraps, on a phone or a wide screen. */
export function Headline({ children }: { children: ReactNode }) {
  const longest = Math.max(...Children.toArray(children).map((line) => widthOf(textOf(line))));
  return (
    <h1 className="headline" style={{ "--fit": `calc((100cqi - 2 * var(--pad)) / ${(longest * 1.02).toFixed(2)})` } as CSSProperties}>
      {children}
    </h1>
  );
}

export const Lead = ({ children }: { children: ReactNode }) => (
  <p className="max-w-[34ch] text-lead text-soft">{children}</p>
);

export const Title = ({ children }: { children: ReactNode }) => (
  <h2 className="max-w-[19ch] text-title font-bold">{children}</h2>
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
    <div className="mt-auto pt-9">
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
          <span aria-hidden="true" className="pt-px font-bold text-ink tabular-nums">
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
