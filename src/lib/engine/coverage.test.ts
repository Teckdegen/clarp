import { describe, expect, it } from "vitest";
import type { ClankerToken } from "../sources/clanker";
import type { Coverage, FundingTrace, HolderAnalysis, LaunchHistory, Scores, TokenReport, TraderAnalysis } from "../types";
import { changes, keepSaved } from "../diff";
import { applyCoverage, tokenCoverage, walletCoverage } from "./coverage";
import { pickTwins, twinFindings } from "./copycats";

const holders = (transfersRead: number) => ({ transfersRead }) as HolderAnalysis;
const launches = (chainsChecked: string[], notes: string[] = []) => ({ chainsChecked, notes }) as unknown as LaunchHistory;
const trace = { nodes: [{}, {}] } as unknown as FundingTrace;
const all = { chain: "base", holders: holders(2164), devSells: {}, launches: launches(["base"]), trace, traders: {} as TraderAnalysis, network: [] };

describe("coverage", () => {
  it("is full when every check read its data", () => {
    expect(tokenCoverage(all)).toEqual({ checked: 7, total: 7, missing: [] });
  });
  it("catches a silent failure: holders loaded but no transfers and Base not checked", () => {
    const c = tokenCoverage({ ...all, holders: holders(0), launches: launches(["ethereum"]), traders: undefined });
    expect(c.missing).toEqual(["transfer history", "dev's buys and sells", "dev's past launches", "who made money"]);
  });
  it("says so when the funder check ran out of time, but only if there was a funder", () => {
    expect(tokenCoverage({ ...all, network: undefined }).missing).toEqual(["who else the funders paid"]);
    expect(tokenCoverage({ ...all, trace: undefined, network: undefined }).missing).toEqual(["who funded the dev"]);
  });
  it("counts a failed Clanker launch lookup as unread", () => {
    expect(walletCoverage("base", launches(["base"], ["Clanker lookup failed for 0x1: x"]), trace).missing).toEqual(["past launches"]);
  });
  it("never lets an incomplete scan say looks legit, and never raises a score", () => {
    const c: Coverage = { checked: 5, total: 6, missing: ["x"] };
    expect(applyCoverage({ total: 88, verdict: "LOOKS LEGIT" } as Scores, c)).toMatchObject({ total: 69, verdict: "MIXED" });
    expect(applyCoverage({ total: 20, verdict: "LIKELY RUG" } as Scores, c)).toMatchObject({ total: 20, verdict: "LIKELY RUG" });
    expect(applyCoverage({ total: 88, verdict: "LOOKS LEGIT" } as Scores, { ...c, missing: [] }).total).toBe(88);
  });
});

const tok = (contract_address: string, symbol: string, marketCap: number, msg_sender = "0xaaa") =>
  ({ contract_address, symbol, name: symbol, chain_id: 8453, type: "clanker_tax", msg_sender, related: { market: { marketCap } } }) as ClankerToken;

describe("same ticker", () => {
  const self = { address: "0xSELF", symbol: "CRIME", marketCap: 4000 };
  it("matches the exact ticker only, skips itself and duplicates", () => {
    const s = pickTwins(self, [tok("0xself", "CRIME", 1), tok("0x1", "$crime", 5), tok("0x1", "CRIME", 5), tok("0x2", "CRIMEPAD", 9)], [], false);
    expect(s.count).toBe(1);
    expect(s.bigger).toBeUndefined();
  });
  it("points out a much bigger one and the dev's own relaunches", () => {
    const s = pickTwins(self, [tok("0x1", "CRIME", 900_000), tok("0x2", "CRIME", 4000, "0xDEV")], ["0xdev"], true);
    expect(s.bigger?.address).toBe("0x1");
    expect(s.sameDev).toBe(1);
    expect(s.top.map((t) => t.address)).toEqual(["0x1", "0x2"]);
    expect(twinFindings("CRIME", s, (n) => `$${n}`)).toHaveLength(2);
  });
});

it("lists copies with the same name ahead of bigger unrelated coins", () => {
  const copy = { ...tok("0x2", "CRIME", 4000), name: "Crimepad" };
  expect(pickTwins({ address: "0x9", symbol: "CRIME", name: "crimepad" }, [tok("0x1", "CRIME", 20_000), copy], [], false).top[0].address).toBe("0x2");
});

const rep = (p: { total?: number; mc?: number; checked?: number; reds?: string[]; at?: string }) =>
  ({
    stamp: "v13",
    scannedAt: p.at ?? "2026-12-22T10:00:00Z",
    coverage: { checked: p.checked ?? 6, total: 6, missing: (p.checked ?? 6) < 6 ? ["x"] : [] },
    scores: { total: p.total ?? 40 },
    token: { market: { marketCap: p.mc ?? 10_000 } },
    findings: (p.reds ?? []).map((text) => ({ severity: "red", area: "dev", text })),
  }) as unknown as TokenReport;

describe("changes between scans", () => {
  it("reports score, market cap and new flags", () => {
    const c = changes(rep({ total: 40 }), rep({ total: 28, mc: 20_000, reds: ["Dev wallets hold 12%"] })).map((x) => x.text);
    expect(c).toEqual(["Score 40 → 28", "Market cap $10.0K → $20.0K", "New flag: Dev wallets hold 12%"]);
  });
  it("doesn't call the same flag new because its numbers moved", () => {
    expect(changes(rep({ reds: ["0x836b…d13b sent tokens to 33 wallets that then sold $3.8K"] }), rep({ reds: ["0x836b…d13b sent tokens to 95 wallets that then sold $6.9K"] }))).toEqual([]);
  });
  it("never compares against an incomplete scan", () => {
    expect(changes(rep({ total: 63, checked: 3 }), rep({ total: 30 }))).toEqual([]);
  });
  it("keeps a recent fuller scan over a thin refresh, but not an old one", () => {
    const now = Date.parse("2026-12-22T11:00:00Z");
    expect(keepSaved(rep({}), rep({ checked: 3 }), now)).toBe(true);
    expect(keepSaved(rep({ at: "2026-12-20T10:00:00Z" }), rep({ checked: 3 }), now)).toBe(false);
    expect(keepSaved(rep({ checked: 3 }), rep({}), now)).toBe(false);
  });
});
