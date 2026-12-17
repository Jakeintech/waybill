# Security Policy

## What this plugin touches

- **Local files**: the ledger under `~/.waybill/` (or
  `$WAYBILL_HOME`), Claude Code session transcripts, and the local git
  history of the directories those sessions ran in (your own commits only).
  Nothing is uploaded by the plugin itself.
- **Network**: the engine opens no connections itself; `init` and `status`
  may ask your signed-in `gh`/`acli` who you are. Syncs go through the CLIs
  you signed in to (`gh`, `acli`) or Atlassian's official MCP server, the one
  server in `.mcp.json` (OAuth). Queries are scoped to the current user's own
  issues and PRs.
- **Secrets**: the plugin asks for none and stores none. Each CLI and the
  MCP client keep their own credentials.

The plain-language version is the [privacy policy](docs/privacy.md).

## Supported versions

The latest minor release receives fixes. Older versions: please upgrade.

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on this repository (Security → Report a vulnerability), or email
**info@jakeawilliams.com** with details and reproduction steps.

You'll get an acknowledgment within 72 hours and a fix or mitigation plan
within 14 days for confirmed issues. Credit given unless you prefer
otherwise.

## Hardening notes for users

- Prefer OAuth flows over long-lived tokens where the MCP server supports it.
- The `~/.waybill/` git repo may contain issue titles and PR URLs —
  treat it with the same sensitivity as your tracker, and don't push it to a
  public remote.
