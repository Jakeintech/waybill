---
name: standup
description: >
  This skill should be used when the user wants a short digest of what they
  actually did in a recent window — when they say "what did I do
  yesterday", "prep my standup", "standup notes", "what did I work on
  yesterday", "what did I accomplish this week", "daily summary", or
  "weekly digest". Renders recorded facts — shipped items, work by repo from
  the user's own commits, metered work in progress — as standup-ready
  bullets, with or without ticket keys. (Formal artifacts
  — "build my token pitch", performance-review packets — belong to the
  report skill; this one answers the daily "what did I do" from the same
  receipts.) Every bullet traces to a record; nothing is padded or
  invented.
metadata:
  version: "2.4.1"
---

# Standup

Answer "what did I do" from records instead of memory. The engine
returns the facts for the window; render them as bullets a person would
actually read out in standup — short, concrete, artifact-linked.

```bash
"${CLAUDE_PLUGIN_ROOT}/bin/waybill" mine --all      # catch-up metering first, always
"${CLAUDE_PLUGIN_ROOT}/bin/waybill" query standup --date last-workday
```

## Resolve the window

All day math is local-calendar, done by the engine. Pick one:

- No window words, "yesterday", "prep my standup": `--date last-workday`.
  It is yesterday on a normal day; on a Monday it covers Friday through
  Sunday, so weekend work is not lost.
- "today": `--date today`. "this week" / "weekly digest": `--days 7`
  (counts back from and includes today).
- A named day or range: `--date <YYYY-MM-DD>`, or `--from`/`--to` with
  dates (both days included).

Say which days the digest covers, from `.data.window`.

## Merged PRs (optional, one call)

A merge is the strongest standup line, and the ledger only knows about it
after a sync. If `gh auth status` succeeds, fetch the user's own merges for
the same window, using `.data.window.from` and `.to`:

```bash
gh search prs --author=@me --merged --merged-at "<from>..<to>" \
  --limit 50 --json title,url,repository
```

Own PRs only; never widen the author. If `gh` is missing or the call fails,
skip it without comment: the rest of the digest stands on local data.

## Render

Aim for what a person says in under a minute: a handful of bullets, most
important first. Work from `.data`:

1. **Shipped**: each `.data.shipped` row as `KEY: title (points, PR links)`,
   then merged PRs from the step above that no shipped row already lists.
2. **Worked on**: one bullet per repo in `.data.worked`, written from that
   repo's `commit_log` subjects. Summarize what the commits did in one plain
   line ("Hearth: home button now survives a restart; reworked the track
   layout"); never paste the list. Where `.data.progressed` names a ticket
   in that work, lead with its key and title; `shipped_earlier: true` means
   follow-up on something already shipped. Skip work already said under
   Shipped.
   - `commit_count` above the number of subjects listed means only the
     latest are included; say "N commits" rather than implying the list is
     complete.
   - A repo with turns but no commits is real work without an artifact yet:
     say "Repo: in progress, nothing committed". Do not guess at what it was.
   - `repo: null` is spend whose directory was not in a known repo. Mention
     it only if it is most of the window.
   - More than about six repos: name the ones with the most work and
     close with "plus smaller changes in X, Y".
3. **Started**: `.data.opened`, noting "estimate pre-registered" where true.
4. **Blockers**: the ledger cannot know these. Offer one line for the user
   to fill in; never invent one.

Tokens, cost and session counts are for the user, not their team. Leave them
out unless asked. When asked: `n sessions · n turns · N tokens`, plus
`$X (rates <pricing_version>)` only when `.data.tokens.cost_usd` is present;
if `.data.tokens.unpriced_tokens` is non-zero, say so and relay the fix
`waybill status` prints. Costs are never silently partial.

`.data.attention` is bookkeeping, not a blocker. A high unattributed share
only means the work carried no ticket key; never open with it, and mention it
at most once, after the digest, as an offer to run `salvage`.

Two honesty checks before sending:
- `.data.commit_coverage.dirs_missing` above zero: some working directories
  are gone (removed worktrees), so commits made only there may be missing.
  Say so in one short line if a repo looks thin.
- Nothing in `shipped`, `worked` and `opened`: "Nothing recorded for
  <window>. The ledger doesn't pad." Then check `waybill status` for paused
  metering or unmined sessions.

## Rules

- Facts only. Every bullet must trace to a ledger event, one of the user's
  own commits, or one of their merged PRs; no adjectives
  without an artifact, no recalled-from-memory items mixed in unlabeled.
  If the user adds context ("also did prod support"), include it but mark
  it theirs, not the ledger's.
- The digest is the user's own data for their own standup. Pasting it to
  a team channel is the user's call — if they ask for a shareable
  version, re-run with `--audience internal` (or `external` outside the
  org) rather than hand-editing identifiers.
- No peer comparisons, ever.
- Never write ledger entries from this skill — it reads; `log` writes.
