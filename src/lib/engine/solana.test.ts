import { describe, expect, it } from "vitest";
import { isSolAddress, solSender } from "../sources/solana";
import type { SolanaWallet } from "../types";
import { classifyLaunch } from "./classify";
import { scoreSolana } from "./solana";

const W = "AoGefnxF5CbZvbd2cvxv4Ex1E5j86dqEjehazRuMcMFe";
const F = "8kYWeZMNabcdefghijkmnopqrstuvwxyz123456789AB";
const wallet = (x: Partial<SolanaWallet>): SolanaWallet => ({ address: W, link: "farcaster", via: "", depth: 0, total: 0, rugged: 0, dead: 0, alive: 0, coins: [], unread: [], isRugger: false, ...x });

describe("solana", () => {
  it("tells Solana addresses from EVM ones", () => {
    expect(isSolAddress(W)).toBe(true);
    expect(isSolAddress("0x07fc830b54d258e34ddebf998f6e9a5857c2258b")).toBe(false);
  });
  it("finds who sent the first SOL, not the wallet's own transfers", () => {
    const ix = (source: string, destination: string) => ({ parsed: { type: "transfer", info: { source, destination, lamports: 2e9 } } });
    expect(solSender({ transaction: { message: { instructions: [ix(W, F), ix(F, W)] } } }, W)).toEqual({ from: F, sol: 2 });
    expect(solSender({ transaction: { message: { instructions: [ix(W, F)] } } }, W)).toBeUndefined();
  });
  it("hits the dev's own wallet harder than someone who sent them money", () => {
    const bad = { total: 10, dead: 9, alive: 1, isRugger: true };
    expect(scoreSolana({ wallets: [wallet(bad)], failed: [] }).devDelta).toBe(-30);
    expect(scoreSolana({ wallets: [wallet({ ...bad, link: "received" })], failed: [] }).devDelta).toBe(-10);
  });
  it("takes nothing off when there's no Solana wallet or no launches", () => {
    expect(scoreSolana({ wallets: [], failed: ["Mayan"] })).toMatchObject({ devDelta: 0, findings: [] });
    expect(scoreSolana({ wallets: [wallet({})], failed: [] }).devDelta).toBe(0);
  });
  it("calls a coin nobody trades dead", () => {
    const now = Date.parse("2026-12-23");
    expect(classifyLaunch({ deployedAt: "2026-06-01", marketCap: 4000, lastTradeAt: "2026-06-02", hasMarket: true }, now).status).toBe("DEAD");
    expect(classifyLaunch({ deployedAt: "2026-06-01", marketCap: 4000, lastTradeAt: "2026-12-22", hasMarket: true }, now).status).toBe("ALIVE");
  });
});
