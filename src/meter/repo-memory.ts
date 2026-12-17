import type { SessionEvent, UsageEvent } from "../core/events.ts";

/**
 * Repos the ledger has already recorded. A directory's repo is read from
 * disk, and directories go away: worktrees are pruned, clones are deleted.
 * Every re-meter after that would read "no repo" and supersede the fact with
 * a null. The history is append-only, so the fact is still there; this is
 * how the meter asks for it, superseded events included.
 */
export class RepoMemory {
  /** session id → the last repo recorded for it. */
  private readonly bySession = new Map<string, string>();
  /** `session|turn` → the last repo recorded for that turn (rules v3+;
   * earlier rules booked every turn to the session's first directory). */
  private readonly byTurn = new Map<string, string>();

  constructor(sessions: SessionEvent[], usage: UsageEvent[]) {
    this.learn(sessions, usage);
  }

  learn(sessions: SessionEvent[], usage: UsageEvent[]): void {
    for (const s of sessions) {
      if (s.kind === "session" && s.repo !== null) this.bySession.set(s.session_id, s.repo);
    }
    for (const u of usage) {
      if (u.kind !== "usage" || u.repo === null || Number(u.attribution.rules_version) < 3) continue;
      this.byTurn.set(`${u.session_id}|${u.turn.index}`, u.repo);
    }
  }

  forTurn(sessionId: string, turnIndex: number): string | null {
    return this.byTurn.get(`${sessionId}|${turnIndex}`) ?? null;
  }

  forSession(sessionId: string): string | null {
    return this.bySession.get(sessionId) ?? null;
  }
}
