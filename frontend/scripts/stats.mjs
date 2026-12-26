// How people use the site, day by day. The numbers come from Cloudflare, through
// the login you made with "wrangler login".
//
//   npm run stats          the last two weeks
//   npm run stats 60       the last 60 days

import { execFileSync } from "node:child_process";
import { join } from "node:path";

const days = Math.min(Math.max(Number(process.argv[2]) || 14, 1), 366);
const sql = `SELECT day, what, n FROM totals WHERE day > date('now', '-${days} days') ORDER BY day DESC`;
const here = join(import.meta.dirname, "..");
let rows;
try {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "groundwork-stats", "--remote", "--json", "--command", sql], { cwd: here, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });
  rows = JSON.parse(out.slice(out.indexOf("["))).flatMap((r) => r.results);
} catch (err) {
  const why = `${err.stdout ?? ""}${err.stderr ?? ""}`;
  if (!/no such table/i.test(why)) throw new Error(why.trim() || err.message);
  rows = [];
}
if (!rows.length) {
  console.log("Nothing counted yet.");
  process.exit();
}

const columns = [["pdf", "PDFs"], ["sample", "Sample"], ["ask", "Answers"], ["summary", "Summaries"], ["cards", "Decks"], ["quiz", "Quizzes"], ["failed", "Failed"], ["limit", "Hit limit"], ["signin", "Sign-ins"], ["anki", "To Anki"], ["quizlet", "To Quizlet"]];
const table = new Map();
for (const { day, what, n } of rows) table.set(day, { ...table.get(day), [what]: n });
const sum = {};
for (const { what, n } of rows) sum[what] = (sum[what] ?? 0) + n;
const line = (label, numbers) => label.padEnd(12) + columns.map(([key, name]) => String(numbers[key] ?? "·").padStart(name.length + 2)).join("");
console.log(`${"Day (UTC)".padEnd(12)}${columns.map(([, name]) => `  ${name}`).join("")}`);
for (const [day, numbers] of table) console.log(line(day, numbers));
console.log(line("Together", sum));
