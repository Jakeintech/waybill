# Plugin-directory submission — everything pre-filled

Submit at <https://claude.ai/directory/manage>. It needs a paid claude.ai
plan (Pro, Max, Ultra, or a Team/Enterprise Owner) and a connected GitHub
account with push access to this repository. Each version is validated and
security-scanned; some are held for a reviewer, and Anthropic publishes no
review time. Updates are picked up from the tracked branch when
`plugin.json`'s version goes up. (Checked 2026-12-17. The older
`anthropics/claude-plugins-community` repo is deprecated, and
`claude-plugins-official` does not take submissions.)

**Waiting for Verified status.** Requested 2026-12-17 as Happenings LLC with
303happenings.com, whose DNS record is in place (it has to stay there). The
answer appears only under Submissions, Help and appeals.

**Why it needs that (checked in the portal on 2026-12-17).** Validation of `main` gave 5 blocking findings and 25 refusals.
Accounts that are not a Verified organization cannot ship command hooks,
files in `bin/`, scripts, lockfiles, or a `package.json` with `scripts`.
Waybill's meter is a hook and an engine, so this is not something to trim.
`claude plugin validate` reports none of it.

Next steps:

1. Wait for the Verified decision. A person at Anthropic checks that the
   legal name and website match the domain.
2. Submit the `directory` branch, not `main`. Every release publishes the
   shipped plugin there and nothing else (`scripts/package-plugin.sh`). The
   portal scans every file it is pointed at, and the tests, tooling and docs
   on `main` raise most of the refusals.
3. Appeal what is left. On the 2.5.1 package the validator gives 3 blocking
   findings, all "Verified organizations only" (hooks, `bin/`, scripts), and 4
   refusals: the name, the hook script it cannot follow (allowed once
   Verified), and the two below, which are one false match.

### Appeal text

> **Name.** "Waybill" is the freight document this plugin is modeled on, and
> has been its name since the first release. `waybill.ge`
> (sepivip/waybill-claude-plugin) files e-waybills with Georgia's revenue
> service: another product for other users. This repository dates from
> 2026-08-17 and that one from 2026-09-25. Both listings show their publisher. If the
> directory needs a distinct listing name, we will use one.
>
> **Credential findings (`bin/waybill.mjs`, `.claude-plugin/plugin.json`).**
> The engine reads no credential. `${key}` in it is a JavaScript template
> holding a ticket or grouping key, and the `github.com` URL is a regular
> expression that parses issue links. The environment variables it reads are
> `WAYBILL_HOME` and `CLAUDE_PLUGIN_ROOT`. It opens no network connection
> itself. It asks the user's own `gh` and `acli` whether they are signed in,
> and `gh` for the login name; it never asks either for a token. The Atlassian MCP server signs in through Claude Code's own OAuth flow and
> is given nothing by the plugin. The source is in `src/`, and CI rebuilds
> the bundle and compares it byte for byte.

claude.ai and Cowork refuse any plugin with a `bin/` directory, so the listing
would be for Claude Code. That costs nothing: waybill meters local Claude Code
transcripts, which those surfaces don't have.

**The icon is taken from the first submission only.** Check
`.claude-plugin/icon.png` is the one you want before sending.

## Validating before you submit (the two-manifest wrinkle)

`claude plugin validate --strict` validates whichever manifest it finds
first, and this repo carries **two** in `.claude-plugin/` — the
marketplace manifest (`marketplace.json`) and the plugin manifest
(`plugin.json`). Run it twice so both are actually checked:

1. At the repo root: validates the **marketplace** manifest.
2. Against a copy of the tree with `.claude-plugin/marketplace.json`
   removed: validates the **plugin** manifest.

Both must pass (CI's gate runs the suite; the second variant is the one
a submission reviewer effectively sees).

## Form answers

| Field | Value |
|---|---|
| Plugin name (immutable slug) | `waybill` |
| Display name | Waybill |
| One-line description | See where your Claude Code tokens went, and get a standup you can paste. Waybill counts tokens from the session transcripts on your machine, by repo, model and story, and writes reports whose numbers anyone can re-check offline. No account needed. Jira and GitHub are optional. |
| Category | `productivity` |
| Source repository | <https://github.com/Jakeintech/waybill> |
| Homepage / docs | <https://github.com/Jakeintech/waybill> (README + full product spec in `docs/`) |
| Author | Jakeintech (<https://github.com/Jakeintech>) |
| License | MIT |
| Current version | `plugin.json` is authoritative (see [Releases](https://github.com/Jakeintech/waybill/releases)) |
| MCP servers bundled | Atlassian (`mcp.atlassian.com/v2/mcp`, OAuth), optional: a Jira sync upgrade. The plugin is fully functional with zero auth |
| Privacy policy | <https://github.com/Jakeintech/waybill/blob/main/docs/privacy.md> |
| Support | <https://github.com/Jakeintech/waybill/issues> |
| Install (today) | `claude plugin marketplace add Jakeintech/waybill` then `claude plugin install waybill@waybill` |

## The paragraph version (if the form has a free-text pitch)

> Waybill is token accounting for AI-assisted work. A SessionEnd hook
> queues each session and a detached, dependency-free engine meters the
> transcript — no model calls, no network, all data local in
> `~/.waybill/`. Every token is attributed to the Jira/GitHub/Linear/
> GitLab/Azure DevOps story it served, with a per-event resolver name
> and confidence, a conservation check (Σ attributed = Σ observed per
> session), SHA-256-sealed pre-registered estimates, and append-only
> storage. Twelve skills render the receipts for different readers:
> standup digests, one-page token pitches and perf-review packets,
> sprint retros with estimate calibration, invoices, AI-disclosure
> registers, and a verification pack (`export --pack`) that lets the
> *recipient* re-run the integrity checks offline. Hard commitments,
> tested: no peer comparison, no surveillance, no telemetry, no hosted
> service. Full test suite, reproducible build, adversarial architecture
> review recorded in-repo.

## Quality/security review notes (for the reviewer)

- The shipped engine is a single stdlib-only Node bundle
  (`bin/waybill.mjs`); CI proves it matches `src/` byte-for-byte, and
  the validator fails if it references `node_modules`.
- Hooks never block: the capture script exits 0 on every input
  (7-case hook suite in CI).
- The metering path makes zero network calls; the only child processes
  are local `git` invocations. MCP servers are optional upgrades used
  by the sync skill only.
- Security posture details: `docs/architecture.md` (trust model + a
  recorded 15-agent adversarial review), `docs/VALIDATION.md` (release
  gates), `docs/testing.md` (invariant→suite map).

## Community-list PRs (same material)

[awesome-claude-code](https://github.com/hesreallyhim/awesome-claude-code)
takes recommendations only through its web issue form
(`recommend-resource.yml`), filed by a person: no PRs, no `gh`, no agents.
The one-liner, for it and similar lists:

> **[Waybill](https://github.com/Jakeintech/waybill)** — token
> accounting for AI-assisted work: deterministic metering, story-level
> spend attribution, and receipt-backed reports (standup → token pitch →
> perf review), verifiable offline by the recipient. MIT.
