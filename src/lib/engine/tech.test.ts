import { describe, expect, it } from "vitest";
import type { Codebase, RepoDeep, RepoInfo, SiteInfo, TechInfo } from "../types";
import { scoreChecks, scoreTech } from "./score";
import { buildChecks, claimsIn, likelyOwner, sameName } from "./tech";

const CA = "0x" + "a".repeat(40);
const launch = "2026-12-01T00:00:00Z";
const token = { address: CA, symbol: "LARP", name: "Larp Agent", deployedAt: launch, links: [] as { type: string; url: string }[], creator: undefined };

const deep = (p: Partial<RepoDeep> = {}): RepoDeep => ({
  defaultBranch: "main", archived: false, totalFiles: 40, codeFiles: 30, codeBytes: 300_000, languages: [{ ext: "ts", files: 30 }],
  hasTests: true, hasCI: true, manifests: ["package.json"], treeTruncated: false, backdated: 0, uploadCommits: 0,
  commitDates: [], ownerLogin: "builder", releases: 0, stars: 5, ...p,
});
const repo = (p: Partial<RepoInfo> = {}): RepoInfo => ({
  url: "https://github.com/builder/app", fullName: "builder/app", createdAt: "2026-01-01T00:00:00Z", pushedAt: "2026-12-10T00:00:00Z",
  fork: false, stars: 5, sizeKb: 900, commits: 60, commitsCapped: false, authors: 3, source: "token", ...p,
});
const tech = (p: Partial<TechInfo>): TechInfo => ({ repos: [], hasProduct: false, notes: [], ...p });
const titles = (t: TechInfo) => buildChecks(t, token).map((c) => `${c.status}:${c.title}`);

describe("tech checks", () => {
  it("catches a README-only repo", () => {
    const t = tech({ repos: [repo({ deep: deep({ codeFiles: 0, codeBytes: 0, totalFiles: 3 }) })] });
    expect(titles(t)).toContain("fail:No source code in the repo");
  });

  const part = (name: string, p: Partial<Codebase["repos"][number]> = {}): Codebase["repos"][number] => ({
    fullName: `rattle/${name}`, url: `https://github.com/rattle/${name}`, createdAt: "2026-11-30T00:00:00Z", pushedAt: "2026-12-02T00:00:00Z",
    totalFiles: 10, codeFiles: 5, codeBytes: 40_000, languages: [{ ext: "js", files: 5 }], hasTests: true, hasCI: false, truncated: false, ...p,
  });
  const small = deep({ codeFiles: 2, codeBytes: 5000, ownerLogin: "rattle" });

  it("adds up a project split over several repos", () => {
    const t = tech({ repos: [repo({ fullName: "rattle/a", deep: small })], codebase: { repos: [part("a"), part("b"), part("docs", { codeFiles: 0, codeBytes: 0 })], unread: 0 }, claims: ["dev tooling"] });
    expect(titles(t)).toContain("pass:Real source code: 10 files, 78 KB across 2 repos");
    expect(titles(t).some((x) => /nothing real|No source/.test(x))).toBe(false);
  });

  it("knows their account from a project they only link to", () => {
    expect(sameName("openrattle-base", ["openrattlebase"])).toBe(true);
    expect(sameName("anthropics", ["openrattlebase", "openrattle"])).toBe(false);
    const theirs = part("app");
    const popular = part("x", { fullName: "anthropics/rattle", stars: 9000, codeBytes: 50_000_000 });
    expect(likelyOwner([popular, theirs])).toBe("rattle");
    expect(likelyOwner([popular])).toBe("anthropics");
  });

  it("calls a popular repo borrowed even when their website links it", () => {
    const t = tech({ repos: [repo({ fullName: "anthropics/rattle", source: "website", stars: 9000, deep: deep({ ownerLogin: "anthropics", readme: "# Rattle" }) })] });
    expect(titles(t).some((x) => x.startsWith("fail:Borrowed repo"))).toBe(true);
  });

  it("still catches an account where every repo is empty", () => {
    const none = { codeFiles: 0, codeBytes: 0, hasTests: false };
    const t = tech({ repos: [repo({ deep: deep({ codeFiles: 0, codeBytes: 0 }) })], codebase: { repos: [part("a", none), part("b", none)], unread: 0 }, claims: ["an app"] });
    expect(titles(t)).toContain("fail:No source code in any of their 2 repos");
  });

  it("never says there is no code when GitHub couldn't be read", () => {
    const blind = [
      tech({ repos: [repo({ deep: deep({ codeFiles: 0, codeBytes: 0, hasTests: false, hasCI: false, treeUnread: true }) })], claims: ["an app"] }),
      tech({ githubLimited: true, claims: ["an app", "open source"] }),
      tech({ codebase: { repos: [], unread: 1 }, claims: ["an app", "open source"] }),
    ];
    for (const t of blind) expect(titles(t).some((x) => /nothing real|No source|no code is public/.test(x))).toBe(false);
  });

  it("still counts the code it read before GitHub cut it off", () => {
    const t = tech({ githubLimited: true, codebase: { repos: [part("a"), part("b")], unread: 1 }, claims: ["an app"] });
    expect(titles(t)).toContain("pass:Real source code: 10 files, 78 KB across 2 repos");
  });

  it("finds the contract address on the account's profile page", () => {
    const t = tech({ repos: [repo({ deep: deep() })], codebase: { repos: [part("a")], unread: 0, profileReadme: `ca ${CA}` } });
    expect(titles(t)).toContain("pass:Repo README shows this contract address");
  });

  it("catches backdated history", () => {
    const dates = Array.from({ length: 10 }, (_, i) => new Date(Date.UTC(2026, 10, 30, i)).toISOString());
    const t = tech({ repos: [repo({ commits: 10, deep: deep({ backdated: 9, commitDates: dates }) })] });
    expect(titles(t).some((x) => x.startsWith("fail:Fake history: 9 of 10"))).toBe(true);
  });

  it("catches a borrowed famous repo", () => {
    const t = tech({ repos: [repo({ fullName: "openai/whisper", url: "https://github.com/openai/whisper", stars: 70000, createdAt: "2022-09-01T00:00:00Z", deep: deep({ ownerLogin: "openai", readme: "# Whisper" }) })] });
    expect(titles(t).some((x) => x.startsWith("fail:Borrowed repo: openai/whisper"))).toBe(true);
  });

  it("does not call the repo borrowed when the README has the CA", () => {
    const t = tech({ repos: [repo({ stars: 5000, createdAt: "2024-01-01T00:00:00Z", deep: deep({ readme: `contract ${CA}` }) })] });
    expect(titles(t).some((x) => x.includes("Borrowed"))).toBe(false);
    expect(titles(t)).toContain("pass:Repo README shows this contract address");
  });

  it("fails empty AI-agent claims", () => {
    const t = tech({ claims: claimsIn("The first autonomous AI agent platform on Base") });
    expect(t.claims).toContain("AI");
    const checks = buildChecks(t, token);
    expect(checks.some((c) => c.status === "fail" && c.title.startsWith("Claims"))).toBe(true);
    expect(scoreChecks(checks)!).toBeLessThan(50);
  });

  it("scores a real, shipped project high", () => {
    const dates = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i * 5)).toISOString()).reverse();
    const site: SiteInfo = { url: "https://builder.xyz", ok: true, mentionsContract: true, templateHints: [], githubLinks: [], words: 900, web3: ["wagmi"], domainCreated: "2023-01-01T00:00:00Z" };
    const t = tech({ site, repos: [repo({ deep: deep({ commitDates: dates, releases: 4, readme: `ca: ${CA}` }), packages: [{ registry: "npm", name: "@builder/sdk", url: "https://www.npmjs.com/package/@builder/sdk", linksBack: true, downloads: 1200 }] })] });
    t.checks = buildChecks(t, token);
    const r = scoreTech(t);
    expect(r.score!).toBeGreaterThanOrEqual(80);
    expect(r.findings.some((f) => f.severity === "red")).toBe(false);
  });

  it("returns null when there is nothing to check", () => {
    const t = tech({});
    t.checks = buildChecks(t, token);
    expect(scoreTech(t).score).toBeNull();
  });
});
