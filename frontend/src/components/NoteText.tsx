import ReactMarkdown, { type Components } from "react-markdown";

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
};

/** A note, from Markdown. Opening one never loads anything from another site.
 *  A hostile file could make the AI write an image whose address carries your
 *  text away. So AI notes get no images and no links, and yours show an image
 *  as a link you can choose to open. */
export default function NoteText({ children, fromAi }: { children: string; fromAi: boolean }) {
  return (
    <ReactMarkdown disallowedElements={fromAi ? ["img", "a"] : []} unwrapDisallowed components={LINKS}>
      {children}
    </ReactMarkdown>
  );
}
