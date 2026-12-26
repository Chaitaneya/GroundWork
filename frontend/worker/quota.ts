// Counts free questions. One Durable Object holds every count, so two visitors
// asking in the same instant can't both take the last one.

import { DurableObject } from "cloudflare:workers";
import { FREE_LIMITS } from "../src/tool/lib/limits";

export type Verdict = "ok" | "visitor_limit" | "day_limit";

export class FreeQuota extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS used (day TEXT, who TEXT, n INTEGER, PRIMARY KEY (day, who))");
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

  take(day: string, visitor: string): Verdict {
    if (this.count(day, "all") >= FREE_LIMITS.perDay) return "day_limit";
    if (this.count(day, visitor) >= FREE_LIMITS.perNetwork) return "visitor_limit";
    this.ctx.storage.sql.exec("DELETE FROM used WHERE day <> ?", day); // yesterday's visitors are none of our business
    this.add(day, "all", 1);
    this.add(day, visitor, 1);
    return "ok";
  }

  /** The AI failed, so the question shouldn't count. */
  giveBack(day: string, visitor: string) {
    this.add(day, "all", -1);
    this.add(day, visitor, -1);
  }
}
