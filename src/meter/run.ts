import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { loadConfig, type Config } from "../core/config.ts";
import { canonicalJson } from "../core/canonical.ts";
import { sha256Hex } from "../core/sha.ts";
import type {
  AmbiguityEvent,
  ExceptionEvent,
  LedgerEntry,
  PinEntry,
  ResolutionEvent,
  SessionEvent,
  UsageEvent,
} from "../core/events.ts";
import { rootSessionId, subagentSessionId } from "../core/events.ts";
import { appendEvents, authoritative, readEvents } from "../core/streams.ts";
import { RULES_VERSION } from "../attribution/resolver.ts";
import { acquireLock, releaseLock } from "./lock.ts";
import { METER_LOGIC_VERSION, meterTranscript, selectOpenEntries } from "./meter.ts";
import { parseTranscript, sessionIdFromPath, transcriptOwner } from "./transcript.ts";
import { forkDepth, MessageIndex } from "./message-index.ts";
import { RepoMemory } from "./repo-memory.ts";
import { isCurrent, loadState, saveState } from "./state.ts";

export interface MeterRunResult {
  session_id: string | null;
  transcript_path: string;
  skipped: boolean;
  /** This session had been metered before (checkpoint existed) — this run superseded stale events. */
  remetered: boolean;
  usage: number;
  sessions: number;
  exceptions: number;
}

/** Derive an org/name repo identity from a working directory's git remote. Local command, no network. */
export function repoFromCwd(cwd: string | null): string | null {
  if (!cwd || !existsSync(cwd)) return null;
  try {
    const url = execFileSync("git", ["-C", cwd, "remote", "get-url", "origin"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    }).trim();
    const m = /[:/]([^/:]+\/[^/:]+?)(?:\.git)?$/.exec(url);
    return m ? m[1]! : null;
  } catch {
    return null;
  }
}

/**
 * The repo a directory belongs to, for directories that may be gone. A
 * removed worktree or subfolder is answered by the nearest folder still
 * there, when that folder is inside a repository (`<repo>/.claude/
 * worktrees/x` is work on `<repo>`). Anything else stays unknown.
 */
export function repoFromDir(cwd: string): string | null {
  let dir = cwd;
  while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir);
  return repoFromCwd(dir);
}

export function defaultProjectsDir(): string {
  return join(homedir(), ".claude", "projects");
}

export function listTranscripts(projectsDir: string): string[] {
  if (!existsSync(projectsDir)) return [];
  const out: string[] = [];
  for (const proj of readdirSync(projectsDir).sort()) {
    const dir = join(projectsDir, proj);
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const f of entries.sort()) {
      if (f.endsWith(".jsonl")) {
        out.push(join(dir, f));
        continue;
      }
      // Subagent transcripts (E-02) live one level down, beside the main
      // file: projects/<proj>/<session>/subagents/agent-*.jsonl. Each is a
      // transcript in its own right and meters with its own checkpoint.
      out.push(...listSubagentTranscripts(join(dir, f)));
    }
  }
  return out;
}

/** The subagent transcripts belonging to a session directory (or to a main
 * transcript path — `<dir>/<session>.jsonl` keeps them at `<dir>/<session>/
 * subagents/`). Sorted, `.jsonl` only (a `.meta.json` sits beside each). */
export function listSubagentTranscripts(sessionDirOrTranscript: string): string[] {
  const sessionDir = sessionDirOrTranscript.endsWith(".jsonl")
    ? sessionDirOrTranscript.slice(0, -".jsonl".length)
    : sessionDirOrTranscript;
  const subagentsDir = join(sessionDir, "subagents");
  let entries: string[];
  try {
    entries = readdirSync(subagentsDir);
  } catch {
    return [];
  }
  return entries
    .filter((f) => f.endsWith(".jsonl"))
    .sort()
    .map((f) => join(subagentsDir, f));
}

/**
 * Fingerprint of everything that can change a session's attribution without
 * the transcript growing: pins, open entries, repo defaults, and applied
 * inbox resolutions. Any change invalidates the meter fast path, so pins
 * and resolutions take effect on the next mine/meter run — never silently
 * skipped.
 */
export function attributionFingerprint(
  ledgerEvents: Array<LedgerEntry | PinEntry>,
  exceptionEvents: ExceptionEvent[],
  config: Config,
): string {
  const pins = authoritative(ledgerEvents)
    .filter((e): e is PinEntry => e.kind === "pin")
    .map((p) => ({ id: p.id, session: p.session_id, account: p.account, range: p.range }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const open = selectOpenEntries(ledgerEvents)
    .map((e) => ({ key: e.tracker_key, repo: e.repo }))
    .sort((a, b) => ((a.key ?? "") < (b.key ?? "") ? -1 : 1));
  const resolutions = exceptionEvents
    .filter((e): e is ResolutionEvent => e.kind === "resolution")
    .map((r) => ({ resolves: r.resolves, account: r.account }))
    .sort((a, b) => (a.resolves < b.resolves ? -1 : 1));
  return sha256Hex(
    canonicalJson({
      rules: RULES_VERSION,
      pins,
      open,
      defaults: config.metering.repo_defaults,
      pattern: config.metering.branch_key_pattern,
      project_keys: config.tracker.project_keys,
      resolutions,
    }),
  );
}

/** Applied inbox resolutions for a session, as turn-index → account. */
export function turnOverridesFor(
  sessionId: string,
  exceptionEvents: ExceptionEvent[],
): Map<number, string> {
  const ambiguities = new Map<string, AmbiguityEvent>();
  for (const e of exceptionEvents) {
    if (e.kind === "ambiguity" && (e as AmbiguityEvent).session_id === sessionId) {
      ambiguities.set(e.id, e as AmbiguityEvent);
    }
  }
  const overrides = new Map<number, string>();
  for (const e of exceptionEvents) {
    if (e.kind !== "resolution") continue;
    const r = e as ResolutionEvent;
    const amb = ambiguities.get(r.resolves);
    if (amb) overrides.set(amb.turn.index, r.account);
  }
  return overrides;
}

/** Leading-lines session-identity probe — the fast path must not pay for a
 * full parse. Reads a handful of lines, not just the first: transcripts
 * often open with a `type:"summary"` line that carries no sessionId.
 * Returns the same effective id the meter derives: composite for a
 * subagent transcript (agentId on the identity line), plain otherwise —
 * so checkpoints and the duplicate guard never confuse a subagent file
 * with its parent session. `owner` (transcriptOwner) outranks the id on the
 * first line, as it does in the parser. */
function probeSessionId(raw: string, owner: string | null): string | null {
  let start = 0;
  for (let i = 0; i < 8 && start < raw.length; i++) {
    const nl = raw.indexOf("\n", start);
    const line = nl === -1 ? raw.slice(start) : raw.slice(start, nl);
    start = nl === -1 ? raw.length : nl + 1;
    try {
      const parsed = JSON.parse(line) as { sessionId?: string; agentId?: string };
      if (typeof parsed.sessionId === "string") {
        return typeof parsed.agentId === "string" && parsed.agentId !== ""
          ? subagentSessionId(owner ?? parsed.sessionId, parsed.agentId)
          : (owner ?? parsed.sessionId);
      }
    } catch {
      // not JSON — keep probing
    }
  }
  return null;
}

/**
 * Everything meterFile reads from the home besides the transcript itself,
 * loadable once and shared across a walk (E-10): without it, every file in
 * a `--all` pass re-reads and re-parses all four streams — quadratic on
 * exactly the path init now takes on first run. Events appended during the
 * walk are pushed back into the arrays, so a shared context observes the
 * same state a per-file reload would.
 */
export interface MeterContext {
  config: Config;
  pricingDigest: string;
  ledgerEvents: Array<LedgerEntry | PinEntry>;
  usage: UsageEvent[];
  sessions: SessionEvent[];
  exceptions: ExceptionEvent[];
  repoMemory: RepoMemory;
  messages: MessageIndex;
  fingerprint: string;
}

export function loadMeterContext(home: string): MeterContext {
  const config = loadConfig(home);
  const ledgerEvents = readEvents<LedgerEntry | PinEntry>(home, "ledger");
  const exceptions = readEvents<ExceptionEvent>(home, "exceptions");
  const usage = readEvents<UsageEvent>(home, "usage");
  const sessions = readEvents<SessionEvent>(home, "sessions");
  return {
    config,
    pricingDigest: sha256Hex(canonicalJson(config.pricing)),
    ledgerEvents,
    usage,
    sessions,
    exceptions,
    repoMemory: new RepoMemory(sessions, usage),
    messages: new MessageIndex(home),
    // Stable across a walk: metering appends ambiguities/gaps, never the
    // resolutions, pins, or open entries the fingerprint is built from.
    fingerprint: attributionFingerprint(ledgerEvents, exceptions, config),
  };
}

/**
 * Meter one transcript into the home's streams. Deterministic given inputs;
 * idempotent by event id. Pass force=true to bypass the fast path outright.
 * `ctx` shares the home's stream reads across a walk — behavior is
 * identical with or without it.
 *
 * When this transcript changes what another one may count (a fork's original
 * arriving after the fork), that one is metered again before returning.
 */
export function meterFile(
  home: string,
  transcriptPath: string,
  repoHint: string | null,
  force = false,
  ctx?: MeterContext,
): MeterRunResult {
  const shared = ctx ?? null;
  const config = shared?.config ?? loadConfig(home);
  const state = loadState(home);
  // Stat before read: bytes appended between the two calls then read as a
  // larger size next run (stale checkpoint → re-meter) instead of being
  // checkpointed as metered without ever being parsed.
  const fileBytes = statSync(transcriptPath).size;
  const raw = readFileSync(transcriptPath, "utf8");
  const pricingDigest = shared?.pricingDigest ?? sha256Hex(canonicalJson(config.pricing));

  const ledgerEvents = shared?.ledgerEvents ?? readEvents<LedgerEntry | PinEntry>(home, "ledger");
  const existingExceptions = shared?.exceptions ?? readEvents<ExceptionEvent>(home, "exceptions");
  const fingerprint =
    shared?.fingerprint ?? attributionFingerprint(ledgerEvents, existingExceptions, config);

  // Duplicate-transcript guard: two on-disk files carrying one sessionId
  // (a copied project dir, a restored backup) must not take turns
  // superseding each other's receipts on every run. The checkpointed path
  // wins while it still exists and is at least as complete; the loser is
  // skipped, never metered. A file that is named for the session outranks
  // one that is not, whatever their sizes: the other is a fork's copy.
  const duplicateOf = (sid: string): boolean => {
    const cp = Object.hasOwn(state.sessions, sid) ? state.sessions[sid] : undefined;
    if (!cp || cp.transcript_path === transcriptPath) return false;
    if (!existsSync(cp.transcript_path)) return false;
    const named = (path: string): boolean => sessionIdFromPath(path) === rootSessionId(sid);
    if (named(transcriptPath) !== named(cp.transcript_path)) return named(cp.transcript_path);
    try {
      return statSync(cp.transcript_path).size >= fileBytes;
    } catch {
      return false;
    }
  };

  const messages = shared?.messages ?? new MessageIndex(home);
  const current = (sid: string): boolean =>
    isCurrent(state, sid, fileBytes, pricingDigest, fingerprint) && messages.isSettled(sid);

  const owner = transcriptOwner(transcriptPath, raw);
  const probedId = probeSessionId(raw, owner);
  if (!force && probedId !== null) {
    if (current(probedId) || duplicateOf(probedId)) {
      return { session_id: probedId, transcript_path: transcriptPath, skipped: true, remetered: false, usage: 0, sessions: 0, exceptions: 0 };
    }
  }

  const probe = parseTranscript(raw, {
    branchKeyPattern: config.metering.branch_key_pattern,
    projectKeys: config.tracker.project_keys,
    owner,
  });
  const sessionId =
    probe.sessionId !== null && probe.agentId !== null
      ? subagentSessionId(probe.sessionId, probe.agentId)
      : probe.sessionId;
  if (!force && sessionId !== null && sessionId !== probedId) {
    if (current(sessionId) || duplicateOf(sessionId)) {
      return { session_id: sessionId, transcript_path: transcriptPath, skipped: true, remetered: false, usage: 0, sessions: 0, exceptions: 0 };
    }
  }

  const hadCheckpoint = sessionId !== null && Object.hasOwn(state.sessions, sessionId);
  const existingUsage = shared?.usage ?? readEvents<UsageEvent>(home, "usage");
  const existingSessions = shared?.sessions ?? readEvents<SessionEvent>(home, "sessions");

  const memory = shared?.repoMemory ?? new RepoMemory(existingSessions, existingUsage);

  // Memoized per-cwd repo lookup for multi-directory sessions: one git
  // remote read per distinct directory, not per turn.
  const repoByCwd = new Map<string, string | null>();
  const resolveRepo = (cwd: string): string | null => {
    if (!repoByCwd.has(cwd)) repoByCwd.set(cwd, repoFromDir(cwd));
    return repoByCwd.get(cwd) ?? null;
  };

  // The hint describes the main session's directory. A subagent often works
  // somewhere else, so for it the directory it ran in comes first.
  const fromDir = probe.cwd !== null ? resolveRepo(probe.cwd) : null;
  const repo =
    (probe.agentId !== null ? (fromDir ?? repoHint) : (repoHint ?? fromDir)) ??
    (sessionId !== null ? memory.forSession(sessionId) : null);

  const held =
    sessionId !== null
      ? messages.hold(sessionId, {
          path: transcriptPath,
          firstTs: probe.firstTs ?? "",
          forkDepth: probe.agentId !== null ? forkDepth(transcriptPath) : 0,
          ids: probe.messageIds,
        })
      : null;

  const out = meterTranscript({
    transcriptPath,
    raw,
    repo,
    config,
    ledgerEvents,
    existingUsage,
    existingSessions,
    existingExceptions,
    turnOverrides: sessionId !== null ? turnOverridesFor(sessionId, existingExceptions) : new Map(),
    resolveRepo,
    recordedRepo: (turnIndex) => (sessionId !== null ? memory.forTurn(sessionId, turnIndex) : null),
    ...(held && held.foreign.size > 0 ? { foreign: held.foreign } : {}),
  });

  appendEvents(home, "usage", out.newUsage);
  appendEvents(home, "sessions", out.newSessions);
  appendEvents(home, "exceptions", out.newExceptions);
  if (shared) {
    shared.usage.push(...out.newUsage);
    shared.sessions.push(...out.newSessions);
    shared.exceptions.push(...out.newExceptions);
    memory.learn(out.newSessions, out.newUsage);
  }

  if (out.sessionId !== null) {
    const lastTurn = out.transcript.turns[out.transcript.turns.length - 1];
    state.sessions[out.sessionId] = {
      transcript_path: transcriptPath,
      file_bytes: fileBytes,
      last_message_id: lastTurn?.lastMessageId ?? null,
      transcript_version: out.transcript.version,
      metered_through_ts: out.transcript.lastTs,
      rules_version: RULES_VERSION,
      meter_version: METER_LOGIC_VERSION,
      pricing_digest: pricingDigest,
      pricing_version: config.pricing.version,
      attribution_inputs: fingerprint,
    };
    saveState(home, state);
    messages.save(out.sessionId);
  }
  // Each of these settles against the same holdings, so this ends once every
  // transcript agrees with the index. One unreadable file must not fail this
  // one: it stays unsettled, and the next walk takes it up.
  for (const path of held?.unsettled ?? []) {
    try {
      meterFile(home, path, null, false, ctx);
    } catch {
      continue;
    }
  }

  return {
    session_id: out.sessionId,
    transcript_path: transcriptPath,
    skipped: false,
    remetered: hadCheckpoint,
    usage: out.newUsage.length,
    sessions: out.newSessions.length,
    exceptions: out.newExceptions.length,
  };
}

export interface MeterAllResult {
  metered: number;
  already_current: number;
  failures: number;
}

/**
 * Meter every transcript under projectsDir, quietly — no stdout, the
 * caller reports. The init path runs this (E-04) so the FIRST receipt
 * carries token totals instead of "no metered sessions". Takes the miner
 * lock; returns null when another metering process holds it.
 */
export function meterAllQuiet(
  home: string,
  projectsDir: string,
  onError?: (path: string, err: Error) => void,
): MeterAllResult | null {
  if (!acquireLock(home)) return null;
  const result: MeterAllResult = { metered: 0, already_current: 0, failures: 0 };
  try {
    const ctx = loadMeterContext(home);
    for (const p of listTranscripts(projectsDir)) {
      try {
        const r = meterFile(home, p, null, false, ctx);
        if (r.skipped) result.already_current += 1;
        else result.metered += 1;
      } catch (err) {
        result.failures += 1;
        onError?.(p, err as Error);
      }
    }
  } finally {
    releaseLock(home);
  }
  return result;
}

/**
 * Meter a main transcript plus its sibling subagent transcripts (E-02).
 * The queued SessionEnd capture names only the main file, so the queue
 * path discovers `<transcript-dir>/<session>/subagents/*.jsonl` here —
 * `--all` walks find them via listTranscripts instead. One failing file
 * never blocks the others; errors surface through `onError`.
 */
export function meterFileWithSubagents(
  home: string,
  transcriptPath: string,
  repoHint: string | null,
  force = false,
  onError?: (path: string, err: Error) => void,
  ctx?: MeterContext,
): MeterRunResult[] {
  const results: MeterRunResult[] = [];
  for (const p of [transcriptPath, ...listSubagentTranscripts(transcriptPath)]) {
    try {
      results.push(meterFile(home, p, repoHint, force, ctx));
    } catch (err) {
      if (p === transcriptPath) throw err; // the named file keeps its contract
      onError?.(p, err as Error);
    }
  }
  return results;
}
