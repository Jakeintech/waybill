// The forward half of a standup: what started since the window, what is
// open, and headings in the user's own calendar.
import { test } from "node:test";
import assert from "node:assert/strict";

import { resolveStandupWindow, standupData, standupNext, windowAfter } from "../../src/projections/standup.ts";
import { redact } from "../../src/report/redaction.ts";
import type { LedgerEntry } from "../../src/core/events.ts";
import { defaultConfig } from "../../src/core/config.ts";
import { makeOpened, makeUsage } from "../helpers/fixtures.ts";

const NOW = new Date(2026, 7, 20, 9, 30); // Thursday, local
const resolve = (o: object, now = NOW) => resolveStandupWindow({ date: null, days: null, from: null, to: null, ...o }, now);
const next = (o: object, now = NOW, ledger = [] as never[], usage = [] as never[]) => {
  const { window, label } = resolve(o, now);
  return standupNext(ledger, usage, [], defaultConfig(), window, label, now);
};

test("headings name the window the way a person would", () => {
  const monday = new Date(2026, 7, 24, 9, 30);
  assert.deepEqual(next({ date: "last-workday" }).headings, { date: "Thu Aug 20", window: "Yesterday" });
  assert.deepEqual(next({ date: "last-workday" }, monday).headings, { date: "Mon Aug 24", window: "Since Friday" });
  for (const [args, want] of [
    [{}, "Yesterday"],
    [{ date: "today" }, "Today"],
    [{ days: 7 }, "Last 7 days"],
    [{ days: 1 }, "Today"],
    [{ date: "2026-08-12" }, "Wed Aug 12"],
    [{ from: "2026-08-10", to: "2026-08-12" }, "Mon Aug 10 to Wed Aug 12"],
    [{ from: "2026-08-10" }, "Since Mon Aug 10"],
  ] as const) assert.equal(next(args).headings.window, want);
});

test("started holds only what came after the window, and nothing when it runs to now", () => {
  const iso = (d: number, h: number): string => new Date(2026, 7, d, h).toISOString();
  const usage = [
    makeUsage({ ts: iso(19, 12), turnIndex: 1, repo: "acme/api" }),
    makeUsage({ ts: iso(20, 8), turnIndex: 2, repo: "acme/site" }),
  ];
  const { window, label } = resolve({});
  const n = standupNext([], usage, [], defaultConfig(), window, label, NOW);
  assert.deepEqual(n.started.map((r) => r.repo), ["acme/site"]);
  assert.deepEqual(standupData([], usage, [], [], defaultConfig(), window).worked.map((r) => r.repo), ["acme/api"]);
  assert.equal(windowAfter(resolve({ date: "today" }).window, NOW), null);
  assert.deepEqual(standupNext([], usage, [], defaultConfig(), resolve({ date: "today" }).window, "today", NOW).started, []);
});

test("open lists unshipped entries, latest activity first, and redacts like the rest", () => {
  const ledger = [
    makeOpened({ tracker_key: "PLAT-1", title: "Old one", ts: "2026-08-01T10:00:00Z" }),
    makeOpened({ tracker_key: "PLAT-2", title: "Live one", ts: "2026-08-02T10:00:00Z" }),
    { ...makeOpened({ tracker_key: "PLAT-3", title: "Done", ts: "2026-08-03T10:00:00Z" }), kind: "shipped" as const },
    // A pin and the correction that lifted it: neither is an item.
    { ...makeOpened({ tracker_key: null, title: "pin" }), id: "PIN", kind: "pin" },
    { ...makeOpened({ tracker_key: null, title: "unpin", supersedes: "PIN" }), kind: "correction" },
  ] as LedgerEntry[];
  const usage = [makeUsage({ ts: "2026-08-19T10:00:00Z", account: "story:PLAT-2" })];
  const { window, label } = resolve({});
  const n = standupNext(ledger, usage, [], defaultConfig(), window, label, NOW);
  assert.deepEqual(n.open.map((o) => [o.tracker_key, o.title]), [["PLAT-2", "Live one"], ["PLAT-1", "Old one"]]);
  const out = JSON.stringify(redact({ next: n }, "external").data);
  assert.doesNotMatch(out, /PLAT|Live one/);
});
