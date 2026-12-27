// The site's own address, for the build and for telling search engines.
// Set SITE_URL in .env.production.local once your domain is on Cloudflare.

import { createHash } from "node:crypto";
import { join } from "node:path";
import { loadEnv } from "vite";

export const env = loadEnv("production", join(import.meta.dirname, ".."), ["VITE_", "SITE_"]);
export const site = (env.SITE_URL ?? "").replace(/\/+$/, "");

/** IndexNow asks for a file with this name and content on the site, as proof that
 *  the message comes from its owner. It's public, so any fixed value will do. */
export const indexNowKey = createHash("sha256").update(`groundwork ${site}`).digest("hex").slice(0, 32);
