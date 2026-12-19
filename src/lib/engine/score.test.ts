import { describe, expect, it } from "vitest";
import type { FundingTrace, HolderAnalysis, LaunchHistory, Launch } from "../types";
import { classifyLaunch, isSerialRugger } from "./classify";
import { combine, scoreDev, scoreHolders, scoreTech } from "./score";

const DAY = 86400_000;
const now = Date.now();
const ago = (days: number) => new Date(now - days * DAY).toISOString();

function holders(p: Partial<HolderAnalysis>): HolderAnalysis {
  return {
    source: "test",
    holderCount: 500,
    top10Percent: 20,
    top10ExInfra: 15,
    devPercent: 0,
    largestPercent: 3,
    earlyBuyers: [],
    clusters: [],
    linkedPercent: 0,
    holders: [],
    ...p,
  };
}

function launch(status: Launch["status"], i: number): Launch {
  return { chain: "base", address: `0x${String(i).padStart(40, "0")}`, status };
}

function history(statuses: Launch["status"][]): LaunchHistory {
  const launches = statuses.map(launch);
  const c = (s: Launch["status"]) => statuses.filter((x) => x === s).length;
  return {
    total: statuses.length,
    analysed: c("RUGGED") + c("DEAD") + c("ALIVE"),
    rugged: c("RUGGED"),
    dead: c("DEAD"),
    alive: c("ALIVE"),
    tooNew: c("TOO_NEW"),
    launches,
    chainsChecked: ["base"],
    notes: [],
  };
}

describe("classifyLaunch", () => {
  it("calls a 95% drawdown to a tiny cap a rug", () => {
    const r = classifyLaunch({ deployedAt: ago(5), marketCap: 4000, athMarketCap: 200_000, hasMarket: true, liquidityUsd: 5000 }, now);
    expect(r.status).toBe("RUGGED");
  });
  it("does not call a big established token a rug after a dip", () => {
    const r = classifyLaunch({ deployedAt: ago(90), marketCap: 2_000_000, athMarketCap: 30_000_000, hasMarket: true, liquidityUsd: 400_000 }, now);
    expect(r.status).toBe("ALIVE");
  });
  it("marks fresh launches as too new", () => {
    expect(classifyLaunch({ deployedAt: new Date(now - 3600_000).toISOString(), hasMarket: true, marketCap: 10 }, now).status).toBe("TOO_NEW");
  });
  it("marks abandoned launches as dead", () => {
    const r = classifyLaunch({ deployedAt: ago(10), marketCap: 30_000, liquidityUsd: 30_000, holders: 4, volume24h: 0, hasMarket: true }, now);
    expect(r.status).toBe("DEAD");
  });
  it("returns UNKNOWN without market data", () => {
    expect(classifyLaunch({ deployedAt: ago(10), hasMarket: false }, now).status).toBe("UNKNOWN");
  });
});

describe("isSerialRugger", () => {
  it("needs a pattern, not one dead coin", () => {
    expect(isSerialRugger({ analysed: 1, rugged: 0, dead: 1 })).toBe(false);
    expect(isSerialRugger({ analysed: 5, rugged: 1, dead: 3 })).toBe(true);
    expect(isSerialRugger({ analysed: 20, rugged: 3, dead: 0 })).toBe(true);
  });
});

describe("scoreHolders", () => {
  it("rates a spread-out token OK", () => {
    const r = scoreHolders(holders({ top10ExInfra: 9 }), undefined, []);
    expect(r.score).toBeGreaterThanOrEqual(65);
  });
  it("rates a concentrated, clustered token RIGGED", () => {
    const r = scoreHolders(
      holders({
        top10ExInfra: 60,
        devPercent: 12,
        linkedPercent: 40,
        clusters: [{ id: 1, funder: "0x" + "a".repeat(40), members: ["a", "b", "c"], percent: 40 }],
        sniperHeldPercent: 20,
      }),
      undefined,
      [],
    );
    expect(r.score).toBeLessThan(25);
    expect(r.findings.some((f) => f.severity === "red")).toBe(true);
  });
  it("zeroes honeypots", () => {
    expect(scoreHolders(holders({}), { honeypot: true }, []).score).toBe(0);
  });
  it("penalises impersonation warnings", () => {
    expect(scoreHolders(holders({}), undefined, ["IMPERSONATION"]).score).toBeLessThan(scoreHolders(holders({}), undefined, []).score - 20);
  });
});

describe("scoreDev", () => {
  it("flags serial ruggers", () => {
    const r = scoreDev(undefined, history(["RUGGED", "RUGGED", "DEAD", "DEAD", "DEAD", "ALIVE"]), undefined);
    expect(r.score).toBeLessThan(45);
  });
  it("rewards a clean record", () => {
    const r = scoreDev(undefined, history(["ALIVE", "ALIVE"]), undefined);
    expect(r.score).toBeGreaterThanOrEqual(70);
  });
  it("punishes a rugger one hop back harder than three hops back", () => {
    const trace = (hop: number): FundingTrace => ({
      root: "0x1",
      chain: "base",
      ruggerHop: hop,
      nodes: [
        { address: "0x1", depth: 0, chain: "base", kind: "eoa", flags: [], isRugger: false },
        { address: "0x2", depth: hop, chain: "base", kind: "eoa", flags: ["flagged in your local list"], isRugger: true },
      ],
    });
    expect(scoreDev(undefined, undefined, trace(1)).score).toBeLessThan(scoreDev(undefined, undefined, trace(3)).score);
  });
});

describe("scoreTech", () => {
  it("returns null when there is nothing to check", () => {
    expect(scoreTech({ repos: [], hasProduct: false, notes: [] }).score).toBeNull();
  });
  it("likes an old active repo", () => {
    const r = scoreTech(
      {
        repos: [
          { url: "u", fullName: "a/b", createdAt: ago(200), pushedAt: ago(1), fork: false, stars: 50, sizeKb: 900, commits: 100, commitsCapped: true, firstCommit: ago(180), lastCommit: ago(1), authors: 3 },
        ],
        hasProduct: true,
        notes: [],
      },
      ago(10),
    );
    expect(r.score).toBeGreaterThanOrEqual(65);
  });
  it("dislikes a one-commit fork made at launch", () => {
    const r = scoreTech(
      {
        repos: [{ url: "u", fullName: "a/b", createdAt: ago(1), pushedAt: ago(1), fork: true, stars: 0, sizeKb: 5, commits: 1, commitsCapped: false, firstCommit: ago(1), lastCommit: ago(1), authors: 1 }],
        hasProduct: true,
        notes: [],
      },
      ago(1),
    );
    expect(r.score).toBeLessThan(25);
  });
});

describe("combine", () => {
  it("never lets a good tech score hide a rigged token", () => {
    const { scores } = combine({ score: 5, findings: [] }, { score: 10, findings: [] }, { score: 100, findings: [] });
    expect(scores.verdict).toBe("LIKELY RUG");
  });
  it("produces LOOKS LEGIT for clean inputs", () => {
    const { scores } = combine({ score: 80, findings: [] }, { score: 80, findings: [] }, { score: null, findings: [] });
    expect(scores.verdict).toBe("LOOKS LEGIT");
    expect(scores.techLabel).toBe("NO PRODUCT");
  });
});
