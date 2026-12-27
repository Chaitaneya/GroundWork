import { useEffect } from "react";

/** The name on the browser tab, so ten open tabs can be told apart. */
export function useTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} | GroundWork` : "GroundWork library";
  }, [title]);
}
