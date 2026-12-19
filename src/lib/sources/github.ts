// GitHub REST API. Works without a key (60 req/h); set GITHUB_TOKEN for 5,000 req/h.
import type { RepoDeep, RepoInfo } from "../types";
import { fetchJson } from "../http";

function headers(): Record<string, string> {
  const h: Record<string, string> = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
  if (process.env.GITHUB_TOKEN) h.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

const gh = <T>(path: string, ttl = 3600) => fetchJson<T>(`https://api.github.com${path}`, { headers: headers(), ttl });

/** Parse github.com URLs into owner (+ optional repo). */
export function parseGithub(url: string): { owner: string; repo?: string } | undefined {
  const m = url.match(/github\.com\/([A-Za-z0-9_.-]+)(?:\/([A-Za-z0-9_.-]+))?/i);
  if (!m) return undefined;
  const owner = m[1];
  if (["orgs", "sponsors", "settings", "features", "about"].includes(owner.toLowerCase())) return undefined;
  const repo = m[2]?.replace(/\.git$/, "");
  return { owner, repo: repo && !["tree", "blob"].includes(repo) ? repo : undefined };
}

interface GhRepo {
  full_name: string;
  html_url: string;
  created_at: string;
  pushed_at: string;
  fork: boolean;
  parent?: { full_name: string };
  stargazers_count: number;
  size: number;
  language?: string;
  owner: { login: string; type: string };
}

export async function repoInfo(owner: string, repo: string): Promise<RepoInfo> {
  const r = await gh<GhRepo>(`/repos/${owner}/${repo}`);
  const commits = await gh<{ sha: string; commit: { author?: { date?: string; email?: string; name?: string } }; author?: { login?: string } | null }[]>(
    `/repos/${owner}/${repo}/commits?per_page=100`,
  ).catch(() => []);
  const dates = commits.map((c) => c.commit.author?.date).filter(Boolean) as string[];
  const authors = new Set(commits.map((c) => c.author?.login ?? c.commit.author?.email ?? c.commit.author?.name));
  let ownerCreatedAt: string | undefined;
  try {
    const u = await gh<{ created_at: string }>(`/users/${r.owner.login}`, 86400);
    ownerCreatedAt = u.created_at;
  } catch {
    /* optional */
  }
  return {
    url: r.html_url,
    fullName: r.full_name,
    createdAt: r.created_at,
    pushedAt: r.pushed_at,
    fork: r.fork,
    parent: r.parent?.full_name,
    stars: r.stargazers_count,
    sizeKb: r.size,
    language: r.language ?? undefined,
    commits: commits.length,
    commitsCapped: commits.length >= 100,
    firstCommit: dates.length ? dates[dates.length - 1] : undefined,
    lastCommit: dates[0],
    authors: authors.size,
    ownerCreatedAt,
  };
}

/** For a bare user/org link: their most recently pushed non-fork repo. */
export async function topRepoOf(owner: string): Promise<{ owner: string; repo: string } | undefined> {
  const repos = await gh<GhRepo[]>(`/users/${owner}/repos?sort=pushed&per_page=10`);
  const pick = repos.find((r) => !r.fork) ?? repos[0];
  return pick ? { owner: pick.owner.login, repo: pick.full_name.split("/")[1] } : undefined;
}

// ---------------------------------------------------------------------------
// Deep repo analysis: what's actually in it, how the history was made, who owns it.

interface GhRepoFull extends GhRepo {
  default_branch: string;
  homepage?: string | null;
  description?: string | null;
  archived: boolean;
}
interface GhCommit {
  sha: string;
  commit: { message: string; author?: { date?: string; email?: string; name?: string }; committer?: { date?: string } };
  author?: { login?: string } | null;
}
interface GhTree {
  truncated: boolean;
  tree: { path: string; type: "blob" | "tree" | "commit"; size?: number }[];
}

const CODE_EXT =
  /\.(ts|tsx|js|jsx|mjs|cjs|py|rs|go|sol|move|vy|java|kt|swift|c|cc|cpp|h|hpp|cs|rb|php|dart|zig|cairo|ex|exs|scala|vue|svelte|lua|sh|ipynb)$/i;
const SKIP_DIR = /(^|\/)(node_modules|dist|build|out|\.next|vendor|target|coverage|public|static|assets|lib\/(openzeppelin|forge-std|solmate|solady)[^/]*)\//i;
const TEST_PATH = /(^|\/)(test|tests|__tests__|spec|specs)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py)$|\.t\.sol$/i;
const MANIFESTS = ["package.json", "Cargo.toml", "pyproject.toml", "setup.py", "requirements.txt", "go.mod", "foundry.toml", "hardhat.config.ts", "hardhat.config.js", "Move.toml", "Dockerfile"];
const TEMPLATE_README: [RegExp, string][] = [
  [/bootstrapped with \[?create react app/i, "Create React App"],
  [/this is a \[?next\.js\]?.{0,40}project bootstrapped with/i, "create-next-app"],
  [/#\s*react \+ (typescript|ts) \+ vite/i, "Vite React template"],
  [/this template provides a minimal setup/i, "Vite template"],
  [/getting started with create react app/i, "Create React App"],
  [/#\s*(sample hardhat project|foundry)\s*\n[\s\S]{0,300}(this project demonstrates a basic hardhat use case|foundry is a blazing fast)/i, "Hardhat/Foundry sample"],
];
const UPLOAD_MSG = /^(add files via upload|update [\w./-]+|create [\w./-]+|delete [\w./-]+|initial commit|first commit|init|\.)$/i;


const raw = (owner: string, repo: string, path: string) =>
  fetchJson<{ text: string }>(`https://api.github.com/repos/${owner}/${repo}/contents/${encodeURI(path)}`, {
    headers: { ...headers(), accept: "application/vnd.github.raw" },
    text: true,
    ttl: 3600,
    maxBytes: 60_000,
    retries: 0,
  }).then((r) => r.text);

export async function deepRepo(owner: string, repo: string): Promise<RepoDeep> {
  const r = await gh<GhRepoFull>(`/repos/${owner}/${repo}`);
  const [commits, tree, readme, user, releases, stars] = await Promise.all([
    gh<GhCommit[]>(`/repos/${owner}/${repo}/commits?per_page=100`).catch(() => [] as GhCommit[]),
    gh<GhTree>(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(r.default_branch)}?recursive=1`).catch(() => undefined),
    fetchJson<{ text: string }>(`https://api.github.com/repos/${owner}/${repo}/readme`, {
      headers: { ...headers(), accept: "application/vnd.github.raw" },
      text: true,
      ttl: 3600,
      maxBytes: 40_000,
      retries: 0,
    })
      .then((x) => x.text)
      .catch(() => undefined),
    gh<{ type: string; public_repos: number; followers: number }>(`/users/${r.owner.login}`, 86400).catch(() => undefined),
    gh<{ published_at?: string; draft: boolean }[]>(`/repos/${owner}/${repo}/releases?per_page=20`).catch(() => []),
    r.stargazers_count >= 5
      ? fetchJson<{ starred_at: string }[]>(`https://api.github.com/repos/${owner}/${repo}/stargazers?per_page=100`, {
          headers: { ...headers(), accept: "application/vnd.github.star+json" },
          ttl: 3600,
        }).catch(() => [])
      : Promise.resolve([] as { starred_at: string }[]),
  ]);

  // what's in the tree
  const blobs = (tree?.tree ?? []).filter((t) => t.type === "blob");
  const code = blobs.filter((b) => CODE_EXT.test(b.path) && !SKIP_DIR.test(b.path) && !/\.min\.js$/i.test(b.path));
  const extCount = new Map<string, number>();
  for (const c of code) {
    const ext = c.path.split(".").pop()!.toLowerCase();
    extCount.set(ext, (extCount.get(ext) ?? 0) + 1);
  }
  const rootFiles = new Set(blobs.filter((b) => !b.path.includes("/")).map((b) => b.path));
  const anyFile = new Set(blobs.map((b) => b.path.split("/").pop()!));
  const manifests = MANIFESTS.filter((m) => anyFile.has(m));

  // history
  let backdated = 0;
  let uploads = 0;
  const pushed: number[] = [];
  for (const c of commits) {
    const a = c.commit.author?.date ? Date.parse(c.commit.author.date) : NaN;
    const p = c.commit.committer?.date ? Date.parse(c.commit.committer.date) : NaN;
    if (!isNaN(a) && !isNaN(p) && p - a > 2 * 86400_000) backdated++;
    if (!isNaN(p)) pushed.push(p);
    if (UPLOAD_MSG.test(c.commit.message.split("\n")[0].trim())) uploads++;
  }
  const pushSpanHours = pushed.length > 1 ? (Math.max(...pushed) - Math.min(...pushed)) / 3600_000 : undefined;

  // a whole codebase landing in the first commit
  let firstCommitAdditions: number | undefined;
  if (commits.length && commits.length < 100) {
    const first = commits[commits.length - 1];
    firstCommitAdditions = await gh<{ stats?: { additions: number } }>(`/repos/${owner}/${repo}/commits/${first.sha}`, 86400)
      .then((x) => x.stats?.additions)
      .catch(() => undefined);
  }

  // star bursts
  let starBurst: number | undefined;
  if (stars.length >= 10) {
    const t = stars.map((s) => Date.parse(s.starred_at)).sort((a, b) => a - b);
    let best = 0;
    for (let i = 0, j = 0; i < t.length; i++) {
      while (t[i] - t[j] > 48 * 3600_000) j++;
      best = Math.max(best, i - j + 1);
    }
    starBurst = best;
  }

  // published package names
  let packageName: string | undefined;
  let pyName: string | undefined;
  let crateName: string | undefined;
  if (rootFiles.has("package.json")) {
    const pj = await raw(owner, repo, "package.json").catch(() => undefined);
    try {
      const j = pj ? JSON.parse(pj) : undefined;
      if (j?.name && !j.private) packageName = String(j.name);
    } catch {
      /* not json */
    }
  }
  if (rootFiles.has("pyproject.toml")) {
    const t = await raw(owner, repo, "pyproject.toml").catch(() => undefined);
    pyName = t?.match(/^\s*name\s*=\s*["']([^"']+)["']/m)?.[1];
  }
  if (rootFiles.has("Cargo.toml")) {
    const t = await raw(owner, repo, "Cargo.toml").catch(() => undefined);
    crateName = t?.match(/\[package\][\s\S]*?^\s*name\s*=\s*["']([^"']+)["']/m)?.[1];
  }

  const published = releases.filter((x) => !x.draft && x.published_at);
  return {
    defaultBranch: r.default_branch,
    homepage: r.homepage || undefined,
    description: r.description || undefined,
    archived: r.archived,
    totalFiles: blobs.length,
    codeFiles: code.length,
    codeBytes: code.reduce((a, b) => a + (b.size ?? 0), 0),
    languages: [...extCount].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([ext, files]) => ({ ext, files })),
    hasTests: blobs.some((b) => TEST_PATH.test(b.path) && !SKIP_DIR.test(b.path)),
    hasCI: blobs.some((b) => b.path.startsWith(".github/workflows/")),
    manifests,
    treeTruncated: Boolean(tree?.truncated),
    readme: readme?.slice(0, 40_000),
    templateReadme: readme ? TEMPLATE_README.find(([re]) => re.test(readme))?.[1] : undefined,
    backdated,
    pushSpanHours,
    uploadCommits: uploads,
    firstCommitAdditions,
    commitDates: pushed.map((p) => new Date(p).toISOString()),
    ownerType: user?.type,
    ownerRepos: user?.public_repos,
    ownerFollowers: user?.followers,
    ownerLogin: r.owner.login,
    releases: published.length,
    latestRelease: published[0]?.published_at,
    stars: r.stargazers_count,
    starBurst,
    packageName,
    pyName,
    crateName,
  };
}
