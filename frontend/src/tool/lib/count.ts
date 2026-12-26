import type { Counted } from "./limits";

/** Adds one to a daily total on our server, such as "cards". Only that word goes
 *  out. Test copies and other people's sites don't count toward ours. */
export function count(what: Counted) {
  if (location.origin === import.meta.env.SITE_URL) navigator.sendBeacon?.("/api/count", what);
}
