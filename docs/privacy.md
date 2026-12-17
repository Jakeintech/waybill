# Privacy policy

Last updated 2026-12-17. Applies to the waybill plugin for Claude Code.

**Waybill has no server. Its authors receive nothing from you**: no
telemetry, no analytics, no accounts, no crash reports.

## What it reads

- Your Claude Code session transcripts under `~/.claude/projects/`, to count
  tokens and find which work they belong to.
- Local git history in the directories you worked in, to list your own
  commits. Other people's commits are filtered out before anything is kept.
- Your git name and email, and your GitHub login if the `gh` CLI is signed
  in, to recognize your own work.

## What it stores

A ledger in `~/.waybill/` (or `$WAYBILL_HOME`) on your machine: token counts,
timestamps, session ids, directory and transcript paths, repo and branch
names, issue titles, PR links, and the estimates you enter. It does not store
prompt or response text. It stays until you delete it; `rm -rf ~/.waybill`
removes all of it.

## What leaves your machine

The engine itself opens no connections. `init` and `status` may ask your
signed-in `gh` or `acli` who you are, which those tools may check online.
Beyond that, data moves only when you ask for it:

- **A sync** queries your tracker and git host for your own issues and PRs,
  through tools you signed in to: the `gh` and `acli` CLIs, or Atlassian's
  MCP server. Those services see the query under their own privacy policies.
- **A skill's answer** (a report, a standup) is written by Claude, so the
  ledger facts it uses are sent to Anthropic as part of your conversation,
  like anything else in Claude Code.
- **A ledger remote**, if you add one, receives the ledger when you push it.

## Questions

Open an issue at <https://github.com/Jakeintech/waybill/issues> or email
info@jakeawilliams.com.
