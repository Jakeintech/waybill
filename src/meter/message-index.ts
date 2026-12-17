import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Which transcripts hold which responses.
 *
 * A fork copies its parent's history into its own file, restamped with its
 * own session id, so nothing in the file says which lines are copies. The
 * message id does: it names one API response, and a response is paid for
 * once. When several transcripts hold one, the session that started first
 * made it and the others copied it.
 *
 * The answer depends on the transcripts alone, never on the order they are
 * metered in. The one exception is a session whose transcript is gone: what
 * it already counted cannot be recomputed, so it keeps it.
 *
 * This is a cache under `rollups/` (gitignored, machine-local). Losing it
 * costs one re-meter of the transcripts still on disk.
 */

export interface Holding {
  path: string;
  /** First timestamp in the transcript: when the session started. */
  firstTs: string;
  /** 0 for a session or an ordinary subagent; a forked subagent's depth. It
   * ranks below everything it can have copied from. */
  forkDepth: number;
  ids: string[];
}

interface Entry extends Holding {
  /** Ids it holds but left to another session when last metered. */
  yielded: Set<string>;
}

interface IndexLine {
  s: string;
  p: string;
  t: string;
  f?: number;
  ids: string[];
  y?: string[];
}

export function messageIndexPath(home: string): string {
  return join(home, "rollups", "message-index.jsonl");
}

/** How deep a forked subagent is, from the metadata file Claude Code writes
 * beside its transcript; 0 for anything that is not one. */
export function forkDepth(transcriptPath: string): number {
  try {
    const meta = JSON.parse(readFileSync(transcriptPath.replace(/\.jsonl$/, ".meta.json"), "utf8")) as {
      isFork?: unknown;
      spawnDepth?: unknown;
    };
    if (meta.isFork !== true) return 0;
    return typeof meta.spawnDepth === "number" && meta.spawnDepth > 0 ? meta.spawnDepth : 1;
  } catch {
    return 0;
  }
}

export class MessageIndex {
  private readonly path: string;
  private readonly sessions = new Map<string, Entry>();
  /** message id → the sessions holding it. Nearly always one. */
  private readonly holders = new Map<string, string[]>();
  /** Whether a transcript is on disk, asked once per run. */
  private readonly onDisk = new Map<string, boolean>();

  constructor(home: string) {
    this.path = messageIndexPath(home);
    if (!existsSync(this.path)) return;
    let lines = 0;
    let torn = false;
    for (const text of readFileSync(this.path, "utf8").split("\n")) {
      if (text === "") continue;
      lines += 1;
      try {
        const l = JSON.parse(text) as IndexLine;
        this.set(l.s, { path: l.p, firstTs: l.t, forkDepth: l.f ?? 0, ids: l.ids, yielded: new Set(l.y ?? []) });
      } catch {
        torn = true; // that session reads as unknown and is metered again
      }
    }
    // Each re-meter appends a fresh line; drop the stale ones now and then,
    // and a torn one at once, so the next append starts on its own line.
    if (torn || lines > 2 * this.sessions.size + 100) {
      writeFileSync(`${this.path}.tmp`, [...this.sessions.keys()].map((s) => this.line(s)).join(""), "utf8");
      renameSync(`${this.path}.tmp`, this.path);
    }
  }

  private set(session: string, entry: Entry): void {
    const ids = new Set(entry.ids);
    for (const id of this.sessions.get(session)?.ids ?? []) {
      if (ids.has(id)) continue;
      const rest = this.holders.get(id)!.filter((s) => s !== session);
      if (rest.length > 0) this.holders.set(id, rest);
      else this.holders.delete(id);
    }
    for (const id of ids) {
      const held = this.holders.get(id);
      if (held === undefined) this.holders.set(id, [session]);
      else if (!held.includes(session)) held.push(session);
    }
    this.sessions.set(session, entry);
  }

  private line(session: string): string {
    const e = this.sessions.get(session)!;
    const l: IndexLine = {
      s: session,
      p: e.path,
      t: e.firstTs,
      ...(e.forkDepth > 0 ? { f: e.forkDepth } : {}),
      ids: e.ids,
      ...(e.yielded.size > 0 ? { y: [...e.yielded] } : {}),
    };
    return JSON.stringify(l) + "\n";
  }

  private exists(session: string): boolean {
    const { path } = this.sessions.get(session)!;
    const known = this.onDisk.get(path) ?? existsSync(path);
    this.onDisk.set(path, known);
    return known;
  }

  /** The session a response counts for. */
  private ownerOf(id: string): string | null {
    const held = this.holders.get(id) ?? [];
    if (held.length < 2) return held[0] ?? null;
    let best: string | null = null;
    for (const s of held) {
      if (!this.exists(s)) {
        if (!this.sessions.get(s)!.yielded.has(id)) return s;
        continue;
      }
      if (best === null || this.before(s, best)) best = s;
    }
    return best;
  }

  private before(a: string, b: string): boolean {
    const [x, y] = [this.sessions.get(a)!, this.sessions.get(b)!];
    if (x.forkDepth !== y.forkDepth) return x.forkDepth < y.forkDepth;
    if (x.firstTs !== y.firstTs) return x.firstTs < y.firstTs;
    return a < b;
  }

  /** Does what this session last counted still match who owns what? */
  isSettled(session: string): boolean {
    const e = this.sessions.get(session);
    return e !== undefined && e.ids.every((id) => (this.ownerOf(id) !== session) === e.yielded.has(id));
  }

  /** Record what a transcript holds. Returns the ids that count for another
   * session, and the transcripts whose own count this changes. */
  hold(session: string, holding: Holding): { foreign: Set<string>; unsettled: string[] } {
    const touched = new Set([...(this.sessions.get(session)?.ids ?? []), ...holding.ids]);
    const entry: Entry = { ...holding, yielded: new Set() };
    this.onDisk.set(holding.path, true);
    this.set(session, entry);
    for (const id of holding.ids) if (this.ownerOf(id) !== session) entry.yielded.add(id);
    const others = new Set<string>();
    for (const id of touched) for (const s of this.holders.get(id) ?? []) if (s !== session) others.add(s);
    const unsettled = [...others]
      .sort()
      .filter((s) => this.exists(s) && !this.isSettled(s))
      .map((s) => this.sessions.get(s)!.path);
    return { foreign: entry.yielded, unsettled };
  }

  /** Persist a session's holding, after its events are on disk. */
  save(session: string): void {
    mkdirSync(dirname(this.path), { recursive: true });
    appendFileSync(this.path, this.line(session), "utf8");
  }
}
