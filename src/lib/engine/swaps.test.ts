import { describe, expect, it } from "vitest";
import type { ExplorerTokenTx } from "../sources/explorer";
import { collapseRouters } from "./swaps";

const isInfra = (a: string) => a === "pool" || /^0x0+/.test(a);
const tx = (hash: string, from: string, to: string, value: number) => ({ hash, from, to, value: String(value) }) as ExplorerTokenTx;
const left = (t: ExplorerTokenTx[]) => t.map((x) => [x.from, x.to, Number(x.value)]);

describe("collapseRouters", () => {
  it("sees a buy through two routers as one buy by the wallet", () => {
    const out = collapseRouters([tx("a", "pool", "r1", 100), tx("a", "r1", "r2", 100), tx("a", "r2", "alice", 100)], isInfra);
    expect(out).toHaveLength(1);
    expect(isInfra(out[0].from)).toBe(true);
    expect(out[0].to).toBe("alice");
  });
  it("sees a sell through two routers as one sell", () => {
    const out = collapseRouters([tx("a", "alice", "r2", 100), tx("a", "r2", "r1", 100), tx("a", "r1", "pool", 100)], isInfra);
    expect(out).toHaveLength(1);
    expect(out[0].from).toBe("alice");
    expect(isInfra(out[0].to)).toBe(true);
  });
  it("leaves a real airdrop alone, even through a multi-send contract", () => {
    const drop = [tx("a", "dev", "sender", 100), tx("a", "sender", "w1", 50), tx("a", "sender", "w2", 50), tx("b", "dev", "w3", 10)];
    expect(left(collapseRouters(drop, isInfra))).toEqual(left(drop));
  });
  it("keeps a wallet that buys and only forwards part of it", () => {
    const t = [tx("a", "pool", "dev", 100), tx("a", "dev", "friend", 40)];
    expect(left(collapseRouters(t, isInfra))).toEqual(left(t));
  });
});
