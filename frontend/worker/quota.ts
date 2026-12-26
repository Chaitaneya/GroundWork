// Counts free questions. One Durable Object holds every count, so two visitors
// asking in the same instant can't both take the last one.

import { DurableObject } from "cloudflare:workers";
import { FREE_LIMITS } from "../src/tool/lib/limits";
import { visitorId } from "./question";

export type Verdict = "ok" | "visitor_limit" | "day_limit";

export class FreeQuota extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS used (day TEXT, who TEXT, n INTEGER, PRIMARY KEY (day, who))");
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS secret (day TEXT PRIMARY KEY, value TEXT)");
  }

  /** A random secret for the day. Without it, nobody can tell which network a
   *  stored code stands for. It's deleted with the day's counts. */
  private secret(day: string): string {
    const { sql } = this.ctx.storage;
    sql.exec("INSERT OR IGNORE INTO secret VALUES (?, ?)", day, crypto.randomUUID() + crypto.randomUUID());
    return sql.exec<{ value: string }>("SELECT value FROM secret WHERE day = ?", day).one().value;
  }

  private count(day: string, who: string): number {
    return this.ctx.storage.sql.exec<{ n: number }>("SELECT n FROM used WHERE day = ? AND who = ?", day, who).toArray()[0]?.n ?? 0;
  }

  private add(day: string, who: string, by: number) {
    this.ctx.storage.sql.exec(
      "INSERT INTO used VALUES (?1, ?2, MAX(0, ?3)) ON CONFLICT (day, who) DO UPDATE SET n = MAX(0, n + ?3)",
      day, who, by,
    );
  }

  async take(day: string, address: string): Promise<{ verdict: Verdict; visitor: string }> {
    const visitor = await visitorId(address, day, this.secret(day));
    // No waiting from here on, so nobody gets in between the check and the count.
    if (this.count(day, "all") >= FREE_LIMITS.perDay) return { verdict: "day_limit", visitor };
    if (this.count(day, visitor) >= FREE_LIMITS.perNetwork) return { verdict: "visitor_limit", visitor };
    // Yesterday's visitors are none of our business.
    this.ctx.storage.sql.exec("DELETE FROM used WHERE day <> ?", day);
    this.ctx.storage.sql.exec("DELETE FROM secret WHERE day <> ?", day);
    this.add(day, "all", 1);
    this.add(day, visitor, 1);
    return { verdict: "ok", visitor };
  }

  /** The AI failed, so the question shouldn't count. */
  giveBack(day: string, visitor: string) {
    this.add(day, "all", -1);
    this.add(day, visitor, -1);
  }
}
