import { describe, expect, it } from "vitest";
import type { ExplorerTokenTx } from "../sources/explorer";
import { collapseRouters } from "./swaps";
import { computePnl, insiderProfitOf, priceLookup } from "./traders";

const POOL = "0x000000000004444c5dc75cb358380d2e3de08a90";
const isInfra = (a: string) => a === POOL;
const tx = (hash: string, from: string, to: string, tokens: number, at: number): ExplorerTokenTx => ({
  hash,
  blockNumber: String(at),
  timeStamp: String(at),
  from,
  to,
  value: String(BigInt(Math.round(tokens)) * 10n ** 18n),
  tokenDecimal: "18",
  contractAddress: "0xtoken",
});

describe("price lookup", () => {
  const p = priceLookup([[1000, 1], [1060, 2]], [[0, 5]]);
  it("uses the nearest minute candle", () => expect(p(1050)).toBe(2));
  it("falls back to the hour candle when no minute is close", () => expect(p(2000)).toBe(5));
});

describe("trader pnl", () => {
  it("prices buys and sells and values what is still held", () => {
    const t = [tx("a", POOL, "0xw", 100, 1000), tx("b", "0xw", POOL, 50, 1060)];
    const { wallets, swaps } = computePnl(t, priceLookup([[1000, 1], [1060, 3]], []), { isInfra, dev: new Set(), priceNow: 2 });
    const w = wallets.find((x) => x.address === "0xw");
    expect(swaps).toBe(2);
    expect(w).toMatchObject({ buyUsd: 100, sellUsd: 150, holdTokens: 50, holdUsd: 100, pnlUsd: 150 });
  });

  it("credits the real buyer behind an aggregator", () => {
    const raw = [tx("a", POOL, "0xagg", 100, 1000), tx("a", "0xagg", "0xuser", 100, 1000)];
    const t = collapseRouters(raw, isInfra);
    expect(t).toHaveLength(1);
    const { wallets } = computePnl(t, () => 1, { isInfra, dev: new Set(), priceNow: 1 });
    expect(wallets.find((x) => x.address === "0xuser")?.buys).toBe(1);
    expect(wallets.find((x) => x.address === "0xagg")).toBeUndefined();
  });

  it("tracks tokens that arrive by plain transfer", () => {
    const t = [tx("a", POOL, "0xsrc", 300, 1000), tx("b", "0xsrc", "0xr1", 100, 1010), tx("c", "0xr1", POOL, 100, 1020)];
    const { wallets } = computePnl(t, () => 1, { isInfra, dev: new Set(), priceNow: 1 });
    const r1 = wallets.find((x) => x.address === "0xr1");
    expect(r1).toMatchObject({ receivedTokens: 100, receivedFrom: "0xsrc", buys: 0, sells: 1, pnlUsd: 0 });
  });

  it("prices the launch buy at what the dev paid, not the pumped first candle", () => {
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", POOL, 100, 1060)];
    const { wallets } = computePnl(t, () => 10, { isInfra, dev: new Set(["0xdev"]), priceNow: 10, launchBuy: { wallet: "0xdev", usd: 50 } });
    expect(wallets.find((x) => x.address === "0xdev")).toMatchObject({ buyUsd: 50, sellUsd: 1000, pnlUsd: 950 });
  });

  it("doesn't count a burn as a sale", () => {
    const dead = "0x000000000000000000000000000000000000dead";
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", dead, 100, 1060)];
    const { wallets, devTrades } = computePnl(t, () => 5, { isInfra: (a) => isInfra(a) || a === dead, dev: new Set(["0xdev"]), priceNow: 5 });
    expect(wallets.find((x) => x.address === "0xdev")).toMatchObject({ sells: 0, pnlUsd: 0 });
    expect(devTrades).toHaveLength(1);
    expect(devTrades[0].tokens).toBeGreaterThan(0);
    expect(devTrades[0].hash).toBeTruthy();
  });

  it("doesn't call moving tokens to another wallet a loss, and keeps their cost for whoever sells", () => {
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", "0xalt", 100, 1010), tx("c", "0xalt", POOL, 100, 1060)];
    const { wallets } = computePnl(t, priceLookup([[1000, 1], [1060, 3]], []), { isInfra, dev: new Set(["0xdev"]), priceNow: 3 });
    expect(wallets.find((x) => x.address === "0xdev")?.pnlUsd).toBe(0);
    expect(wallets.find((x) => x.address === "0xalt")?.pnlUsd).toBe(200);
  });

  it("counts the dev's profit from selling even when the bag they kept is down", () => {
    // buys 100 at $10, sells 20 at $30 (+$400), the other 80 fall to $1 (-$720 on paper)
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", POOL, 20, 1060)];
    const { wallets } = computePnl(t, priceLookup([[1000, 10], [1060, 30]], []), { isInfra, dev: new Set(["0xdev"]), priceNow: 1 });
    expect(wallets.find((x) => x.address === "0xdev")).toMatchObject({ realizedUsd: 400, pnlUsd: -320 });
    expect(insiderProfitOf(wallets)).toBe(400);
  });

  it("doesn't call a sale at a loss profit", () => {
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", POOL, 100, 1060)];
    const { wallets } = computePnl(t, priceLookup([[1000, 10], [1060, 2]], []), { isInfra, dev: new Set(["0xdev"]), priceNow: 2 });
    expect(insiderProfitOf(wallets)).toBe(0);
  });
});
