// Regression tests for bundled Anthropic pricing (D6 reversed) and the
// enhanced `waybill init` that auto-imports it on a fresh install.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadPricingBundle, resolveBundledModel } from "../../src/core/pricing-bundle.ts";
import { applyBundledPricing } from "../../src/cli/cmd-pricing.ts";
import { defaultConfig } from "../../src/core/config.ts";

const ROOT = join(import.meta.dirname, "..", "..");

function cli(
  home: string,
  args: string[],
  env: Record<string, string | undefined> = {},
): { stdout: string; code: number } {
  try {
    const stdout = execFileSync(process.execPath, [join(ROOT, "src", "cli", "main.ts"), ...args], {
      encoding: "utf8",
      env: { ...process.env, WAYBILL_HOME: home, ...env },
    });
    return { stdout, code: 0 };
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string };
    return { stdout: (e.stdout ?? "") + (e.stderr ?? ""), code: e.status ?? 1 };
  }
}

test("pricing bundle: exact ids and family aliases resolve; unknowns don't", () => {
  const bundle = loadPricingBundle();
  assert.ok(Object.keys(bundle.models).length >= 10);
  assert.equal(resolveBundledModel(bundle, "claude-sonnet-5"), "claude-sonnet-5");
  assert.equal(resolveBundledModel(bundle, "claude-sonnet-4"), "claude-sonnet-4-6");
  assert.equal(resolveBundledModel(bundle, "claude-opus-4"), "claude-opus-4-8");
  assert.equal(resolveBundledModel(bundle, "claude-haiku-4-5"), "claude-haiku-4-5-20251001");
  assert.equal(resolveBundledModel(bundle, "nonexistent-model"), null);
});

test("applyBundledPricing: merges rates, sets version, idempotent, preserves unrelated custom models", () => {
  const config = defaultConfig();
  config.pricing.models["my-custom-model"] = {
    input_per_mtok: 1,
    output_per_mtok: 2,
    cache_read_per_mtok: 0.1,
    cache_write_5m_per_mtok: 0.2,
    cache_write_1h_per_mtok: 0.3,
  };
  const result = applyBundledPricing(config);
  assert.ok(result.imported.includes("claude-sonnet-5"));
  assert.equal(result.unknown.length, 0);
  assert.equal(config.pricing.version, result.version);
  assert.ok(config.pricing.models["my-custom-model"], "unrelated custom model must survive");

  const before = JSON.stringify(config.pricing);
  applyBundledPricing(config); // re-running with the same bundle is a no-op
  assert.equal(JSON.stringify(config.pricing), before);
});

test("applyBundledPricing: --model resolves aliases; unknown requests are reported, not fatal", () => {
  const config = defaultConfig();
  const result = applyBundledPricing(config, ["claude-sonnet-4", "totally-bogus"]);
  assert.deepEqual(result.imported, ["claude-sonnet-4-6"]);
  assert.deepEqual(result.unknown, ["totally-bogus"]);
});

test("waybill pricing import: CLI end-to-end, model filter with alias, unknown model fails", () => {
  const home = mkdtempSync(join(tmpdir(), "wb-pimport-"));
  try {
    const r1 = cli(home, ["pricing", "import"]);
    assert.equal(r1.code, 0, r1.stdout);
    assert.match(r1.stdout, /imported \d+ bundled model\(s\)/);
    assert.match(cli(home, ["pricing", "show"]).stdout, /claude-sonnet-5:/);

    const r2 = cli(home, ["pricing", "import", "--model", "claude-sonnet-4"]);
    assert.equal(r2.code, 0, r2.stdout);
    assert.match(r2.stdout, /claude-sonnet-4-6/);

    const bad = cli(home, ["pricing", "import", "--model", "not-a-model"]);
    assert.equal(bad.code, 2, bad.stdout);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("waybill init: fresh install auto-imports bundled pricing; refresh never overwrites a manual override", () => {
  const home = mkdtempSync(join(tmpdir(), "wb-init-pricing-"));
  const settingsDir = mkdtempSync(join(tmpdir(), "wb-init-settings-"));
  try {
    const init1 = cli(home, ["init", "--projects-dir", "/nonexistent-projects", "--claude-settings", join(settingsDir, "missing.json")]);
    assert.equal(init1.code, 0, init1.stdout);
    assert.match(init1.stdout, /Pricing: imported \d+ bundled Anthropic model/);
    let config = JSON.parse(readFileSync(join(home, "config.json"), "utf8")) as {
      pricing: { version: string; models: Record<string, { input_per_mtok: number }> };
    };
    assert.ok(config.pricing.models["claude-sonnet-5"]);
    assert.ok(config.pricing.version);

    cli(home, [
      "pricing", "set", "claude-sonnet-5", "--version", "2099-01-01",
      "--input", "999", "--output", "999", "--cache-read", "999",
      "--cache-5m", "999", "--cache-1h", "999",
    ]);

    // Re-init (a refresh, not a fresh install) must never touch pricing.
    const init2 = cli(home, ["init", "--projects-dir", "/nonexistent-projects", "--claude-settings", join(settingsDir, "missing.json")]);
    assert.equal(init2.code, 0, init2.stdout);
    assert.doesNotMatch(init2.stdout, /Pricing: imported/);
    config = JSON.parse(readFileSync(join(home, "config.json"), "utf8")) as {
      pricing: { version: string; models: Record<string, { input_per_mtok: number }> };
    };
    assert.equal(
      config.pricing.models["claude-sonnet-5"]!.input_per_mtok,
      999,
      "refresh must not clobber a manual override",
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(settingsDir, { recursive: true, force: true });
  }
});

test("waybill init: a signed-in gh CLI is configured; its absence is an optional line, never a credential demand", () => {
  const home1 = mkdtempSync(join(tmpdir(), "wb-init-gh-out-"));
  const home2 = mkdtempSync(join(tmpdir(), "wb-init-gh-in-"));
  const fakeBin = mkdtempSync(join(tmpdir(), "wb-fake-gh-"));
  const withGh = (exit: number) => {
    writeFileSync(join(fakeBin, "gh"), `#!/bin/sh\nexit ${exit}\n`, { mode: 0o755 });
    return { PATH: `${fakeBin}:${process.env["PATH"] ?? ""}` };
  };
  try {
    const out = cli(home1, ["init", "--projects-dir", "/nonexistent-projects"], withGh(1));
    assert.match(out.stdout, /optional: sign in to the GitHub CLI/);
    assert.doesNotMatch(out.stdout, /PAT/);

    const signedIn = cli(home2, ["init", "--projects-dir", "/nonexistent-projects"], withGh(0));
    assert.match(signedIn.stdout, /GitHub sync \(gh CLI signed in\)/);
    assert.doesNotMatch(signedIn.stdout, /optional: sign in/);

    const json = JSON.parse(cli(home2, ["init", "--projects-dir", "/nonexistent-projects", "--json"], withGh(0)).stdout) as {
      gh_cli_authenticated: boolean;
      configured: string[];
    };
    assert.equal(json.gh_cli_authenticated, true);
    assert.ok(json.configured.length > 0);
  } finally {
    for (const d of [home1, home2, fakeBin]) rmSync(d, { recursive: true, force: true });
  }
});

test("pricing bundle: Claude 5.5 family and Fable 5.1/5.2 carry the published rates", () => {
  const bundle = loadPricingBundle();
  const rate = (id: string) => bundle.models[id];
  // https://platform.claude.com/docs/en/about-claude/pricing, read 2026-12-10.
  assert.deepEqual(rate("claude-fable-5-2"), {
    input_per_mtok: 8, output_per_mtok: 40, cache_read_per_mtok: 0.2,
    cache_write_5m_per_mtok: 10, cache_write_1h_per_mtok: 16,
  });
  assert.deepEqual(rate("claude-fable-5-1"), {
    input_per_mtok: 10, output_per_mtok: 50, cache_read_per_mtok: 0.25,
    cache_write_5m_per_mtok: 12.5, cache_write_1h_per_mtok: 20,
  });
  assert.deepEqual(rate("claude-opus-5-5"), {
    input_per_mtok: 4, output_per_mtok: 20, cache_read_per_mtok: 0.2,
    cache_write_5m_per_mtok: 5, cache_write_1h_per_mtok: 8,
  });
  assert.deepEqual(rate("claude-sonnet-5-5"), {
    input_per_mtok: 2, output_per_mtok: 10, cache_read_per_mtok: 0.1,
    cache_write_5m_per_mtok: 2.5, cache_write_1h_per_mtok: 4,
  });
  // Family aliases follow the newest member.
  assert.equal(resolveBundledModel(bundle, "claude-fable"), "claude-fable-5-2");
  assert.equal(resolveBundledModel(bundle, "claude-opus"), "claude-opus-5-5");
  assert.equal(resolveBundledModel(bundle, "claude-sonnet"), "claude-sonnet-5-5");
});

test("pricing bundle: Haiku 5.5 is deliberately not bundled (priced by prompt length)", () => {
  // One flat rate per model cannot represent its over-100k-token tier.
  // Bundling the lower tier would understate cost without saying so, so it
  // stays tokens-only until tiered rates are modelled.
  const bundle = loadPricingBundle();
  assert.equal(resolveBundledModel(bundle, "claude-haiku-5-5"), null);
  assert.equal(resolveBundledModel(bundle, "claude-haiku"), "claude-haiku-4-5-20251001");
});
