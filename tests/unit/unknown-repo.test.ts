// Rules v4 and the repo memory: not knowing where a turn ran is neither a
// match for every open entry nor a reason to forget what was recorded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { meterTranscript } from "../../src/meter/meter.ts";
import { listTranscripts, meterFile, meterFileWithSubagents } from "../../src/meter/run.ts";
import { defaultConfig } from "../../src/core/config.ts";
import type { ExceptionEvent, SessionEvent, UsageEvent } from "../../src/core/events.ts";
import { appendEvents, authoritative, readEvents } from "../../src/core/streams.ts";
import { countOpenAmbiguities, openAmbiguities } from "../../src/projections/queries.ts";
import { splitFindings, verifyHome } from "../../src/verify/verify.ts";
import { makeOpened, tempHome } from "../helpers/fixtures.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const SID = "55555555-eeee-4fff-8aaa-000000000005";

function transcript(cwds: string[], opts: { agentId?: string; sid?: string } = {}): string {
  const base = { isSidechain: false, sessionId: opts.sid ?? SID, version: "2.1.241", gitBranch: "HEAD", ...(opts.agentId ? { agentId: opts.agentId } : {}) };
  return cwds
    .flatMap((cwd, i) => [
      { ...base, type: "user", promptId: `p${i}`, cwd, timestamp: `2026-08-07T09:0${i}:00Z`, message: { role: "user", content: "go" } },
      { ...base, type: "assistant", cwd, timestamp: `2026-08-07T09:0${i}:30Z`, message: { id: `m${i}${opts.agentId ?? ""}`, model: "claude-opus-4-6", role: "assistant", usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } },
    ])
    .map((l) => JSON.stringify(l))
    .join("\n");
}

const A = makeOpened({ tracker_key: "PLAT-1", title: "a", repo: "acme/platform" });
const B = makeOpened({ tracker_key: "PLAT-2", title: "b", repo: "acme/platform" });
const run = (over: Partial<Parameters<typeof meterTranscript>[0]> = {}) =>
  meterTranscript({
    transcriptPath: "/tmp/t.jsonl", raw: transcript(["/gone"]), repo: null, config: defaultConfig(),
    ledgerEvents: [], existingUsage: [], existingSessions: [], existingExceptions: [], ...over,
  });

function makeRepo(dir: string, name: string): string {
  mkdirSync(dir, { recursive: true });
  execFileSync("git", ["-C", dir, "init", "-q"], { stdio: "ignore" });
  execFileSync("git", ["-C", dir, "remote", "add", "origin", `https://github.com/${name}.git`], { stdio: "ignore" });
  return dir;
}
function write(path: string, body: string): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
  return path;
}
const usageOf = (home: string) =>
  authoritative(readEvents<UsageEvent>(home, "usage")).filter((u) => u.kind === "usage").sort((x, y) => x.turn.index - y.turn.index);
const errorsOf = (home: string) => splitFindings(verifyHome(home)).errors;

test("rules v4: a turn with no repo neither collects a lone open entry nor queues the rest", () => {
  const lone = run({ ledgerEvents: [A] });
  assert.equal(lone.newUsage[0]!.attribution.account, "unattributed");
  const two = run({ ledgerEvents: [A, B] });
  assert.deepEqual(two.newExceptions, []);
  // An entry that names no repo is still open to any turn.
  const open = run({ ledgerEvents: [makeOpened({ tracker_key: "PLAT-3", title: "c", repo: null })] });
  assert.equal(open.newUsage[0]!.attribution.account, "story:PLAT-3");
});

test("a re-meter retires questions it no longer raises, and can raise the same one again", () => {
  const raised = run({ repo: "acme/platform", ledgerEvents: [A, B] }).newExceptions;
  assert.equal(countOpenAmbiguities(raised), 1);

  const gone = run({ repo: "acme/platform", existingExceptions: raised });
  assert.deepEqual(gone.newExceptions.map((e) => [e.kind, e.supersedes]), [["correction", raised[0]!.id]]);
  const retired = [...raised, ...gone.newExceptions];
  assert.equal(countOpenAmbiguities(retired), 0);
  assert.deepEqual(run({ repo: "acme/platform", existingExceptions: retired }).newExceptions, [], "retiring is idempotent");

  const back = run({ repo: "acme/platform", ledgerEvents: [A, B], existingExceptions: retired });
  const all = [...retired, ...back.newExceptions];
  assert.equal(countOpenAmbiguities(all), 1);
  assert.notEqual(openAmbiguities(all)[0]!.id, raised[0]!.id);
  assert.deepEqual(run({ repo: "acme/platform", ledgerEvents: [A, B], existingExceptions: all }).newExceptions, []);
});

test("an answered question is never retired: its resolution still decides the turn", () => {
  const raised = run({ repo: "acme/platform", ledgerEvents: [A, B] }).newExceptions;
  const resolution = { ...raised[0]!, id: "01J5KQZ0F1H9M2N3P4Q5R6S7T8", kind: "resolution", resolves: raised[0]!.id, account: "story:PLAT-1", durable: null } as unknown as ExceptionEvent;
  const out = run({ repo: "acme/platform", existingExceptions: [...raised, resolution], turnOverrides: new Map([[1, "story:PLAT-1"]]) });
  assert.deepEqual(out.newExceptions, []);
});

test("a deleted directory does not erase the recorded repo, and a wiped one is restored from history", () => {
  const home = tempHome();
  const base = tempHome();
  try {
    const dir = makeRepo(join(base, "wt"), "acme/platform");
    const t = write(join(base, "projects", "p", `${SID}.jsonl`), transcript([dir]));
    meterFile(home, t, null);
    assert.equal(usageOf(home)[0]!.repo, "acme/platform");

    rmSync(dir, { recursive: true });
    const again = meterFile(home, t, null, true);
    assert.equal(again.usage + again.sessions, 0, "nothing changed, so nothing is superseded");

    // What 2.3.0 and earlier did at this point: supersede the repo with null.
    const wiped = meterTranscript({
      transcriptPath: t, raw: transcript([dir]), repo: null, config: defaultConfig(), ledgerEvents: [],
      existingUsage: readEvents<UsageEvent>(home, "usage"), existingSessions: readEvents<SessionEvent>(home, "sessions"), existingExceptions: [],
    });
    appendEvents(home, "usage", wiped.newUsage);
    appendEvents(home, "sessions", wiped.newSessions);
    assert.equal(usageOf(home)[0]!.repo, null);

    meterFile(home, t, null, true);
    assert.equal(usageOf(home)[0]!.repo, "acme/platform");
    assert.equal(authoritative(readEvents<SessionEvent>(home, "sessions"))[0]!.repo, "acme/platform");
    assert.deepEqual(errorsOf(home), []);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

test("a multi-directory session keeps each turn's repo after one directory is deleted", () => {
  const home = tempHome();
  const base = tempHome();
  try {
    const one = makeRepo(join(base, "one"), "acme/one");
    const two = makeRepo(join(base, "two"), "acme/two");
    const t = write(join(base, "projects", "p", `${SID}.jsonl`), transcript([one, two]));
    meterFile(home, t, null);
    rmSync(two, { recursive: true });
    assert.equal(meterFile(home, t, null, true).usage, 0);
    assert.deepEqual(usageOf(home).map((u) => u.repo), ["acme/one", "acme/two"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

test("a subagent is booked to the repo it ran in, not to its parent's", () => {
  const home = tempHome();
  const base = tempHome();
  try {
    const dir = makeRepo(join(base, "main"), "acme/platform");
    const other = makeRepo(join(base, "other"), "acme/other");
    const main = write(join(base, "projects", "p", `${SID}.jsonl`), transcript([dir]));
    const agent = (id: string, cwd: string) =>
      write(join(base, "projects", "p", SID, "subagents", `agent-${id}.jsonl`), transcript([cwd], { agentId: id }));
    agent("elsewhere", other);
    agent("pruned", join(dir, ".claude", "worktrees", "agent-1"));
    agent("unknown", join(base, "never-seen", "x"));
    // The queue path hands the main session's repo to every transcript.
    meterFileWithSubagents(home, main, "acme/platform");
    const repoOf = (id: string) => usageOf(home).find((u) => u.session_id.endsWith(`agent-${id}`))!.repo;
    assert.equal(repoOf("elsewhere"), "acme/other");
    assert.equal(repoOf("pruned"), "acme/platform");
    assert.equal(repoOf("unknown"), "acme/platform", "with nothing else to go on, the hint stands");
    // A later walk has no hint; what was recorded does not flip.
    for (const f of listTranscripts(join(base, "projects"))) assert.equal(meterFile(home, f, null, true).usage, 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

test("a missing directory is never matched by name or neighbourhood", () => {
  const home = tempHome();
  const base = tempHome();
  try {
    makeRepo(join(base, "platform"), "acme/platform");
    meterFile(home, write(join(base, "projects", "p", `${SID}.jsonl`), transcript([join(base, "platform-old")])), null);
    assert.equal(usageOf(home)[0]!.repo, null);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

test("CLI: a retired inbox item leaves the inbox, verifies green, and resolve says why it is closed", () => {
  const home = tempHome();
  try {
    const raised = run({ repo: "acme/platform", ledgerEvents: [A, B] });
    const gone = run({ repo: "acme/platform", existingExceptions: raised.newExceptions });
    appendEvents(home, "usage", raised.newUsage);
    appendEvents(home, "sessions", raised.newSessions);
    appendEvents(home, "exceptions", [...raised.newExceptions, ...gone.newExceptions]);
    assert.deepEqual(errorsOf(home), []);
    const cli = (...args: string[]) =>
      execFileSync(process.execPath, [join(ROOT, "src", "cli", "main.ts"), ...args], { encoding: "utf8", env: { ...process.env, WAYBILL_HOME: home }, stdio: ["ignore", "pipe", "pipe"] });
    assert.deepEqual((JSON.parse(cli("query", "inbox")) as { data: unknown[] }).data, []);
    assert.throws(() => cli("resolve", "--ambiguity", raised.newExceptions[0]!.id, "--account", "story:PLAT-1"), /retired/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
