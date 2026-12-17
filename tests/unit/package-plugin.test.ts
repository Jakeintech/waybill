// The folder submitted to the plugin directory: it must run on its own and
// carry nothing a user does not need.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

import { tempHome } from "../helpers/fixtures.ts";

const ROOT = join(import.meta.dirname, "..", "..");

test("the packaged plugin is complete, self-contained and free of repo tooling", () => {
  const base = tempHome();
  try {
    const out = join(base, "waybill");
    execFileSync("bash", [join(ROOT, "scripts", "package-plugin.sh"), out], { stdio: "ignore" });
    assert.deepEqual(readdirSync(out).sort(), [
      ".claude-plugin", ".mcp.json", "LICENSE", "README.md", "bin", "hooks", "references", "scripts", "skills",
    ]);
    assert.deepEqual(readdirSync(join(out, ".claude-plugin")).sort(), ["icon.png", "plugin.json"]);

    // Every path a hook or skill names through the plugin root is there.
    const files = (readdirSync(out, { recursive: true }) as string[]).filter((f) => statSync(join(out, f)).isFile());
    for (const f of files.filter((p) => /\.(md|json|sh)$/.test(p))) {
      const text = readFileSync(join(out, f), "utf8");
      for (const [, path] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)/g)) {
        assert.ok(existsSync(join(out, path!)), `${f} needs ${path}`);
      }
      if (!f.endsWith(".md")) continue;
      for (const [, link] of text.matchAll(/(?:\]\(|src=")([^)"#\s]+)/g)) {
        if (/^[a-z]+:/.test(link!) || !/[./]/.test(link!)) continue;
        assert.ok(existsSync(join(out, dirname(f), link!)), `${f} links to ${link}`);
      }
    }

    const home = join(base, "home");
    const env = { ...process.env, WAYBILL_HOME: home };
    const run = (...args: string[]): string =>
      execFileSync("bash", [join(out, "bin", "waybill"), ...args], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    run("init", "--projects-dir", join(base, "none"), "--claude-settings", join(base, "none.json"));
    assert.deepEqual(JSON.parse(run("query", "standup")).data.worked, []);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
