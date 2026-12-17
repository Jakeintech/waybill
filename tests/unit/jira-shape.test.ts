// The Jira payload guard. The ledger is append-only, so a fetch tool whose
// output shape changed must stop the sync, not import items titled by their
// own key with no status, and not read as "nothing to sync".
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { jiraAdapter } from "../../src/adapters/jira.ts";
import { defaultContext } from "../../src/adapters/contract.ts";
import { tempHome } from "../helpers/fixtures.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const ctx = defaultContext({ projectKeys: ["PLAT"] });
const issue = (fields: Record<string, unknown>) => ({
  key: "PLAT-1",
  fields: { summary: "Retry", status: { name: "Done", statusCategory: { key: "done" } }, ...fields },
});

test("jira adapter: an unrecognized envelope is an error, an empty result is not", () => {
  for (const raw of [{ data: { issues: [] } }, { issues: { nodes: [] } }, { content: [{ type: "text", text: "…" }] }, "text", null]) {
    assert.throws(() => jiraAdapter.normalizeItems(raw, ctx), /jira payload/i, JSON.stringify(raw));
  }
  assert.deepEqual(jiraAdapter.normalizeItems({ issues: [] }, ctx), []);
  assert.deepEqual(jiraAdapter.normalizeItems([], ctx), []);
});

test("jira adapter: a flattened issue (no fields object) is an error naming the issue", () => {
  assert.throws(() => jiraAdapter.normalizeItems([{ key: "PLAT-9", summary: "Retry" }], ctx), /PLAT-9.*fields/);
});

test("jira adapter: custom fields nested under fields.customFields are read like top-level ones", () => {
  const custom = { customfield_10016: 5, customfield_10020: [{ name: "Sprint 9" }], customfield_10014: "PLAT-100" };
  const [nested] = jiraAdapter.normalizeItems({ issues: [issue({ customFields: custom })] }, ctx);
  const [flat] = jiraAdapter.normalizeItems({ issues: [issue(custom)] }, ctx);
  assert.deepEqual(nested, flat);
  assert.equal(nested!.points, 5);
  assert.equal(nested!.sprint, "Sprint 9");
});

test("CLI: sync-plan exits non-zero and prints no plan on an unrecognized Jira payload", () => {
  const home = tempHome();
  try {
    const items = join(home, "items.json");
    writeFileSync(items, JSON.stringify({ content: [] }));
    let status = 0;
    let stdout = "";
    let stderr = "";
    try {
      stdout = execFileSync(process.execPath, [join(ROOT, "src", "cli", "main.ts"), "sync-plan", "--tracker", "jira", "--items", items], {
        encoding: "utf8",
        env: { ...process.env, WAYBILL_HOME: home },
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      const e = err as { status: number; stdout: string; stderr: string };
      ({ status, stdout, stderr } = e);
    }
    assert.notEqual(status, 0);
    assert.equal(stdout, "");
    assert.match(stderr, /jira payload/i);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("bundled MCP servers: Atlassian v2 only, and nothing that needs a credential to load", () => {
  const { mcpServers } = JSON.parse(readFileSync(join(ROOT, ".mcp.json"), "utf8")) as {
    mcpServers: Record<string, { url: string; headers?: unknown }>;
  };
  assert.deepEqual(Object.keys(mcpServers), ["atlassian"]);
  assert.equal(mcpServers["atlassian"]!.url, "https://mcp.atlassian.com/v2/mcp");
  assert.equal(mcpServers["atlassian"]!.headers, undefined);
});
