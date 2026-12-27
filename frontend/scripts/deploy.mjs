// Puts the site live. With your own address in SITE_URL it goes there, and
// Cloudflare's free workers.dev address goes off: the rules you set for your
// domain don't cover a second address.
//
//   npm run deploy

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { site } from "./site.mjs";

const host = site ? new URL(site).hostname : "";
const own = host && !host.endsWith(".workers.dev") ? ["--domain", host] : [];
const { status } = spawnSync("npx", ["wrangler", "deploy", ...own, ...process.argv.slice(2)], { cwd: join(import.meta.dirname, ".."), stdio: "inherit" });
process.exit(status ?? 1);
