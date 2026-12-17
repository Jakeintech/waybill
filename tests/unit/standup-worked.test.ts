// Standup on a ledger whose work carries no tracker keys: the digest must
// still say what was worked on, from recorded facts (the repo of each turn,
// the user's own commits), never from an attribution guess.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { commitsInWindow, type WindowCommit } from "../../src/gitlocal/window-commits.ts";
import { COMMIT_LOG_MAX, localDayWindow, resolveStandupWindow, standupData } from "../../src/projections/standup.ts";
import { redact } from "../../src/report/redaction.ts";
import { defaultConfig } from "../../src/core/config.ts";
import { appendEvents } from "../../src/core/streams.ts";
import { makeSessionReceipt, makeUsage, tempHome } from "../helpers/fixtures.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DAY = { from: "2026-08-20T00:00:00Z", to: "2026-08-20T23:59:59.999Z" };
const ROOT_ID = "11111111-1111-4111-8111-111111111111";
const tok = (input: number) => ({ input, output: 0, cache_read: 0, cache_creation: 0 });

const commit = (o: Partial<WindowCommit>): WindowCommit => ({
  repo: "acme/platform",
  sha: "a".repeat(40),
  subject: "Add retry backoff",
  ts: "2026-08-20T15:00:00.000Z",
  ...o,
});

test("standupData: fully unattributed work is reported by repo and conserves the window's tokens", () => {
  const usage = [
    makeUsage({ ts: "2026-08-20T10:00:00Z", turnIndex: 1, session_id: ROOT_ID, account: "unattributed", resolver: "none", repo: "acme/platform", tokens: tok(100) }),
    makeUsage({ ts: "2026-08-20T11:00:00Z", turnIndex: 2, session_id: ROOT_ID, account: "unattributed", resolver: "none", repo: "acme/site", tokens: tok(700) }),
    makeUsage({ ts: "2026-08-20T12:00:00Z", turnIndex: 3, session_id: ROOT_ID, account: "unattributed", resolver: "none", repo: null, tokens: tok(5) }),
  ];
  const d = standupData([], usage, [], [], defaultConfig(), DAY);
  assert.deepEqual(d.progressed, []);
  assert.deepEqual(
    d.worked.map((w) => [w.repo, w.tokens, w.turns, w.sessions]),
    [["acme/site", 700, 1, 1], ["acme/platform", 100, 1, 1], [null, 5, 1, 1]],
  );
  assert.equal(d.worked.reduce((n, w) => n + w.tokens, 0), d.tokens.total);
  assert.deepEqual(d.session_summary.repos, ["acme/platform", "acme/site"]);
});

test("standupData: a subagent with no repo of its own is booked to its root session's repo", () => {
  const usage = [
    makeUsage({ ts: "2026-08-20T10:00:00Z", turnIndex: 1, session_id: ROOT_ID, account: "unattributed", resolver: "none", repo: "acme/platform", tokens: tok(10) }),
    makeUsage({ ts: "2026-08-20T10:05:00Z", turnIndex: 0, session_id: `${ROOT_ID}:agent-a1`, account: "unattributed", resolver: "none", repo: null, tokens: tok(90) }),
  ];
  const root = makeSessionReceipt([usage[0]!], { session_id: ROOT_ID, repo: "acme/platform", first_ts: "2026-08-20T10:00:00Z", last_ts: "2026-08-20T10:06:00Z" });
  const d = standupData([], usage, [root], [], defaultConfig(), DAY);
  // One prompt from the user: the agent's transcript is not a second turn.
  assert.deepEqual(d.worked.map((w) => [w.repo, w.tokens, w.turns, w.sessions]), [["acme/platform", 100, 1, 1]]);
});

test("standupData: turns count the window, not the whole multi-day session", () => {
  const usage = [1, 2, 3, 4, 5].map((i) =>
    makeUsage({ ts: i <= 3 ? "2026-08-19T10:00:00Z" : "2026-08-20T10:00:00Z", turnIndex: i, session_id: ROOT_ID, tokens: tok(10) }),
  );
  const receipt = makeSessionReceipt(usage, { session_id: ROOT_ID, first_ts: "2026-08-19T10:00:00Z", last_ts: "2026-08-20T10:00:00Z", turns: 5 });
  const d = standupData([], usage, [receipt], [], defaultConfig(), DAY);
  assert.equal(d.session_summary.turns, 2);
});

test("standupData: commits join their repo, and a repo with commits but no metered spend still shows", () => {
  const usage = [
    makeUsage({ ts: "2026-08-20T10:00:00Z", turnIndex: 1, account: "unattributed", resolver: "none", repo: "acme/platform", tokens: tok(100) }),
  ];
  const commits = [commit({}), commit({ repo: "acme/docs", sha: "b".repeat(40), subject: "Fix typo" })];
  const d = standupData([], usage, [], [], defaultConfig(), DAY, null, { commits, dirs_missing: 2 });
  assert.deepEqual(d.worked.map((w) => [w.repo, w.tokens, w.commit_count]), [["acme/platform", 100, 1], ["acme/docs", 0, 1]]);
  assert.equal(d.worked[0]!.commit_log[0]!.subject, "Add retry backoff");
  assert.deepEqual(d.commit_coverage, { read: true, dirs_missing: 2 });

  const without = standupData([], usage, [], [], defaultConfig(), DAY);
  assert.deepEqual(without.commit_coverage, { read: false, dirs_missing: 0 }, "not reading git must not look like zero commits");
});

test("standupData: a long commit list is cut to the latest, and the count stays true", () => {
  const many = Array.from({ length: COMMIT_LOG_MAX + 5 }, (_, i) =>
    commit({ sha: String(i).padStart(40, "0"), subject: `c${i}`, ts: new Date(Date.UTC(2026, 7, 20, 1, i)).toISOString() }),
  );
  const [w] = standupData([], [], [], [], defaultConfig(), DAY, null, { commits: many, dirs_missing: 0 }).worked;
  assert.equal(w!.commit_count, COMMIT_LOG_MAX + 5);
  assert.equal(w!.commit_log.length, COMMIT_LOG_MAX);
  assert.equal(w!.commit_log.at(-1)!.subject, `c${COMMIT_LOG_MAX + 4}`);
});

test("standupData: detached HEAD is not reported as a branch name", () => {
  const usage = [makeUsage({ ts: "2026-08-20T10:00:00Z", turnIndex: 1, tokens: tok(1) })];
  const receipt = makeSessionReceipt(usage, { branches: ["HEAD", "feat/x"], first_ts: "2026-08-20T09:00:00Z", last_ts: "2026-08-20T11:00:00Z" });
  assert.deepEqual(standupData([], usage, [receipt], [], defaultConfig(), DAY).session_summary.branches, ["feat/x"]);
});

test("standup redaction: commit subjects survive internally and never leave externally", () => {
  const usage = [makeUsage({ ts: "2026-08-20T10:00:00Z", turnIndex: 1, repo: "acme/platform", tokens: tok(1) })];
  const d = standupData([], usage, [], [], defaultConfig(), DAY, null, { commits: [commit({})], dirs_missing: 0 });
  assert.ok(JSON.stringify(redact(d, "internal").data).includes("Add retry backoff"));
  const ext = JSON.stringify(redact(d, "external").data);
  assert.ok(!ext.includes("Add retry backoff"));
  assert.ok(!ext.includes("a".repeat(40)));
  assert.ok(!ext.includes("acme/platform"));
  assert.ok(ext.includes('"commit_count":1'));
});

test("resolveStandupWindow: last-workday reaches back over a weekend and ends yesterday", () => {
  const at = (day: number) =>
    resolveStandupWindow({ date: "last-workday", days: null, from: null, to: null }, new Date(2026, 7, day, 9, 0));
  const span = (a: number, b: number) => ({
    from: localDayWindow(new Date(2026, 7, a), 0).from,
    to: localDayWindow(new Date(2026, 7, b), 0).to,
  });
  // August 2026: the 21st is a Friday.
  assert.deepEqual(at(21).window, span(20, 20)); // Fri → Thu
  assert.deepEqual(at(22).window, span(21, 21)); // Sat → Fri
  assert.deepEqual(at(23).window, span(21, 22)); // Sun → Fri–Sat
  assert.deepEqual(at(24).window, span(21, 23)); // Mon → Fri–Sun
  assert.equal(at(24).label, "since last workday");
});

test("resolveStandupWindow: a date-only --from/--to means the same local day as --date", () => {
  const now = new Date(2026, 7, 21, 9, 0);
  const viaDate = resolveStandupWindow({ date: "2026-08-20", days: null, from: null, to: null }, now).window;
  const viaRange = resolveStandupWindow({ date: null, days: null, from: "2026-08-20", to: "2026-08-20" }, now).window;
  assert.deepEqual(viaRange, viaDate);
  assert.throws(() => resolveStandupWindow({ date: null, days: null, from: "2026-02-30", to: null }, now), /calendar date/);
  const full = resolveStandupWindow({ date: null, days: null, from: "2026-08-20T10:00:00Z", to: null }, now).window;
  assert.equal(full.from, "2026-08-20T10:00:00Z");
});

// ── the git reader ───────────────────────────────────────────────────────

function git(dir: string, args: string[], date?: string, email = "me@example.com"): void {
  execFileSync("git", ["-C", dir, "-c", "user.name=T", "-c", `user.email=${email}`, "-c", "commit.gpgsign=false", ...args], {
    stdio: "ignore",
    env: { ...process.env, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) },
  });
}

function makeRepo(base: string): string {
  const dir = join(base, "repo");
  mkdirSync(join(dir, "sub"), { recursive: true });
  git(dir, ["init", "-q", "-b", "main"]);
  git(dir, ["remote", "add", "origin", "https://github.com/acme/platform.git"]);
  const c = (msg: string, date: string, email?: string) => git(dir, ["commit", "-q", "--allow-empty", "-m", msg], date, email);
  c("too early", "2026-08-19T12:00:00Z");
  c("mine on main", "2026-08-20T09:00:00Z");
  c("a colleague's work", "2026-08-20T10:00:00Z", "them@example.com");
  git(dir, ["checkout", "-q", "-b", "feat/x"]);
  c("feature work", "2026-08-20T11:00:00Z");
  git(dir, ["checkout", "-q", "main"]);
  c("feature work (#12)", "2026-08-20T12:00:00Z", "123+octo@users.noreply.github.com");
  return dir;
}

test("commitsInWindow: own commits from every branch, once each, squash merges collapsed, colleagues excluded", () => {
  const base = tempHome();
  try {
    const dir = makeRepo(base);
    const wt = join(base, "wt");
    git(dir, ["worktree", "add", "-q", "--detach", wt, "main"]);
    git(wt, ["commit", "-q", "--allow-empty", "-m", "from a detached worktree"], "2026-08-20T13:00:00Z");
    const clone = join(base, "clone");
    execFileSync("git", ["clone", "-q", dir, clone], { stdio: "ignore" });
    git(clone, ["remote", "set-url", "origin", "git@github.com:acme/platform.git"]);
    const r = commitsInWindow(
      [dir, join(dir, "sub"), wt, clone, join(base, "deleted"), base],
      { emails: ["ME@example.com"], githubLogin: "octo" },
      DAY,
    );
    assert.deepEqual(r.commits.map((c) => c.subject), ["mine on main", "feature work (#12)", "from a detached worktree"]);
    assert.ok(r.commits.every((c) => c.repo === "acme/platform"));
    assert.equal(r.dirs_missing, 1);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("commitsInWindow: without an identity nothing is claimed", () => {
  const base = tempHome();
  try {
    const dir = makeRepo(base);
    assert.deepEqual(commitsInWindow([dir], { emails: [], githubLogin: null }, DAY).commits, []);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("CLI: query standup reads commits from the directories the window's sessions ran in", () => {
  const home = tempHome();
  const base = tempHome();
  try {
    const dir = makeRepo(base);
    const usage = [makeUsage({ ts: "2026-08-20T10:00:00Z", turnIndex: 1, account: "unattributed", resolver: "none", repo: "acme/platform", tokens: tok(10) })];
    appendEvents(home, "usage", usage);
    appendEvents(home, "sessions", [
      makeSessionReceipt(usage, { cwd: dir, repo: "acme/platform", first_ts: "2026-08-20T09:00:00Z", last_ts: "2026-08-20T11:00:00Z" }),
    ]);
    writeFileSync(
      join(home, "identity.json"),
      JSON.stringify({ schema_version: 2, git_emails: ["me@example.com"], git_names: [], github_login: null, jira_account_id: null }),
    );
    const out = execFileSync(
      process.execPath,
      [join(ROOT, "src", "cli", "main.ts"), "query", "standup", "--date", "2026-08-20"],
      { encoding: "utf8", env: { ...process.env, WAYBILL_HOME: home, TZ: "UTC" } },
    );
    const d = (JSON.parse(out) as { data: { worked: Array<{ repo: string; commit_count: number }>; commit_coverage: { read: boolean } } }).data;
    assert.deepEqual(d.worked.map((w) => [w.repo, w.commit_count]), [["acme/platform", 2]]);
    assert.equal(d.commit_coverage.read, true);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});
