# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/) — the ledger entry schema is the
compatibility surface.

## [Unreleased]

### Changed
- The listing description leads with token spend and the standup, which need no
  Jira, instead of Jira stories and performance reviews.
- The README demo opens on the standup in its new format.

## [2.5.1] - 2026-12-17

Clears what the plugin directory's validator could be right about. No change
to metering or to any number.

### Changed
- `plugin.json` no longer carries `network`, which neither Claude Code nor the
  directory reads. What Waybill connects to is in the
  [privacy policy](docs/privacy.md).
- The sync skill's loop variable is `ISSUE`, since `$KEY` read as a secret and
  held a ticket number. The README no longer chains a clone into a run.

## [2.5.0] - 2026-12-17

Forked history counts once, and standup reads like a standup. Sessions
re-meter once on the next `mine --all`, and totals go down wherever you
forked a conversation or a subagent. Minor: `query standup` gains a `next`
block and `verify` a warning, both additive.

### Fixed
- **Copied history was counted again in every fork.** A forked session, or a
  forked subagent, starts with its parent's responses restamped as its own.
  Each response now counts once, for the session that made it, whatever order
  the transcripts are metered in. On the maintainer's ledger this removes
  1.45 B of 92.2 B tokens (1.6%), and what is left matches an independent
  count of distinct responses on disk to 0.004%. 2.4.1 disclosed this for
  forked sessions; forked subagents were close to half of it.
- An unpin no longer shows up as an untitled open item in `query manifest`,
  `status` and the dashboard.

### Changed
- **Standup is a standup**: Yesterday, Today and Blockers, at most five short
  bullets a section, ready to paste. Today comes from open pull requests,
  work already started and open entries; blockers are pull requests with
  failing checks, requested changes, a missing review or a conflict. No
  token counts unless you ask.
- `query standup` returns `next`: headings in your own calendar, work started
  since the window, and open entries.

### Added
- `verify` warns (`shared_history`) when two sessions still count the same
  response. That happens only where it was counted before this release and the
  transcripts are gone, so it cannot be recomputed.
- `scripts/package-plugin.sh` writes just the shipped plugin to a folder, and
  each release publishes it to the `directory` branch.

## [2.4.1] - 2026-12-17

Three faults that made a real ledger fail its own `verify`, and so refuse to
build a verification pack. Sessions re-meter once on the next `mine --all`.

### Fixed
- **A forked session was metered as the session it was forked from.** Claude
  Code opens a fork's transcript with lines copied from the original, under
  the original's id, and the meter took the first id it saw. Totals for the
  original no longer added up, and the fork's own spend was filed under the
  wrong session. A transcript now belongs to the session it is named for, and
  copied lines are left to the session they came from.
- **Turns that a re-meter no longer produced kept counting.** They are now
  retired by a superseding correction, and recorded again if they come back.
- **Two miners could hold the lock at once** when two sessions ended in the
  same second, and append the same events twice. The lock now appears with its
  owner already written, and is only ever released by that owner.
- A byte-identical repeated event is counted once everywhere and reported as a
  warning. Two different events under one id are still an error.

### Changed
- New icon and social preview: a torn receipt whose W is also a check mark.
  The README opens with what the plugin answers.

### Known limitations
- **Some forks are still counted twice.** When Claude Code copies history into
  a new transcript and restamps it with the new session's id, nothing in that
  file marks the lines as copies. On the maintainer's ledger this is 1.4 B of
  82 B tokens (1.8%). `verify` cannot see it, because each session is
  consistent with its own transcript. Planned: count each message id once
  across the ledger.

## [2.4.0] - 2026-12-17

Standup without ticket keys, repos that survive deleted folders, an inbox
that only asks real questions, and Atlassian's v2 endpoint. Minor:
attribution behavior changes (rules v4) and the exceptions stream gains a
`correction` kind, both additive under the [schema freeze](docs/migration.md).

**On upgrade** the next `mine --all` or `meter --all` re-meters every session
once (2,720 transcripts took under two minutes). Nothing is rewritten:
corrected events supersede the old ones. Jira MCP users sign in again once
through `/mcp`.

### Added
- **Standup without ticket keys**: `query standup` returns `worked`, one row
  per repo with tokens, sessions, turns and your own commits in the window
  (latest 25 subjects, true `commit_count`). Commits are read from the local
  git of the directories the window's sessions ran in: every branch and
  worktree, squash merges and second clones counted once, other people's
  commits excluded. `commit_coverage` reports directories that no longer
  exist. External-audience redaction drops the commit list.
- `--date last-workday`: yesterday, or Friday through Sunday on a Monday. The
  standup skill now uses it by default.
- The dashboard's last-7-days panel names repos when nothing carries a key.
- A [privacy policy](docs/privacy.md), a plugin icon, and the listing fields
  the plugin directory reads.

### Changed
- **Jira syncs use Atlassian's v2 MCP endpoint** (`/v2/mcp`). From 1 March
  2027 Atlassian switches v1 connections to the v2 tools. v2 is a separate
  OAuth resource, so run `/mcp` and sign in to `atlassian` once after
  updating. The acli path is unaffected.
- **The GitHub MCP server is no longer bundled.** Without `GITHUB_MCP_PAT`
  it failed to connect on every start. Syncs already preferred the gh CLI;
  to keep an MCP server, add it yourself ([adapters](docs/adapters.md)).
  `init` and `status` no longer ask for the token, and their JSON reports
  `gh_cli_authenticated` in place of the two PAT fields.

### Fixed
- **A re-meter erased the repo of work whose folder was gone.** The repo is
  read from disk, so once a worktree or clone was deleted, any later re-meter
  superseded the recorded repo with null. The meter now keeps what was
  recorded and restores what earlier versions lost from the superseded
  events. On the maintainer's 92 B-token ledger, spend with no known repo
  fell from 62.6% to 6.7%.
- **The attribution inbox filled with questions nobody could answer.** A turn
  with no known repo matched every open entry, and with a single open entry
  was booked to it at 0.9 confidence. It now matches only entries that name
  no repo. Items a re-meter no longer raises are retired, including ones
  overtaken by an entry shipping. The same ledger's inbox went from 9,106
  items to 7.
- A subagent was booked to its parent session's repo even when it ran in
  another one.
- Standup counted every turn of a multi-day session, not the window's turns.
- Standup `--from`/`--to` dates were UTC days while `--date` was local.
- Standup reported the all-time attribution inbox as the window's, and
  detached checkouts as a branch called `HEAD`.
- An unrecognized Jira payload was read as "no issues", and a flattened issue
  as an item titled by its own key. Both now stop the sync with an error.

## [2.3.0] - 2026-12-10

Spend by repo, and bundled rates for the Claude 5.5 family. Minor:
additive query output and new pricing-bundle entries; no ledger schema
change and no re-meter.

### Added
- **Spend by repo** (closes #36): `query spend` returns `by_repo`, the
  tokens, cost, unpriced tokens and root-session count for each repo
  recorded on the metered turns. It is a recorded fact, not an
  attribution: it does not pass through the resolver ladder, carries no
  confidence, and is populated even when every account reads
  `unattributed`. Turns with no repo are reported under `repo: null` and
  never dropped, so the rows sum to `total_tokens`. External-audience
  redaction pseudonymises the repo names as it already does elsewhere.
  Found on a real ledger whose branches carry no tracker keys: 96% of its
  tokens were unattributed while 90% of its sessions had a known repo.
- **Bundled rates for Claude Fable 5.1 and 5.2, Opus 5.5 and Sonnet 5.5**,
  from Anthropic's pricing page as read on 2026-12-10 (bundle version
  `2026-12-10`). Their cache-read multipliers differ from earlier models
  (0.025x for Fable 5.1 and 5.2, 0.05x for Opus 5.5 and Sonnet 5.5), which
  the bundle records per model. The `claude-fable`, `claude-opus` and
  `claude-sonnet` import aliases now point at the newest family member.
  Run `waybill pricing import` to pick them up, then `waybill meter --all`
  to price events metered before a rate existed.

### Known limitations
- **Claude Haiku 5.5 is not bundled.** It is priced by prompt length, with
  a higher tier for requests whose prompt exceeds 100,000 tokens. One flat
  rate per model cannot represent that, and bundling the lower tier would
  understate cost without saying so. It stays tokens-only until tiered
  rates are modelled; `waybill pricing set` can enter a rate by hand for a
  ledger where the lower tier is known to apply.

## [2.2.0] - 2026-08-23

Multi-repo attribution, completed — the fix 2.1.0 shipped as a warning.
Minor: attribution behavior changes (rules v3), so the next `mine`/
`meter --all` re-meters each session once; single-directory sessions
recompute identical events (content-addressed, a no-op), and
multi-directory sessions gain corrected superseding events. One shared
stream read per walk (2.1.0's E-10) keeps that pass cheap.

### Added
- **Per-turn attribution for multi-repo sessions** (completes E-14,
  closes #21) — a session that ran in several working directories now
  attributes each turn via the directory active at the turn's start
  (FR-A3: a turn is never split). Rules v3. Precedence is deliberate:
  single-directory sessions keep the session-level repo byte-for-byte
  (hint first — no event churn on upgrade); multi-directory sessions
  derive per turn from each directory's git remote and fall back to the
  session hint, because the one hint a capture carries describes only
  one of the directories. verify's multi-repo warning now fires only for
  sessions still carrying pre-split (< v3) usage and retires itself
  after the re-meter; its advice is conditional on the transcript
  surviving, never unfollowable.
- **Dashboard cache-savings tile** (closes #18) — cache-read share of
  the last 30 days with the derived list-price saving beside it, basis
  labeled, coverage disclosed when partial, and never a $0 for an
  unpriced model.
- **OTel recipe validated live** (closes #20) — the docs/otel.md
  pipeline run exactly as written: Claude Code 2.1.241 → otelcol-contrib
  0.112.0 (the doc's yaml verbatim) → file export → `meter --otel`
  ingesting the session, verify green. Two operational notes added to
  the doc (collector before session; export-interval flushing).

### Fixed
- **Pre-registration prose matches the mechanism everywhere** — the
  methodology no longer claims the seal proves a range "wasn't written
  the night before" (it proves no edits since; write-time ordering is
  enforced separately, and the calibration record is what earns trust
  over time); the log skill accepts a declined estimate gracefully
  (facts-tier entry, never pressed twice, never backfilled); the README
  row says the same.
- **Unpin is a recipe, not a one-liner** — the log skill's unpin step
  now carries the exact commands (find the pin's id, append the
  `correction` superseding it, re-mine), so retracting a pin never
  tempts a hand-authored stream edit. A dedicated `waybill unpin` verb
  is tracked for next minor.
- **Salvage dates reconstructed entries by their cluster's window**
  (`ts: first_ts`), never one shared batch date — same-dated entries rob
  the resolver of recency and turn every later session into an inbox
  ambiguity. Write time stays disclosed via `appended_at`.

## [2.1.1] - 2026-08-23

First field report from a 3.4B-token ledger, same day. Ledgers metered by
pre-1.x engines carry zero-token usage events under the placeholder model
id `<synthetic>` (the current parser skips such messages at the source,
so the events are historical and — append-only — permanent).

### Fixed
- **Zero-token placeholder models no longer poison pricing health** —
  `status` and `pricing show` named `<synthetic>` as an unpriced model
  with a `pricing set` "fix" that would invent a rate for a non-model;
  and once any rate resolved for it, `status` counted its events as
  "metered before their rate existed — re-price: waybill meter --all",
  advice that is permanently unfollowable (the meter never re-emits
  zero-usage grains, so no superseding event can ever exist). Models are
  now drawn only from events that actually carry tokens
  (`meteredModels`, the same principle as the long-standing `"unknown"`
  exclusion), and the no-cost / re-priceable counts skip zero-token
  events. The status wording also scopes itself honestly: "their costs
  stay tokens-only", not the ledger's.

### Added
- **`waybill dashboard` opens the page it wrote** — users shouldn't need
  to know how to open an HTML file. The explicit command launches the
  default browser (macOS `open`, Windows `start`, else `xdg-open`),
  best-effort and detached; `--no-open` skips it, `--json` never
  launches, and the miner's silent refresh path is untouched — a
  browser must never pop because a session ended.

## [2.1.0] - 2026-08-23

The launch-readiness release: the meter now sees everything Claude Code
writes, the security prose says exactly what the mechanisms do, and the
launch numbers come from the engine metering the session that built this
release. Minor per the [migration policy](docs/migration.md): every
schema change is an additive optional field; no existing event re-derives
differently; no migration.

**Historical totals will grow on upgrade — that is the fix working.**
Subagent transcripts were previously invisible to the meter (on one
measured real session, 28.6M of 41.8M tokens went uncounted). The next
`mine`/`meter --all` discovers them as new sessions with their own
checkpoints — no blanket re-meter, no `METER_LOGIC_VERSION` bump, and
your existing sessions' events are untouched.

### Fixed
- **Subagent transcripts metered** (E-02) — the walk, the SessionEnd
  queue path, and `--transcript` now discover
  `projects/<proj>/<session>/subagents/*.jsonl`. Each meters as a
  session of its own under a composite id (`<parent>:agent-<id>`), with
  its own receipt, checkpoint, and conservation check; a whole-session
  pin on the parent covers its subagents; user-facing session counts
  group by root session; packs include a session whole together with
  its subagent events.
- **Three overclaiming sentences rewritten to the mechanisms** (E-01) —
  the pack README no longer claims a backdated estimate "fails the
  seal" (the seal proves no edits since a copy was shared, not when the
  estimate was written); the README states conservation is an
  internal-consistency guarantee that cannot detect undercounting at
  the source; the architecture doc describes the escrow payload order
  as a field-shift/delimiter-injection defense, not "structurally
  impossible". Write-time ordering is now enforced where a wall clock
  exists: append refuses a future-dated `logged_at` (5-minute skew),
  stamps ledger entries with an additive `appended_at` witness, and
  `verify` discloses — as a warning, never a failure — a pre-registered
  estimate written more than 48h after its claimed `logged_at`.
  Backfilled sync facts entries carry no estimate and no stamp, so they
  cannot trip it. External time anchoring is roadmap, recorded.
- **The demo renders everywhere** (E-03) — base opacity 1, so renderers
  that don't run CSS animation in `<img>` (Firefox on GitHub, previews)
  show the complete static transcript; animated playback cold-opens on
  the payoff frame and holds the finished transcript instead of fading
  to nothing.
- **Meter gaps reach verify and every pack** (E-11) — sessions whose
  transcripts were pruned or unreadable before metering are disclosed
  as verify warnings and travel in packs (`gap_sessions` in pack.json,
  a "what the totals do not contain" line in the pack README) instead
  of being silently absent behind green.
- **SessionStart runs no engine work** (E-12) — the miner precomputes
  the pacing/renewal/first-run notice at mine time (which is when
  thresholds actually cross) into `rollups/next-notice`; the hook is
  pure shell: serve the file, consume it, exit. The not-initialized
  nudge is owned by the hook itself. `pace --notice` is unchanged.
- **First receipt contains tokens** (E-04) — `init` meters every
  existing transcript (subagents included) with a progress line, so
  months of history are visible immediately; the README shows the real
  receipt this produced for this very repo (E-05), and the install
  block says to restart Claude Code (E-07).
- **PAT guidance unified on fine-grained read-only** (E-13); the
  `waybill`-not-on-PATH answer documented (E-08); `good first issue`
  labeling fixed (E-09); bug intake asks nothing users can't do (E-16).

### Added
- **`query cache` + the `cache` skill** (S-04) — what the bill is
  actually made of: volume by class with the 5m/1h write split, the
  cache-read share, per-model rows, and a derived effective-vs-list
  cost view (labeled `list_price_equivalent_derived`, net of write
  premiums, coverage disclosed). Triggers on "why is my bill like
  this"; trigger + negative evals included.
- **Multi-repo session disclosure** (E-14, warn-only) — receipts record
  every working directory seen (additive `cwds`, present only when >1);
  `verify` warns that such a session's spend is attributed via the
  first cwd only. The per-turn split is future work, tracked.
- **A warnings channel in verify** — findings can carry
  `severity: "warning"`: disclosed by `verify` and `status`, never
  fatal, never blocking packs. Used by the write-time-lag, meter-gap,
  and multi-repo disclosures.
- **Evidence-tier mix in `status`** (S-05) — one line: points shipped,
  points with pre-registered estimates, points facts-only.
- **Capability phrasing** (E-15) — "what can waybill do", "waybill
  help", "show me my dashboard" trigger the right skills, with evals.

### Changed
- **Positioning reframed to the defensible claim** (S-01) — receipts,
  not estimates; the absolute "unserved / no tooling" language is gone
  repo-wide. The dated, evidence-tiered field survey lives in
  [docs/positioning.md](docs/positioning.md); the README first screen
  leads with the install unit, the real receipt, and the cache-read
  share (S-02). The launch post carries only engine-generated numbers,
  unattributed share included (S-03).
- **Walks share one stream read** (E-10) — `mine`, `meter --all`, and
  init's first-run pass load the four streams once per walk instead of
  once per transcript (byte-identical output, tested).
- ROADMAP, DECISIONS, and VALIDATION moved under `docs/`; the
  pre-2.0 changelog folded into a details block; `.mailmap` normalizes
  tool-default commit authorship (E-06).

## [2.0.0] - 2026-08-22

"Delivered": the free side complete — the final release of the committed
path ([ROADMAP](docs/ROADMAP.md)). The major version marks scope completion,
not breakage: the event schema is unchanged (v2, frozen since 1.0), every
addition is additive, and 1.x ledgers need no migration. From here,
changes are upkeep, not construction.

### Added
- **Azure DevOps tracker adapter** — REST/WIQL work items → WorkItems:
  numeric work item ids as keys (`AB#123`-style branch refs match),
  StoryPoints or Scrum Effort → `points` (never invented), iteration
  path tail → `sprint`, ClosedDate/terminal states → `done`, work item
  type → `work_type`. Own-data defense-in-depth reads
  `System.AssignedTo.uniqueName` (an email) against the identity map's
  existing `git_emails` — no new identity field needed.
  Conformance- and own-data-tested on a realistic fixture
  (`--tracker azure-devops`). Honest limit: live end-to-end run not yet
  performed; the adapters table says so.
- **Bitbucket Cloud git-host adapter** — merged pull requests →
  MergedChanges: repo from the destination repository, branch/title keys,
  and — documented approximation, verbatim leaf — `updated_on` of a
  MERGED PR standing in for the merge time (the 2.0 PR object exposes no
  merged_on). No closing-keyword linkage on Bitbucket, so `closes` is
  omitted, never faked. Own-data via new optional
  `identity.json.bitbucket_username`. Conformance- and own-data-tested
  (`--git bitbucket`).
- **The Windows story** ([docs/windows.md](docs/windows.md)) — the
  engine is pure Node and runs everywhere; hooks need only a `bash` on
  PATH (Git for Windows, WSL); and because metering is retroactive and
  idempotent, a machine where hooks never fire loses nothing — scheduled
  `mine --all` is a full substitute. Retention is the one real caveat,
  and `status` already checks it. Honest limit stated: reasoned port,
  native end-to-end report welcome.
- **The OTel live-export recipe** ([docs/otel.md](docs/otel.md)) —
  telemetry env vars → local OTLP collector with a file exporter →
  `waybill meter --otel` backfills pruned-transcript sessions. Fallback
  semantics restated: fills transcript-less sessions only; the
  transcript stays the source of truth.
- **The self-verifying release gate** (`scripts/release-gate.sh`,
  `npm run gate`, new CI job) — the release's claims about itself are
  checked mechanically: VALIDATION's headline test count must match the
  suite that actually runs, the released version must have CHANGELOG and
  ROADMAP coverage, every relative doc link must resolve, and every
  skill must have a trigger eval.
- **`status --fast`** — skips the full-ledger verify re-hash (the one
  expensive step on a large home); the verify line reports "skipped",
  never "ok".

### Changed
- **Architecture review closed out** — all eight standing
  recommendations from the 1.5.0 review now carry a recorded disposition
  in [docs/architecture.md](docs/architecture.md): done in code (time
  module v1.6; own-data kit v1.7; lock-takeover post-rename verification,
  status fast mode, release gate, standup↔spend agreement golden — all
  v2.0), or deliberately closed with rationale (the shared strict flag
  parser `src/cli/flags.ts` is adopted by the simple read-side commands,
  while tested bespoke parsers on the write paths stay — strictness is
  enforced by regression tests either way). The pricing-honesty
  vocabulary (*unpriced* / *repriceable* / *unidentified*) now has one
  owning definition there.
- **Lock takeover hardened** — after the atomic rename that reaps a
  stale miner lock, the reaper re-reads what it actually claimed; a lock
  that turned live inside the race window is restored via
  exclusive-create and the takeover yields.

<details>
<summary><strong>Earlier releases</strong> — 1.8.0 back to 0.1.0 (the 0.x build-out and the 1.x committed path, all 2026-08)</summary>

## [1.8.0] - 2026-08-22

"Many readers": the same receipts, new audiences — the third release of
the committed path to complete ([ROADMAP](docs/ROADMAP.md)). Engine-side cost
held to three additive fields; everything else is rendering, which is the
completion thesis working as designed.

### Added
- **The `invoice` skill** (+ trigger eval) — billing paperwork from the
  receipts, two modes: the **client invoice pack** (shipped entries as
  line items with recorded `actual_hours`, artifacts, and per-item
  disclosed AI cost — counterfactual hours are never presented as
  billable time, and pricing stays the user's business) and the
  **personal expense receipt** (a period's metered costs with
  `pricing_coverage` honesty plus the CSV export for finance, labeled
  list-price equivalent — the provider bill says what was paid; this
  says what it was *for*).
- **The `disclose` skill** (+ trigger eval) — "was AI used here?"
  answered from the meter instead of memory: per item, the recorded
  `claude_role` (labeled as the user's declaration), metered sessions
  and tokens (labeled as assistance volume, never an authorship
  percentage), the ship receipt, and the verification basis. Single-item
  statements or a window's **AI-disclosure register** — including
  role-`none` rows, because a register that can't prove a negative isn't
  one. IC-owned, handed over per item; no standing feeds, no colleague
  data, ever.
- **Report presets `grant-report` and `incident`** — the maintainer
  grant report (what the sponsorship shipped, funder verification via
  `export --pack`) and the incident receipts pack (tight window,
  `work_type: "incident"` rows, timeline facts, no efficiency math —
  nobody prices a fire by the token).
- **The portable career ledger** — documented exit path in the ledger
  skill: `export --format json --audience external` over all history
  gives a pseudonymized, numbers-intact record that follows the user
  between jobs; the home repo clone remains the raw, lock-in-free copy.
- **Engine: three additive fields on report shipped rows** —
  `work_type`, `sessions` (distinct metered sessions for the story in
  the window; a count, so it survives every redaction level), and
  `metered_cost_usd` (the story's windowed spend-account cost, null when
  unpriced — never $0). These power the presets above; no new commands,
  no storage change.

## [1.7.0] - 2026-08-22

"Bill of lading": arm the recipient — the second release of the committed
path to complete ([ROADMAP](docs/ROADMAP.md)).

### Added
- **The verification pack** — `waybill export --pack [--out <dir>]
  [--from/--to]` writes a directory the *recipient* of a pitch or review
  packet verifies offline: verbatim stream lines (ids must recompute, so
  nothing is re-serialized — and nothing redacted; the pack README states
  it travels at internal sensitivity), sessions included **whole** so the
  conservation check is meaningful, the full ledger (chains and escrow
  seals unbroken), the sender's rate table so cost figures reproduce, the
  engine bundle itself, a README whose one command is
  `node waybill.mjs verify --home .`, and `pack.json` carrying SHA-256 of
  every file. The engine refuses to pack a home that does not verify
  green, refuses `--audience`, and never copies `identity.json`. The
  report skill offers the pack when the audience is a decision-maker.
- **Estimate calibration** — `query report` now carries `calibration`:
  coverage (how much shipped work was pre-registered, how much recorded
  `actual_hours`) and each actual's position against its pre-registered
  without-Claude range — below (the claimed saving held in full), within
  (partial), or **above** (the work exceeded the no-Claude estimate —
  negative savings, named per item, never softened). Judgment-tier
  estimates are excluded; calibrating a recollection would launder
  tier-4 into tier-3.
- **Model mix** — `query report` now carries `model_mix`:
  tokens-per-shipped-point by model, own history only. A story counts
  under the model that carried >50% of its tokens and contributes its
  FULL spend (the honest cost of the point); stories with no majority
  model land in `mixed`, never silently assigned.
- **Cache economics** — every spend payload carries `cache_savings`:
  cache-read volume/share and what those reads saved vs. the uncached
  input rate. Derived at query time from the current rate table and
  labeled so (`basis: "list_price_equivalent_derived"`, plus a
  `covered_pct` naming how much cache volume had a resolvable rate);
  never folded into metered cost totals.
- **The `retro` skill** — the honest sprint look-back, rendered entirely
  from existing queries: shipped work with cost, calibration (above-range
  items are the section's reason to exist), model mix, waste and rework,
  cache savings, what sat past the demurrage line, and the untracked
  share. Facts only; the user draws the conclusions. Trigger eval
  included.
- **Multi-machine ledger** — one ledger across machines as a git
  workflow, not a sync feature ([docs/multi-machine.md](docs/multi-machine.md)):
  `init` now writes `.gitattributes` marking stream shards `merge=union`
  (append-only lines + deterministic ids + order-independent reads make
  the union merge *correct*), and `waybill status` reports the home's
  remote — `origin/main — 2 ahead, 0 behind (as of last fetch …)` — from
  **local refs only**; the engine still never touches the network.
- **Own-data conformance check** — the adapter kit gains
  `checkOwnDataScoping`: with identity set, a fixture's foreign records
  must be dropped; with no identity, they must survive (the adapter is
  defense-in-depth, never the primary filter); identity may only ever
  narrow. Verified against the bundled Jira and GitHub adapters on the
  sync skill's exact documented fetch shapes, closing the v1.7 roadmap's
  own-data loop.

## [1.6.0] - 2026-08-22

"Salvage": untracked AI work becomes first-class, and routine reads become
free — the first release of the committed path to complete
([ROADMAP](docs/ROADMAP.md)).

### Added
- **Salvage** — untracked work becomes receipts: `waybill query untracked`
  deterministically clusters spend with no ledger entry behind it
  (unlogged story keys by key, unattributed sessions by branch/repo
  identity, adhoc labels), each cluster carrying its receipts — sessions,
  branches, repo, time window, tokens, keys seen. The new `salvage` skill
  proposes a title per cluster from the receipts only (branch names,
  commit subjects — never inference), takes one confirmation per cluster,
  and applies through the existing write paths: pins re-attribute the
  sessions, reconstructed `opened`/`shipped` entries are marked
  "reconstructed from receipts (salvage)". Pre-registration is never
  backfilled — salvage produces facts, not forged tier-3 estimates.
  Trigger eval included.
- **Conventions** — `waybill conventions` prints a receipt-friendly
  CLAUDE.md block (key-prefixed branches and commit subjects, closing
  keywords in PR bodies, the "log it" habit) and a `commit-msg` hook that
  prefixes the story key from the branch (works on a repo's very first
  commit too). Derived from the configured key pattern; the engine prints,
  never installs — nothing is written outside `$WAYBILL_HOME`. Salvage
  fixes the past; conventions prevent the future.
- **The zero-token dashboard** — `waybill dashboard` writes
  `rollups/dashboard.html`: a self-contained local page (30-day tokens,
  cost with coverage, the overhead line, tokens by week, top accounts,
  the open-work manifest with sitting flags, the last-7-days standup)
  rendered from a JSON snapshot injected into a bundled static template.
  No network requests, system fonts only; the miner refreshes it after
  each mined session once it exists. Reading your own numbers costs zero
  tokens. Presentation stays out of the verified path — the output is a
  derived, deletable rollup, never a receipt (see DECISIONS).
- **Manifest & demurrage** — `waybill query manifest`: open items with
  open spend, age since chain-origin, and last metered activity; an item
  with spend but no activity for `budgets.demurrage_days` (new config,
  default 14) is "sitting" and earns exactly one factual line in
  `waybill status`.
- **Overhead tagging — waybill bills itself** — the meter tags turns that
  ran the waybill CLI (`overhead: true` on their usage events, additive,
  present only when true); `query spend` rolls up `overhead.tokens/pct`
  and the spend skill prints the line. The "lightweight after the initial
  sync" claim now ships with its own receipt. METER_LOGIC_VERSION → 3, so
  upgraded engines re-tag existing ledgers once, automatically.
- **One timestamp module** — the architecture review's top
  recommendation: `src/core/time.ts` (strict ISO bounds, instant
  comparison, one `inWindow`) now backs queries, standup, verify, and
  reconcile, retiring the duplicate-window-logic class.

## [1.5.0] - 2026-08-22

The tested-feedback batch: the standup digest, honest pricing end to end,
and CLI-first Jira syncs — plus a recorded architecture review
([docs/architecture.md](docs/architecture.md)).

### Added
- **Standup digest** — "what did I do yesterday", answered from the ledger
  instead of memory: `waybill query standup` (shipped items windowed on
  ship time, metered work in progress by account, newly opened entries,
  session/token totals, waste, and attention items), with local-calendar
  window words (`--date yesterday|today|YYYY-MM-DD`, `--days <n>`,
  `--now` injectable for determinism) and the query envelope's audience
  redaction. A new `standup` skill renders the bullets ("prep my
  standup", "weekly digest" = `--days 7`; Monday standups use `--days 4`
  — Friday through today), with a trigger eval. Facts only — an empty
  window says so; the ledger doesn't pad.
- **CLI-first sync fetches** — the sync skill now prefers official CLIs
  over MCP tools for both halves. Jira via Atlassian's acli when
  authenticated: `workitem search --fields key` for the JQL window, then
  `workitem view --json --fields <exactly what sync needs>` per item —
  REST-shaped with custom fields, composed verbatim into a bare array the
  jira adapter already accepts (conformance-tested against an
  acli-composed fixture). GitHub PRs via the gh CLI: `gh pr list --json
  url,title,headRefName,mergedAt,body` — the github adapter now accepts
  gh's camelCase rows alongside both REST shapes, deriving the repo from
  the PR's own URL (conformance-tested). Same facts as the MCP paths in a
  fraction of the payload; the MCP flows remain the documented fallbacks,
  and `waybill status` reports which Jira path is active with the exact
  setup command for the lighter one.
- **Pricing coverage** — `query spend` (and the report's spend ledger)
  now carries `pricing_coverage`: priced/unpriced tokens, priced %, and
  the unpriced models, so a USD total always says what it covers. The
  spend/report skills state coverage whenever it is below 100%.

### Fixed
- **Rates really are auto-configured now** — three gaps behind the
  "pricing claims to be configured but costs stay tokens-only" report:
  (1) rate lookup was exact-match, so dated transcript model ids
  (`claude-opus-4-6-20260120`) missed undated table keys — lookup now
  resolves date stamps deterministically (exact key, then the undated
  family key, then the latest dated variant; never across families,
  never guessed); (2) `waybill init` auto-imported bundled rates only on
  a fresh install, silently leaving pre-1.2.0 ledgers rate-less — it now
  imports whenever the rate table is empty, still never touching a table
  holding any rate; (3) nothing named the gap — `waybill status` and
  `pricing show` now cross-check the table against the models actually
  metered and print each unpriced model with the exact fix, and init
  lists missing pricing under "Needs action". A `meter_version` joined
  the per-session checkpoints, so upgraded engines re-meter stale
  sessions once, automatically — existing tokens-only events gain costs
  via superseding corrections on the next `mine`/`meter` run, no
  `--force` needed.
- **Review-hardening batch** — confirmed findings from the recorded
  architecture review ([docs/architecture.md](docs/architecture.md)),
  each with a regression test: rate lookups and meter checkpoints use
  own-property access (a transcript claiming model `"constructor"` can
  no longer crash a meter run); checkpoints carry a pricing-table digest
  (a `pricing set` under an unchanged version string now re-prices as
  promised); `meter_state.json` writes atomically and a torn state file
  loads as empty instead of stalling metering forever; duplicate
  transcript files sharing one sessionId no longer take turns superseding
  each other's receipts; a torn stream line no longer makes every command
  throw (verify reports it instead); verify also flags forked supersession
  chains, non-ISO timestamps, and timestamp-less pre-registrations
  instead of crashing or waving them through; `query`/`export`/`pace`
  reject typo'd flags, missing values, and non-ISO window bounds that
  previously produced silently empty or unbounded "filtered" output;
  `standup --date` refuses impossible calendar dates and labels follow-up
  spend on already-shipped items (`shipped_earlier`); a second
  `resolve --pin` on one session supersedes the first pin instead of
  siring conflicting siblings, and `resolve` honors the metering pause;
  git-local `merged_at` uses the committer date (a squash-merged branch
  no longer predates its own merge); GitLab and Linear adapters gained
  the same own-data defense-in-depth as GitHub/Jira (via optional
  `identity.json` fields); `bootstrap --to` actually bounds the receipt;
  image-only prompts count as turn boundaries; unsplit cache-write
  remainders price at the 5m rate instead of zero; init survives a
  missing pricing bundle, ignores the transient capture queue in the
  ledger repo, reads `settings.local.json` for retention, and labels
  bundled rates as bundled on re-init; the validator enforces
  plugin.json/package.json version agreement.

## [1.4.0] - 2026-08-17

### Added
- **`github-issues` tracker adapter** — GitHub Issues as the tracker of
  record: `waybill sync-plan --tracker github-issues`. Keys are GitHub's
  own cross-repo syntax (`owner/repo#15`), derived purely from the issue
  URL leaf; the conformance kit gained a matching derivation check (a
  composed key passes only when re-deriving it from the verbatim URL leaf
  reproduces it exactly) and adapters may now declare their tracker's own
  `keyPattern` — the metering branch pattern is deliberately untouched.
  Labels map to `work_type`, milestones to `sprint`, `not_planned`
  closures are dropped as cancelled work, PR rows from the REST `/issues`
  endpoint are skipped, and `points` stays null (GitHub has no estimates;
  a point scale is never invented). Both the gh CLI and REST payload
  shapes are accepted. Own-data scoping keeps unassigned issues and drops
  issues assigned only to someone else.
- **Closing-keyword linkage** — `MergedChange` gains `closes`:
  "Fixes #12" in a PR body, MR description, or commit body now pairs the
  change with its tracker item (GitHub's actual linkage mechanism —
  title/branch pattern matching alone was structurally blind to it).
  Keyword-per-reference grammar mirrors GitHub exactly; bare `#15` expands
  against the change's own repo. git-local now captures commit bodies and
  treats a squash-merged commit carrying a closing ref as a merged change,
  so linear-history GitHub-flow repos get receipts too. The conformance
  kit verifies every `closes` ref against a closing keyword in the raw
  payload.

## [1.3.0] - 2026-08-17

The open-issue batch: every UX issue filed against 1.1.1 (#6–#15),
implemented with a regression test each.

### Added
- **A real pause switch (#6)** — `metering.enabled: false` now stops
  everything: the SessionEnd hook captures nothing, `mine` and `meter`
  (all paths, `--otel` included) exit 0 without touching the ledger, and
  `waybill status` reports `metering: PAUSED` so the state is never
  silent. The never-read `metering.sources` field is removed rather than
  left as a decoy; old configs carrying it load unchanged.
- **First-run one-shots (#8)** — the SessionStart path now speaks at the
  two highest-intent moments: not-initialized (“say 'initialize my
  waybill ledger' — 60s, no auth”) and metered-but-nothing-logged (“say
  'sync my ledger' for a receipt from your git history”). At most one
  line per session, each state at most once ever, never stacked on a
  pacing notice.
- **`notices.level` (#9)** — one switch for everything Waybill says
  first: `normal` (default), `minimal` (pacing thresholds and errors
  only — the renewal reminder obeys it), `off` (metering runs, Waybill
  never speaks unprompted). Documented in the README next to the privacy
  commitments, with `budgets.renewal_reminder_days` surfaced alongside.
- **`detail` level (#10)** — `terse` / `standard` / `full`, mirroring
  `audience`: `detail_default` in config, `--detail` on `query`, echoed
  in the query envelope for the rendering layer, with rendering tables in
  the spend/report skills. Floor rule: `terse` may never drop
  unattributed %, confidence values, `low_confidence` labels,
  evidence-tier labels, or ranges — shorter never means less honest.
- **`bin/waybill` launcher (#11)** — a POSIX-sh launcher execs the
  bundled engine, so every skill now invokes
  `"${CLAUDE_PLUGIN_ROOT}/bin/waybill" <command>` — the `node <path>.mjs`
  incantation, its zsh word-splitting caveat, and the per-skill setup
  block are gone. The validator rejects any reintroduction of the old
  idiom.
- **Status is the menu (#15)** — `waybill status` ends with a
  state-derived `next:` line of skill trigger phrases (resolve the inbox
  when it has items, process pending captures when they wait, sync for
  the first receipt, build the pitch once entries exist), so the health
  screen teaches the conversational UI, not just engine subcommands.
- **The exit path, documented (#7)** — a README section covering pause,
  quiet, export, uninstall (`claude plugin uninstall waybill@waybill`),
  and full deletion (`rm -rf ~/.waybill` is the whole footprint).

### Fixed
- **`--json` is honest everywhere (#13)** — `mine --json` emits the
  structured run summary (`mined_new`, `remetered`, `gaps`,
  `already_current`, plus `paused`/`locked` states), `export --json`
  means `--format json`, and contradictory flags (`--json --format csv`)
  are an exit-2 error instead of a silent choice.

## [1.2.0] - 2026-08-17

### Added
- **Bundled Anthropic pricing (D6, reversed)** — `waybill init` now
  auto-imports current Anthropic list rates on a fresh install, and
  `waybill pricing import [--model <id-or-alias>]` loads them any time
  (`references/anthropic-pricing.json`, exact dated model ids, with
  family-alias resolution like `claude-sonnet-4` → `claude-sonnet-4-6`).
  The original 1.1.0 call — no prices ship, the user cites every rate — is
  reversed: bundled rates are the default now, and `waybill pricing set`
  still overrides any single model's rate whenever a different basis
  applies.
- **`waybill init` setup summary** — a "Configured" / "Needs action" report
  covering the ledger, identity, repo scope, pricing basis, transcript
  retention, and whether `GITHUB_MCP_PAT` is set (with the exact export/PAT
  instructions when it isn't). Idempotent: re-running `init` on an existing
  ledger never re-imports pricing or touches a rate set by hand.
- **`waybill pricing import`** — load bundled Anthropic list rates on
  demand, with optional `--model <id-or-alias>` filter (family aliases
  like `claude-sonnet-4` resolve to dated model ids).

### Changed
- Skills, docs, and ROADMAP updated for the D6 reversal: pricing is
  configured by default, not an onboarding hurdle.

## [1.1.1] - 2026-08-17

### Fixed
- **Clean install, clean panel** — the bundled GitHub MCP server used a
  hard `${GITHUB_MCP_PAT}` reference, so every fresh install showed a red
  "missing environment variable" plugin error before any PAT existed. It
  now expands with a default (`${GITHUB_MCP_PAT:-}`): the plugin loads
  clean, and the GitHub upgrade simply stays inactive until a token is set.

### Added
- **Credential help in `waybill status`** — when `GITHUB_MCP_PAT` is
  missing, status says so and prints the exact fix, generating the token
  from an already-authenticated gh CLI when one exists
  (`export GITHUB_MCP_PAT="$(gh auth token)"`), else the fine-grained-PAT
  URL; plus the Atlassian `/mcp` OAuth pointer. Env checks only — Waybill
  still never phones home.
- **`waybill --version`** and the engine version in the `status` header
  (embedded at build time), plus a README "Updating" section:
  `claude plugin update waybill@waybill`, restart, done — Claude Code does
  not push update notifications, and Waybill will not check on its own.
- **The full test plan** ([docs/testing.md](docs/testing.md)): invariant →
  suite map, golden protocol, CI matrix, the manual test matrix, the
  FINALPASS release gate, adversarial-review cadence, and honest coverage
  gaps.

## [1.1.0] - 2026-08-17

Driven by a hands-on user critique — every item below was reproduced in a
real session before it was fixed.

### Added
- **`waybill status`** — one screen of ledger health: initialized?,
  retention (with the exact settings edit), sessions metered and through
  when, unmined captures, meter gaps, unattributed %, inbox size, and a
  verify verdict. The command to run when unsure.
- **`waybill export`** — the spend ledger as CSV or JSON
  (`--from/--to`, `--audience` redaction included): receipts you can hand
  over without hand-written jq.
- **`waybill pricing show|set`** — pricing onboarding without editing
  config.json. All five rates plus a cited `--version` date are required;
  no prices ship with the plugin — an accounting tool doesn't guess rates.
- **`bootstrap --from/--to`** — align the receipt window with
  `query report` windows.

### Fixed
- **zsh-safe skill invocations** — the documented `$WAYBILL verify` idiom
  silently failed on zsh (no word splitting of parameter expansions);
  every skill now uses `node "$WAYBILL" <command>`.
- **Key plausibility gating (rules_version 2)** — the liberal key pattern
  let a commit message mentioning SHA-256 mint a `story:SHA-256` account
  holding real tokens. A stoplist of technical prefixes (SHA, UTF, ISO,
  HTTP, RFC, BASE, …) filters every extraction site, and configured
  `tracker.project_keys` become an authoritative prefix allowlist. The
  rules bump re-meters stale sessions on the next run, superseding
  phantom attributions — history preserved, as always.
- **Reconciling `mine` output** — `mined: N new · M re-metered (inputs
  changed) · K gap(s) · P already current`, so back-to-back runs explain
  themselves.
- **Report field naming** — `totals.metered_tokens` (shipped-work scope)
  is now `totals.shipped_metered_tokens`, so nobody headlines "0 tokens
  metered" while `costs.window_tokens` sits at billions.
- Spend/report skills carry an explicit brevity default: the number
  first, at most three supporting lines, expand only on request.

## [1.0.1] - 2026-08-16

A second adversarial review pass (four lenses over the 0.4/1.0 delta, one
verifier per finding — 12 confirmed) plus a docs-currency sweep.

### Fixed
- **OTel cumulative temporality** — `meter --otel` now reads
  `aggregationTemporality`: cumulative series (Claude Code's counters, and
  the default when absent) take the latest point per (session, model,
  type) instead of summing re-emitted snapshots; delta series still sum.
  Re-ingesting a grown collector file supersedes the prior events instead
  of double-counting, and a transcript appearing later retires a session's
  OTel events entirely via superseding corrections — transcript wins,
  sources never mix, in either order.
- **Reconcile classifies by supersession chain**, not surface kind: a
  correction over an open entry still gets its shipped proposal, and an
  item re-resolved after a reopen gets a correction clearing the flag.
- **Pacing commitments window on the chain-origin ts**, so a late
  correction never re-dates committed points in or out of the period.
- **Stale-lock takeover is race-free** (atomic rename — exactly one
  reaper wins); `resolve` rejects `--pin` together with `--repo-default`;
  a degenerate all-zero duplicate transcript line can no longer clobber
  real usage; unparseable period + granted_at can no longer throw in the
  SessionStart hook path.
- Docs and skills brought fully current: README no longer promises shipped
  features, the frozen schema reference documents `waste`, `reopened`,
  `source: "otel"`, and `budgets.renewal_reminder_days`, CLI help lists
  `--otel` and all adapter enums, report/spend skills render the waste and
  rework numbers, spend owns its trigger phrases, skill versions and the
  lockfile match the release, and dead CHANGELOG links are gone.

## [1.0.0] - 2026-08-16

Milestone M3 "Trustworthy at scale". **Schema v2 is frozen** — see
[docs/migration.md](docs/migration.md) for what additive vs. breaking means
from here on. The receipts are the contract; the reports are the rendering.

### Added
- **Per-account waste diagnostics** — deterministic detection of retry
  loops (identical commands re-run) and duplicate file reads per turn,
  deduped by tool block id, counts only (never commands or paths, per the
  ledger content policy). Rolled up per account in `query spend` and into
  report costs: what this story's tokens bought, and what they wasted.
- **Rework/reopen tracking** — sync detects tracker-reopened shipped items
  and proposes a flagged correction; reports count reopens without erasing
  the shipped work. Quality counterevidence, on the record.
- **Skill trigger evals** — an eval case per skill's canonical phrases plus
  an overtrigger negative (`evals/`), runnable with
  `claude plugin eval waybill@waybill`; CI job gated behind an API-key
  variable so forks stay green.
- **Allocation-cycle reminder** — `pace --notice` nudges once, N days
  before the grant renews (`budgets.renewal_reminder_days`, default 14):
  build the pitch while the receipts are fresh.
- **GitLab adapter** (bundled, conformance-tested): merged MRs →
  `artifacts.prs`.
- **Schema freeze + migration policy** (`docs/migration.md`).

### Notes
- Usage events gain optional `waste`; ledger entries gain optional
  `reopened`. Additive: pre-1.0 events are grandfathered unchanged;
  `waybill meter --all --force` backfills waste on historical sessions if
  wanted.
- Export packs: perf-review reports save as Markdown from the report skill;
  a receipt-styled HTML renderer remains deliberately out of the
  deterministic engine (prose is Claude's job, numbers are the engine's).

## [0.4.0] - 2026-08-16

Milestone M2 "Answerable". Every canonical spend question is now one
interaction away, and attribution corrections flow through the same
deterministic engine as everything else.

### Added
- **`spend` skill** — "where am I spending", "what did PLAT-482 cost",
  "how's my burn", and one-tap attribution-inbox resolution.
- **`waybill resolve`** — files an inbox item as a `resolution` event that
  becomes a resolver input (rule 0, user assertion, confidence 1.0), makes
  it durable as a pin or repo default on request, and re-meters the session
  so corrected usage events supersede. Resolutions survive every future
  re-meter.
- **Budgets & pacing** — `waybill pace`: spend vs. linear pace across the
  allocation period, work-weighted pace (points shipped vs. committed),
  per-epic envelopes; `pace --notice` emits at most one line, only when an
  80%/100% threshold is newly crossed. A SessionStart hook surfaces it at a
  natural moment — never nagging, never blocking.
- **OpenTelemetry secondary source** — `waybill meter --otel <export>`
  ingests `claude_code.token.usage` OTLP-JSON for sessions whose
  transcripts are gone. The transcript is the source of truth where one was
  metered; a session never mixes sources.
- **Linear adapter** (bundled, conformance-tested): estimates → points,
  cycles → sprint, projects → epic name; cancelled issues excluded.
- **`sync-plan --local-repo`** — the git-local floor is now self-contained:
  the engine reads local history itself, no intermediate files.
- Acceptance tests scripting the product-spec §8 UX flows 1–4.

### Fixed
All ten adversarially-verified review findings, each with a regression
test: per-session checkpoint versions (a pricing/rules bump re-meters every
stale session); an attribution-inputs fingerprint (pins/resolutions/repo
defaults invalidate the meter fast path — the documented pin flow was a
silent no-op); supersession-chain-aware shipped classification (corrections
no longer drop stories from reports or misclassify open spend); idempotent
supersession (no chain growth on forced re-meters); inclusive, validated
date-only query windows; authoritative story queries; an atomic exclusive
metering lock shared by mine/meter/resolve; deterministic meter-gap
timestamps; per-stream kind validation in `append`; adapter-level own-data
filters; adhoc pseudonymization and numeric-field-safe redaction; escrow
verification across key/title identity changes; macOS repo enrichment in
the capture hook.

### Changed
- Inbox queueing is gated: turns settled at evidence strength or better
  don't nag; genuinely uncertain ones do.
- Zero-token usage rows (synthetic placeholder messages) are skipped at
  parse time and filtered from projections.

## [0.3.0] - 2026-08-16

Milestones M0 "Believable" and M1 "Metered". The deterministic engine
ships: TypeScript (strict) compiled to a single dependency-free
`bin/waybill.mjs`; no model calls and no network anywhere in the
metering/attribution path.

### Added
- **Schema v2**: monthly-sharded append-only streams
  (`streams/{ledger,usage,sessions,exceptions}/YYYY-MM.jsonl`) with
  deterministic content-derived ULID ids and `schema_version` on every
  event; durable per-session receipts keep conservation checkable after
  Claude Code prunes transcripts.
- **`waybill init`** — ledger home as a git repo, identity map
  (git emails, GitHub login, Jira accountId slot), repo scope from the
  current checkout, and a transcript-retention check (surfaces
  `cleanupPeriodDays`, recommends raising it, warns on 0).
- **`waybill bootstrap`** — the zero-auth bootstrap receipt from local git
  history alone (< 60 s first value; measured 0.52 s).
- **`waybill mine`** — detached, dependency-free miner spawned by the
  SessionEnd hook at queue time; session identity from the transcript's
  own `sessionId`; meter gaps recorded for pruned transcripts; lockfile
  against concurrent miners; never blocks a session.
- **`waybill meter`** — deterministic metering: per-(turn, model, account)
  usage events with input/output/cache-read/cache-creation (5m/1h split),
  streaming-duplicate dedupe by message id, sidechain rollup to the parent
  turn, unknown numeric usage fields preserved as summed `raw_extra`,
  incremental re-metering via id dedupe + supersession, retroactive
  `--all` bootstrap, and a conservation self-check.
- **Attribution resolver ladder** (rules_version 1): pin 1.00 →
  active-entry 0.90 → transcript-evidence 0.75 (applies strictly forward;
  a turn is never split) → session-branch 0.60 → repo-default 0.40 →
  unattributed 1.00; ambiguities queue to the attribution inbox and never
  drop tokens.
- **SHA-256 pre-registration escrow** — estimates sealed at the write
  path (`waybill append`), backdating refused, seals verified and carried
  through sync.
- **`waybill verify`** — the integrity contract: envelopes, shard
  placement, unique + recomputable ids, supersedes resolution, escrow
  seals, backdated pre-registration, per-session token conservation.
- **Contract-first adapters** with a conformance kit (determinism,
  ordering, key legality, no fabrication): Jira, GitHub, and the
  zero-auth git-local floor.
- **`waybill sync-plan`** — deterministic reconciliation into
  shipped/correction/orphan proposals with one-confirmation apply and
  median-based baseline derivation (velocity, cycle time).
- **`waybill query`** — spend by account/model/week with confidence,
  story cost with cache-read share, open spend, attribution health and
  inbox, report data (receipts, efficiency, ranged time-saved kept
  separate by basis, utilization), metered tokens-per-point forecasts
  with low-data labeling.
- **Audience redaction** (self / internal / external): external output is
  deterministically pseudonymized (keys, epics, repos, titles, URLs) while
  every number survives.
- **Pricing**: exact e4 fixed-point USD derivation from a configured
  per-model table with `pricing_version`; unknown model ⇒ tokens only,
  `cost_usd: null`, labeled list-price equivalent.
- CI **engine job**: strict typecheck, 69-test suite (unit, golden,
  determinism, conservation, e2e), and a reproducible-build check —
  the committed `bin/waybill.mjs` must match `src/` byte-for-byte.
- `DECISIONS.md` (judgment log) and `VALIDATION.md` (gate evidence).

### Changed
- Skills (`ledger`, `log`, `sync`, `report`, `forecast`) rewritten against
  the engine: all writes go through `waybill append` (deterministic ids,
  escrow), reports and forecasts consume `waybill query` numbers verbatim,
  sync applies deterministic plans. `log` gains session pinning.
- README quickstart now leads with the zero-auth sixty-second path;
  MCP servers are the upgrade, not the entry fee.
- Validator enforces D19 skill naming (single lowercase word, reserved
  words) and the dependency-free engine.


## [0.2.1] - 2026-08-16

### Changed
- **Renamed the project to Waybill** after a naming/brand pass: the former
  name collided with Web3/ESG products, and a waybill — the shipping document
  that itemizes cargo and charges — matches the product exactly. Plugin name,
  skill namespace (`/waybill:*`), data directory (`~/.waybill/`,
  `WAYBILL_HOME`), and docs updated; ledger id prefix in docs/examples is now
  `wb-`. No released data formats affected.
- **Skill naming finalized** to single plain words: `log-work` is now `log`
  (`/waybill:log`); scheme and rules recorded in `docs/skills.md`.
- User-facing voice: the attribution "exceptions queue" is now the
  **attribution inbox** (same rigor, friendlier name); empty states use plain
  language per the new brand guide.

### Added
- `docs/skills.md`: skill reference — naming scheme, invocation table,
  canonical triggers, and reserved words.
- `docs/brand.md`: name decision record, token-accounting positioning, voice
  rules and microcopy, and the receipt-based visual identity.
- Full product specification (`docs/product-spec.md`): deterministic token
  metering, story-level spend attribution with per-event confidence,
  budgets and pacing, spend analytics, and milestones M1–M3.

## [0.2.0] - 2026-08-16

### Added
- `perf-review` report preset — the ledger now serves performance reviews and
  promo packets, not only token pitches.
- **Bootstrap report**: facts-only report generated from ~90 days of synced
  Jira/GitHub history, so first-run users get value in minutes.
- Community health files: CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue
  forms, PR template.
- CI (GitHub Actions): plugin structure validation, ShellCheck, hook tests.
- `scripts/validate-plugin.sh` and `tests/test-capture-session.sh` (the
  schema doc's example entries are now validated in CI).
- `docs/adapters.md` — how to swap Jira/GitHub for other trackers/git hosts.
- `ROADMAP.md` with explicit scope, non-goals, and launch checklist.

### Changed
- README rewritten as a landing page (quickstart, evidence tiers, non-goals,
  comparison, FAQ).
- Plugin/marketplace metadata expanded for discoverability
  (brag-document, performance-review, ai-roi keywords).
- `sync` offers the bootstrap report after a first-ever sync.

## [0.1.0] - 2026-08-16

### Added
- Initial release: `ledger` (schema + methodology references), `log`
  with pre-registration, `sync` (Atlassian + GitHub MCP), `report`,
  `forecast`, SessionEnd capture hook, bundled `.mcp.json`, marketplace
  manifest.

[Unreleased]: https://github.com/Jakeintech/waybill/compare/v2.3.0...HEAD
[2.3.0]: https://github.com/Jakeintech/waybill/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/Jakeintech/waybill/compare/v2.1.1...v2.2.0
[1.6.0]: https://github.com/Jakeintech/waybill/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/Jakeintech/waybill/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/Jakeintech/waybill/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/Jakeintech/waybill/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/Jakeintech/waybill/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/Jakeintech/waybill/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/Jakeintech/waybill/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/Jakeintech/waybill/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Jakeintech/waybill/compare/v0.4.0...v1.0.0
[0.4.0]: https://github.com/Jakeintech/waybill/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Jakeintech/waybill/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/Jakeintech/waybill/releases/tag/v0.2.1

</details>
