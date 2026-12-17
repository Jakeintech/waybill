---
name: standup
description: >
  This skill should be used when the user wants a short digest of what they
  actually did in a recent window — when they say "what did I do
  yesterday", "prep my standup", "standup notes", "what did I work on
  yesterday", "what did I accomplish this week", "daily summary", or
  "weekly digest". Renders recorded facts as a short, paste-ready standup
  (Yesterday / Today / Blockers), with or without ticket keys. (Formal
  artifacts
  — "build my token pitch", performance-review packets — belong to the
  report skill; this one answers the daily "what did I do" from the same
  receipts.) Every bullet traces to a record; nothing is padded or
  invented.
metadata:
  version: "2.5.1"
---

# Standup

Write the standup the user would paste into the team channel: three
headings, a few short bullets, nothing else. The engine returns the facts.

```bash
"${CLAUDE_PLUGIN_ROOT}/bin/waybill" mine --all      # catch-up metering first, always
"${CLAUDE_PLUGIN_ROOT}/bin/waybill" query standup --date last-workday
```

## Output

Exactly this shape, as plain Markdown:

```markdown
**Standup: Thu Dec 17**

**Yesterday**
- api: shipped retry backoff (#412)
- PLAT-88: fixed the login redirect loop
- site: moved pricing page to the new layout, in progress

**Today**
- site: finish the pricing page
- api: merge #415, checks green

**Blockers**
- api #409: CI failing
- PLAT-91: waiting on review
```

Style, and it is strict:

- **At most 12 words a bullet, one line each.** Cut until it fits.
- **At most 5 bullets under the first heading, 3 under Today, 3 under
  Blockers.** Pick what a teammate would care about and drop the rest. For a
  window of a week or more: 8, 3 and 3.
- Start with the ticket key if there is one, otherwise the short repo name
  (`api`, not `acme/api`). Then a verb: past tense for what was done, a plain
  command for Today.
- One bullet per outcome, not per commit. Say what changed for users or the
  team; skip docs, version bumps and refactors unless that was the work.
- No intro, no closing line, no token counts, commit counts, costs, session
  counts or percentages, no adjectives, no nested bullets.
- Headings: `.data.next.headings.date` in the title, and
  `.data.next.headings.window` for the first section ("Yesterday", "Since
  Friday", "Last 7 days"). When that says "Today", the second is **Next**.

## Window

Day math is local and done by the engine. Pick one:

- No window words, "yesterday", "prep my standup": `--date last-workday`
  (yesterday; on a Monday, Friday through Sunday).
- "today": `--date today`. "this week" / "weekly digest": `--days 7`.
- A named day or range: `--date <YYYY-MM-DD>`, or `--from`/`--to`.

## Pull requests (one call)

If `gh auth status` succeeds, run this with `.data.window.from` and `.to`.
It reads only the user's own pull requests; never widen it. If it fails, go
on without it and say nothing.

```bash
gh api graphql -f merged="author:@me is:pr is:merged merged:<from>..<to>" -f query='
query($merged: String!) {
  merged: search(query: $merged, type: ISSUE, first: 30) {
    nodes { ... on PullRequest { number title repository { name } } } }
  viewer { pullRequests(states: OPEN, first: 30, orderBy: {field: UPDATED_AT, direction: DESC}) {
    nodes { number title isDraft updatedAt reviewDecision mergeable repository { name }
      commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } } } } }'
```

Use an open PR only if its repo appears in `.data.worked` or
`.data.next.started`, or it was updated in the last 7 days. Older ones are
backlog, not standup.

## What goes where

**First section**, most important first:

1. `.data.shipped`, then merged PRs no shipped row already covers.
2. `.data.worked`: the outcome of each repo's `commit_log` subjects. A repo
   whose `repo` is null, or that has turns but no commits, has nothing to
   say; skip it unless it is all there is, then "repo: in progress, nothing
   committed yet".
3. `.data.progressed` and `.data.opened` only to supply the ticket key and
   title for work above, or when nothing else names that work.

**Today**, from records, in this order until there are 3:

1. Open PRs that need a push from the user: ready to merge, or a draft.
2. `.data.next.started`: what today's commits are already on.
3. `.data.next.open` entries with `last_activity` in the last 7 days, and
   work the first section left in progress.

**Blockers**: open PRs with failing checks (`FAILURE` or `ERROR`),
`CHANGES_REQUESTED`, `REVIEW_REQUIRED` or `CONFLICTING`. Say which. If there
are none, write `- None`. Anything outside GitHub is the user's to add.

## After the standup

At most one line, outside the template, and only for one of these:

- Today came from records rather than from the user (the usual case):
  "Today is my guess from open work. Tell me what to change."
- `.data.commit_coverage.dirs_missing` is above zero and a repo looks thin:
  "Some deleted folders couldn't be read, so commits may be missing."

Nothing in `shipped`, `worked` or `opened`: skip the template and say
"Nothing recorded for <window>." Then check `waybill status` for paused
metering or unmined sessions.

## Rules

- Facts only. Every bullet traces to a ledger event, one of the user's own
  commits, or one of their pull requests. If the user adds something ("also
  did prod support"), include it as given.
- Tokens, cost and session counts are for the user, not their team. Give
  them only when asked: `n sessions · n turns · N tokens`, plus
  `$X (rates <pricing_version>)` when `.data.tokens.cost_usd` is present. If
  `.data.tokens.unpriced_tokens` is non-zero, say so and relay the fix
  `waybill status` prints. Costs are never silently partial.
- Never bring up unattributed work here; that is `spend`'s job.
- If they ask for a version to share outside the team, re-run with
  `--audience internal` (or `external` outside the org) instead of editing
  identifiers by hand.
- No peer comparisons, ever.
- Never write ledger entries from this skill: it reads, `log` writes.
