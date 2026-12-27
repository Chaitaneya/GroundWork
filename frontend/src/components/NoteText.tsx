import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm, { type Options } from "remark-gfm";

const outside = { target: "_blank", rel: "noreferrer" };
const LINKS: Components = {
  a: ({ href, children }) => (
    <a href={href} {...outside}>
      {children}
    </a>
  ),
  img: ({ src, alt }) => (
    <a href={typeof src === "string" ? src : undefined} {...outside}>
      {alt || "Image"}
    </a>
  ),
  // A wide table scrolls by itself, not with the page.
  table: ({ children }) => (
    <div className="tablebox" role="region" aria-label="Table" tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
};
// Tables are an extension of Markdown. "~60 to ~70" stays a range: only ~~two~~ cross out.
const TABLES: [typeof remarkGfm, Options] = [remarkGfm, { singleTilde: false }];

/** A note, from Markdown. Opening one never loads anything from another site.
 *  A hostile file could make the AI write an image whose address carries your
 *  text away. So AI notes get no images and no links, and yours show an image
 *  as a link you can choose to open. */
export default function NoteText({ children, fromAi }: { children: string; fromAi: boolean }) {
  return (
    <ReactMarkdown remarkPlugins={[TABLES]} disallowedElements={fromAi ? ["img", "a"] : []} unwrapDisallowed components={LINKS}>
      {children}
    </ReactMarkdown>
  );
}
