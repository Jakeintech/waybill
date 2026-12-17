// The user's own commits in a window, read from local git. The standup
// digest's evidence for work no ledger entry names: a commit subject is
// something the user wrote about their own work, so it can be quoted
// without guessing at an attribution. No auth, no network.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { compareInstants, inWindow } from "../core/time.ts";
import { repoFromCwd } from "../meter/run.ts";
import { gitLogRaw, parseGitLog, type LocalCommit } from "./gitlocal.ts";

export interface WindowCommit {
  repo: string | null;
  sha: string;
  subject: string;
  /** Author date as a UTC instant: when the work was done. A rebase moves
   * the committer date, never this. */
  ts: string;
}

export interface WindowCommits {
  commits: WindowCommit[];
  /** Directories the sessions ran in that no longer exist and have no
   * surviving parent repository (a removed worktree, a deleted clone).
   * Their commits may be missing, so the count is disclosed. */
  dirs_missing: number;
}

export interface CommitIdentity {
  emails: string[];
  githubLogin: string | null;
}

/** The repository a directory belongs to, as its shared git dir: every
 * worktree of one repository resolves to the same value. */
function commonGitDir(dir: string): string | null {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "--path-format=absolute", "--git-common-dir"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    }).trim();
  } catch {
    return null;
  }
}

function nearestExisting(dir: string): string {
  let cur = dir;
  while (!existsSync(cur) && dirname(cur) !== cur) cur = dirname(cur);
  return cur;
}

function isMine(email: string, identity: CommitIdentity): boolean {
  const e = email.toLowerCase();
  if (identity.emails.some((m) => m.toLowerCase() === e)) return true;
  // GitHub authors web merges as `[<id>+]<login>@users.noreply.github.com`.
  const login = identity.githubLogin?.toLowerCase();
  if (!login) return false;
  return e.replace(/^\d+\+/, "") === `${login}@users.noreply.github.com`;
}

const PR_SUFFIX = / \(#\d+\)$/;

/** One piece of work, one line: a squash merge replaces the branch commit it
 * was made from, and a second copy (another clone of the repo, a rebase:
 * same subject, same author date) counts once. Anything else stays, repeated subjects included. */
function collapse(commits: LocalCommit[]): LocalCommit[] {
  const squashed = new Set(
    commits.filter((c) => PR_SUFFIX.test(c.subject)).map((c) => c.subject.replace(PR_SUFFIX, "")),
  );
  const seen = new Set<string>();
  return commits.filter((c) => {
    if (squashed.has(c.subject)) return false;
    const key = `${c.author_date}\u0000${c.subject}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function commitsInWindow(
  dirs: string[],
  identity: CommitIdentity,
  window: { from: string | null; to: string | null },
): WindowCommits {
  const result: WindowCommits = { commits: [], dirs_missing: 0 };
  const repos = new Map<string, string>(); // common git dir → a directory in it
  for (const dir of [...new Set(dirs)].sort()) {
    const at = nearestExisting(dir);
    const common = commonGitDir(at);
    if (common === null) {
      if (at !== dir) result.dirs_missing += 1;
    } else if (!repos.has(common)) repos.set(common, at);
  }

  // Pooled by repo identity before collapsing: people keep several clones of
  // one repository, and each would otherwise report the same commits again.
  const pooled = new Map<string, { repo: string | null; commits: LocalCommit[] }>();
  for (const [common, dir] of repos) {
    let log: LocalCommit[];
    try {
      // --all covers every branch, remote ref and worktree HEAD (detached
      // ones too); the stash is not work anyone shipped or would announce.
      log = parseGitLog(
        gitLogRaw(dir, window.from ?? "1970-01-01T00:00:00Z", undefined, ["--exclude=refs/stash", "--all"]),
      );
    } catch {
      continue; // an empty repository has no log to read
    }
    const repo = repoFromCwd(dir);
    const mine = log.filter(
      (c) => c.parents <= 1 && isMine(c.author_email, identity) && inWindow(c.author_date, window.from, window.to),
    );
    const pool = pooled.get(repo ?? common) ?? { repo, commits: [] };
    pool.commits.push(...mine);
    pooled.set(repo ?? common, pool);
  }
  for (const { repo, commits } of pooled.values()) {
    for (const c of collapse(commits)) {
      result.commits.push({ repo, sha: c.sha, subject: c.subject, ts: new Date(c.author_date).toISOString() });
    }
  }
  result.commits.sort((a, b) => compareInstants(a.ts, b.ts) || (a.sha < b.sha ? -1 : 1));
  return result;
}
