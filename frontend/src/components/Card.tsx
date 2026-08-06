import type { HTMLAttributes, ReactNode } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Lifts and deepens its shadow on hover — for rows that lead somewhere
   *  (a subject, a topic, a document). Leave off for static panels. */
  interactive?: boolean;
  className?: string;
  children?: ReactNode;
}

/** A liftable surface — the shared shape/shadow/border every card-like
 *  container in the app should share. Padding and layout stay the
 *  caller's job via className, since those genuinely vary by context. */
export default function Card({ interactive, className = "", children, ...rest }: CardProps) {
  return (
    <div className={`card ${interactive ? "card-interactive" : ""} ${className}`} {...rest}>
      {children}
    </div>
  );
}
