// Forks copy history and restamp it with their own session id. A response is
// one API call, so its tokens count once, for the session that made it,
// whatever order the transcripts are metered in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { loadMeterContext, listTranscripts, meterAllQuiet, meterFile } from "../../src/meter/run.ts";
import { messageIndexPath } from "../../src/meter/message-index.ts";
import type { SessionEvent, UsageEvent } from "../../src/core/events.ts";
import { appendEvents, authoritative, readEvents } from "../../src/core/streams.ts";
import { splitFindings, verifyHome } from "../../src/verify/verify.ts";
import { makeSessionReceipt, makeUsage, tempHome } from "../helpers/fixtures.ts";

const sid = (n: number): string => `88888888-aaaa-4bbb-8ccc-00000000000${n}`;
const [A, B, C] = [sid(1), sid(2), sid(3)];
const at = (min: number, sec = 0): string => `2026-08-07T09:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}Z`;

interface Msg { id: string; min: number; input: number; prompt?: boolean; command?: string }
/** A transcript: `opens` is the minute its first line is stamped with. */
function lines(session: string, opens: number, msgs: Msg[], agentId?: string): string {
  const base = { sessionId: session, version: "2.1.300", cwd: "/gone", gitBranch: "HEAD", ...(agentId ? { agentId, isSidechain: true } : {}) };
  const out: object[] = [{ ...base, type: "system", timestamp: at(opens) }];
  for (const m of msgs) {
    if (m.prompt !== false && !agentId) out.push({ ...base, type: "user", promptId: `p${m.id}`, timestamp: at(m.min), message: { role: "user", content: "go" } });
    out.push({
      ...base, type: "assistant", timestamp: at(m.min, 30),
      message: {
        id: m.id, model: "claude-opus-4-6", role: "assistant",
        ...(m.command ? { content: [{ type: "tool_use", id: `t${m.id}`, name: "Bash", input: { command: m.command } }] } : {}),
        usage: { input_tokens: m.input, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      },
    });
  }
  return out.map((l) => JSON.stringify(l) + "\n").join("");
}
const m = (n: number, extra: Partial<Msg> = {}): Msg => ({ id: `m${n}`, min: n, input: n * 10, ...extra });

function write(path: string, body: string): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
  return path;
}
function counted(home: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const u of authoritative(readEvents<UsageEvent>(home, "usage"))) {
    if (u.kind === "usage") out[u.session_id] = (out[u.session_id] ?? 0) + u.tokens.input;
  }
  return out;
}
const eventCount = (home: string): number =>
  (["usage", "sessions", "exceptions"] as const).reduce((n, s) => n + readEvents(home, s).length, 0);
function sandbox(run: (home: string, dir: string) => void): void {
  const home = tempHome();
  const base = tempHome();
  try {
    run(home, join(base, "projects", "p"));
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
}
function permutations<T>(xs: T[]): T[][] {
  return xs.length < 2 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

test("copied history counts once, for the original, in every metering order", () => {
  for (const order of permutations([A, B, C])) {
    sandbox((home, dir) => {
      write(join(dir, `${A}.jsonl`), lines(A, 0, [m(1), m(2), m(3)]));
      write(join(dir, `${B}.jsonl`), lines(B, 10, [m(1), m(2), m(11)])); // forked from A
      write(join(dir, `${C}.jsonl`), lines(C, 20, [m(1), m(2), m(11), m(21)])); // forked from B
      for (const s of order) meterFile(home, join(dir, `${s}.jsonl`), null);
      assert.deepEqual(counted(home), { [A]: 60, [B]: 110, [C]: 210 }, order.join());
      assert.deepEqual(verifyHome(home), []);
      // Settled: a second walk has nothing to say.
      const before = eventCount(home);
      for (const s of order) assert.equal(meterFile(home, join(dir, `${s}.jsonl`), null).skipped, true);
      assert.equal(eventCount(home), before);
    });
  }
});

test("a walk sharing one context agrees with separate runs", () => {
  sandbox((home, dir) => {
    write(join(dir, `${A}.jsonl`), lines(A, 10, [m(1), m(11)])); // the fork, walked first
    write(join(dir, `${B}.jsonl`), lines(B, 0, [m(1), m(2)]));
    meterAllQuiet(home, dirname(dir));
    assert.deepEqual(counted(home), { [A]: 110, [B]: 30 });
    assert.deepEqual(verifyHome(home), []);
  });
});

test("forked subagents that copy their parent's first line still yield to it", () => {
  const ids = ["a1", "a2", "a3"];
  for (const order of permutations(ids)) {
    sandbox((home, dir) => {
      const sub = (a: string): string => join(dir, A, "subagents", `agent-${a}.jsonl`);
      // a3 is the parent: last by name, so only the fork marker can say so.
      write(sub("a3"), lines(A, 0, [m(1), m(2), m(3)], "a3"));
      for (const f of ["a1", "a2"]) {
        write(sub(f), lines(A, 0, [m(1), m(2), m(f === "a1" ? 7 : 8)], f));
        write(sub(f).replace(/\.jsonl$/, ".meta.json"), JSON.stringify({ agentType: "fork", isFork: true, spawnDepth: 2 }));
      }
      for (const a of order) meterFile(home, sub(a), null);
      assert.deepEqual(counted(home), { [`${A}:agent-a3`]: 60, [`${A}:agent-a1`]: 70, [`${A}:agent-a2`]: 80 });
      assert.deepEqual(verifyHome(home), []);
    });
  }
});

test("a turn forked half way splits between the two sessions", () => {
  sandbox((home, dir) => {
    write(join(dir, `${A}.jsonl`), lines(A, 0, [m(1), m(2, { prompt: false, command: "ls" }), m(3, { prompt: false, command: "ls" })]));
    write(join(dir, `${B}.jsonl`), lines(B, 10, [m(1), m(2, { prompt: false, command: "ls" }), m(3, { prompt: false, command: "ls" }), m(12, { prompt: false })]));
    for (const s of [B, A]) meterFile(home, join(dir, `${s}.jsonl`), null);
    assert.deepEqual(counted(home), { [A]: 60, [B]: 120 });
    const usage = authoritative(readEvents<UsageEvent>(home, "usage"));
    const fork = usage.find((u) => u.session_id === B)!;
    assert.equal(fork.turn.first_message_id, "m12", "the turn starts at the fork's own first response");
    assert.equal(fork.waste, null, "copied commands are the original's waste");
    assert.equal(usage.find((u) => u.session_id === A)!.waste?.retried_commands, 1);
  });
});

test("history already counted for a deleted transcript stays with it", () => {
  for (const [gone, left, want] of [
    [A, B, { [A]: 30, [B]: 110 }], // the original is gone
    [B, A, { [A]: 0, [B]: 140 }], // the fork is gone, and had counted the copy
  ] as const) {
    sandbox((home, dir) => {
      const body = { [A]: lines(A, 0, [m(1), m(2)]), [B]: lines(B, 10, [m(1), m(2), m(11)]) };
      const path = write(join(dir, `${gone}.jsonl`), body[gone]!);
      meterFile(home, path, null);
      rmSync(path);
      meterFile(home, write(join(dir, `${left}.jsonl`), body[left]!), null);
      const got = counted(home);
      assert.deepEqual({ [A]: got[A] ?? 0, [B]: got[B] ?? 0 }, want);
      assert.deepEqual(verifyHome(home), []);
    });
  }
});

test("a fork whose copy was never counted does not claim it once deleted", () => {
  sandbox((home, dir) => {
    const a = write(join(dir, `${A}.jsonl`), lines(A, 0, [m(1), m(2)]));
    const b = write(join(dir, `${B}.jsonl`), lines(B, 10, [m(1), m(11)]));
    for (const p of [a, b]) meterFile(home, p, null);
    rmSync(b);
    meterFile(home, a, null, true);
    assert.deepEqual(counted(home), { [A]: 30, [B]: 110 });
  });
});

test("an original that drops a message hands it back to the fork", () => {
  sandbox((home, dir) => {
    const a = write(join(dir, `${A}.jsonl`), lines(A, 0, [m(1), m(2)]));
    const b = write(join(dir, `${B}.jsonl`), lines(B, 10, [m(1), m(2), m(11)]));
    for (const p of [a, b]) meterFile(home, p, null);
    writeFileSync(a, lines(A, 0, [m(1)]));
    meterFile(home, a, null);
    assert.deepEqual(counted(home), { [A]: 10, [B]: 130 });
    assert.deepEqual(splitFindings(verifyHome(home)).errors, []);
  });
});

test("the index is a cache: lost or torn, the next walk rebuilds it", () => {
  for (const damage of [(p: string) => rmSync(p), (p: string) => writeFileSync(p, '{"s":"x","ids":["m1"')]) {
    sandbox((home, dir) => {
      write(join(dir, `${A}.jsonl`), lines(A, 0, [m(1), m(2)]));
      write(join(dir, `${B}.jsonl`), lines(B, 10, [m(1), m(11)]));
      meterAllQuiet(home, dirname(dir));
      const before = eventCount(home);
      damage(messageIndexPath(home));
      meterAllQuiet(home, dirname(dir));
      assert.deepEqual(counted(home), { [A]: 30, [B]: 110 });
      assert.deepEqual(verifyHome(home), []);
      const ctx = loadMeterContext(home);
      for (const p of listTranscripts(dirname(dir))) assert.equal(meterFile(home, p, null, false, ctx).skipped, true);
      assert.ok(eventCount(home) >= before);
    });
  }
});

test("verify discloses a response two sessions both count", () => {
  const home = tempHome();
  try {
    // The fixture names a turn's first response by turn index alone.
    const [x, y] = [A, B].map((session_id) => makeUsage({ ts: "2026-08-17T10:00:00Z", session_id }));
    appendEvents(home, "usage", [x!, y!]);
    appendEvents(home, "sessions", [makeSessionReceipt([x!]), makeSessionReceipt([y!])] as SessionEvent[]);
    const { errors, warnings } = splitFindings(verifyHome(home));
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings.map((w) => w.check), ["shared_history"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
