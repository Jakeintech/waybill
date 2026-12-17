// The ways a real ledger failed its own verify: two miners holding one lock,
// a forked transcript metered as the session it was forked from, and turns
// left standing after a re-meter stopped producing them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { acquireLock, releaseLock } from "../../src/meter/lock.ts";
import { listTranscripts, meterFile } from "../../src/meter/run.ts";
import type { SessionEvent, UsageEvent } from "../../src/core/events.ts";
import { appendEvents, authoritative, readEvents, shardPath } from "../../src/core/streams.ts";
import { splitFindings, verifyHome } from "../../src/verify/verify.ts";
import { makeSessionReceipt, makeUsage, tempHome } from "../helpers/fixtures.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const ORIG = "77777777-aaaa-4bbb-8ccc-000000000001";
const FORK = "77777777-aaaa-4bbb-8ccc-000000000002";

/** One prompt and one answer of `input` tokens. */
function turn(sid: string, n: number, input: number, agentId?: string): string {
  const base = { isSidechain: false, sessionId: sid, version: "2.1.300", cwd: "/gone", gitBranch: "HEAD", ...(agentId ? { agentId } : {}) };
  return [
    { ...base, type: "user", promptId: `p${n}`, timestamp: `2026-08-07T09:${String(n).padStart(2, "0")}:00Z`, message: { role: "user", content: "go" } },
    { ...base, type: "assistant", timestamp: `2026-08-07T09:${String(n).padStart(2, "0")}:30Z`, message: { id: `m${n}${agentId ?? ""}`, model: "claude-opus-4-6", role: "assistant", usage: { input_tokens: input, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } },
  ].map((l) => JSON.stringify(l) + "\n").join("");
}
function write(path: string, body: string): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
  return path;
}
function tokensBySession(home: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const u of authoritative(readEvents<UsageEvent>(home, "usage"))) {
    if (u.kind === "usage") out[u.session_id] = (out[u.session_id] ?? 0) + u.tokens.input;
  }
  return out;
}
const errorsOf = (home: string) => splitFindings(verifyHome(home)).errors;

test("lock: many processes starting together never hold it at once", async () => {
  const home = tempHome();
  try {
    const worker = write(
      join(home, "worker.mts"),
      `import { acquireLock, releaseLock } from ${JSON.stringify(join(ROOT, "src", "meter", "lock.ts"))};
       import { appendFileSync } from "node:fs";
       const log = process.argv[3];
       while (Date.now() < Number(process.argv[4])) {}
       for (let i = 0; i < 400; i++) {
         if (!acquireLock(process.argv[2])) continue;
         appendFileSync(log, "+");
         appendFileSync(log, "-");
         releaseLock(process.argv[2]);
       }`,
    );
    const log = write(join(home, "log"), "");
    const start = String(Date.now() + 700);
    await Promise.all(
      Array.from({ length: 8 }, () =>
        new Promise<void>((done, fail) => {
          spawn(process.execPath, [worker, home, log, start], { stdio: "ignore" }).on("exit", (c) => (c === 0 ? done() : fail(new Error(`exit ${c}`))));
        }),
      ),
    );
    const trace = readFileSync(log, "utf8");
    assert.ok(trace.length > 0);
    assert.doesNotMatch(trace, /\+\+|--/, "two holders overlapped");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("lock: releasing never removes a lock another process holds", () => {
  const home = tempHome();
  try {
    assert.equal(acquireLock(home), true);
    const lock = join(home, "pending-sessions", ".miner.lock");
    writeFileSync(lock, "1"); // pid 1 is always alive
    releaseLock(home);
    assert.equal(readFileSync(lock, "utf8"), "1");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a forked transcript is its own session, and its copied history stays with the original", () => {
  for (const order of [[ORIG, FORK], [FORK, ORIG]]) {
    const home = tempHome();
    const base = tempHome();
    try {
      const dir = join(base, "projects", "p");
      write(join(dir, `${ORIG}.jsonl`), turn(ORIG, 1, 10) + turn(ORIG, 2, 20));
      // Opens with the original's lines under the original's id, then goes on.
      write(join(dir, `${FORK}.jsonl`), turn(ORIG, 1, 10) + turn(FORK, 3, 300) + turn(FORK, 4, 400));
      for (const sid of order) meterFile(home, join(dir, `${sid}.jsonl`), null);
      assert.deepEqual(tokensBySession(home), { [ORIG]: 30, [FORK]: 700 });
      assert.deepEqual(errorsOf(home), []);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(base, { recursive: true, force: true });
    }
  }
});

test("a subagent file copied whole into a fork is counted once", () => {
  const home = tempHome();
  const base = tempHome();
  try {
    const dir = join(base, "projects", "p");
    write(join(dir, `${ORIG}.jsonl`), turn(ORIG, 1, 10));
    write(join(dir, `${FORK}.jsonl`), turn(ORIG, 1, 10) + turn(FORK, 2, 20));
    for (const sid of [ORIG, FORK]) write(join(dir, sid, "subagents", "agent-a1.jsonl"), turn(ORIG, 1, 5, "a1"));
    for (let pass = 0; pass < 2; pass++) {
      for (const f of listTranscripts(join(base, "projects"))) meterFile(home, f, null);
      assert.deepEqual(tokensBySession(home), { [ORIG]: 10, [FORK]: 20, [`${ORIG}:agent-a1`]: 5 });
    }
    assert.deepEqual(errorsOf(home), []);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

test("a transcript whose name is not its session id still meters by the id inside", () => {
  const home = tempHome();
  const base = tempHome();
  try {
    meterFile(home, write(join(base, `${FORK}.jsonl`), turn(ORIG, 1, 10)), null);
    assert.deepEqual(tokensBySession(home), { [ORIG]: 10 });
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

test("turns a re-meter no longer produces are retired, and count again if they return", () => {
  const home = tempHome();
  const base = tempHome();
  try {
    const long = turn(ORIG, 1, 10) + turn(ORIG, 2, 20) + turn(ORIG, 3, 30);
    const path = write(join(base, `${ORIG}.jsonl`), long);
    meterFile(home, path, null);
    for (const [body, total] of [[turn(ORIG, 1, 10), 10], [long, 60], [turn(ORIG, 1, 10), 10], [long, 60]] as const) {
      writeFileSync(path, body);
      meterFile(home, path, null, true);
      assert.deepEqual(tokensBySession(home), { [ORIG]: total });
      assert.deepEqual(errorsOf(home), []);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

test("a byte-identical repeated line counts once and is disclosed; a changed one is an error", () => {
  const home = tempHome();
  try {
    const u = makeUsage({ ts: "2026-08-17T10:00:00Z" });
    appendEvents(home, "usage", [u]);
    appendEvents(home, "sessions", [makeSessionReceipt([u])]);
    const shard = shardPath(home, "usage", "2026-08");
    appendFileSync(shard, readFileSync(shard, "utf8"));
    assert.equal(readEvents<UsageEvent>(home, "usage").length, 1);
    const { errors, warnings } = splitFindings(verifyHome(home));
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings.map((w) => w.check), ["id_unique"]);

    appendFileSync(shard, JSON.stringify({ ...u, model: "tampered" }) + "\n");
    assert.ok(errorsOf(home).some((e) => e.check === "id_unique"));
    assert.equal(authoritative(readEvents<SessionEvent>(home, "sessions")).length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
