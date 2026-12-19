import { describe, expect, it } from "vitest";
import type { GeckoTrade } from "../sources/market";
import { analyzeFlow, scoreFlow } from "./flow";

let n = 0;
const tr = (wallet: string, kind: "buy" | "sell", usd: number): GeckoTrade => ({ wallet, kind, usd, at: `2026-12-18T10:${String(n % 60).padStart(2, "0")}:00Z`, block: ++n, tx: `0x${n}` });

describe("trading flow", () => {
  it("flags wallets trading the same money back and forth as wash", () => {
    const trades: GeckoTrade[] = [];
    for (const w of ["0xa", "0xb", "0xc", "0xd"]) for (let i = 0; i < 3; i++) trades.push(tr(w, "buy", 100 + i * 37), tr(w, "sell", 98 + i * 35));
    const f = analyzeFlow({ h24: { buys: 12, sells: 12, buyers: 20, sellers: 20, traders: 20, volumeUsd: 2400 } }, trades, { devWallets: [] });
    expect(f.roundTrippers).toBe(4);
    expect(f.roundTripShare).toBeGreaterThan(90);
    const s = scoreFlow(f, 2);
    expect(s.findings.some((x) => x.severity === "red" && /fake/i.test(x.text))).toBe(true);
    expect(s.holderDelta).toBeLessThan(0);
  });

  it("treats many one-way buyers as organic", () => {
    const trades = Array.from({ length: 30 }, (_, i) => tr(`0x${i}`, i % 5 ? "buy" : "sell", 20 + ((i * 53) % 400)));
    const f = analyzeFlow({}, trades, { devWallets: [] });
    expect(f.roundTrippers).toBe(0);
    expect(scoreFlow(f, 500).findings.filter((x) => x.severity === "red")).toHaveLength(0);
  });

  it("catches dev wallets selling in the tape", () => {
    const trades = [tr("0xdev", "sell", 1500), tr("0xx", "buy", 50), tr("0xy", "buy", 60)];
    const f = analyzeFlow({}, trades, { devWallets: ["0xDEV"] });
    expect(f.insiders[0]).toMatchObject({ wallet: "0xdev", role: "dev", sellUsd: 1500 });
    const s = scoreFlow(f, 100);
    expect(s.devDelta).toBe(-20);
    expect(s.findings.some((x) => x.area === "dev" && x.severity === "red")).toBe(true);
  });
});
