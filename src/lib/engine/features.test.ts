import { describe, expect, it } from "vitest";
import type { ExplorerTokenTx } from "../sources/explorer";
import { bagFlag } from "./bags";
import { exitsOf } from "./traders";
import { watchedMoves } from "./watch";

const POOL = "0x498581ff718922c3f8e6a244956af099b2652b2b";
const DEAD = "0x000000000000000000000000000000000000dead";
const infra = (a: string) => a === POOL || a === DEAD || a === "0x000000000004444c5dc75cb358380d2e3de08a90";
const tx = (hash: string, from: string, to: string, n: number): ExplorerTokenTx => ({ hash, blockNumber: "1", timeStamp: "1000", from, to, value: String(BigInt(n) * 10n ** 18n), tokenDecimal: "18", contractAddress: "0xt" });

describe("sell alerts", () => {
  const watched = new Set(["0xdev", "0xalt"]);
  it("sees a sale through a router as a sale", () => {
    expect(watchedMoves([tx("a", "0xdev", "0xrouter", 5), tx("a", "0xrouter", POOL, 5)], watched, infra)).toMatchObject([{ wallet: "0xdev", kind: "sold", tokens: 5 }]);
  });
  it("tells moves and burns from sales", () => {
    expect(watchedMoves([tx("a", "0xdev", "0xsomeone", 1), tx("b", "0xdev", DEAD, 1)], watched, infra).map((m) => m.kind)).toEqual(["moved", "burned"]);
  });
  it("ignores other people, buys and shuffles between the dev's own wallets", () => {
    expect(watchedMoves([tx("a", "0xbob", POOL, 1), tx("b", POOL, "0xdev", 1), tx("c", "0xdev", "0xalt", 1)], watched, infra)).toEqual([]);
  });
});

describe("exit check", () => {
  it("leaves the dev's side out", () => {
    const w = (role: "dev" | "linked" | undefined, buys: number, sells: number) => ({ role, buys, sells });
    expect(exitsOf([w("dev", 1, 1), w("linked", 1, 1), w(undefined, 1, 1), w(undefined, 1, 0), w(undefined, 0, 3)])).toEqual({ buyers: 2, sellers: 1 });
  });
});

describe("bags", () => {
  const ok = { marketCap: 50_000, liquidityUsd: 20_000, warned: false, mine: false };
  it("flags bad devs, dead tokens and warnings, and nothing else", () => {
    expect(bagFlag(ok)).toBeUndefined();
    expect(bagFlag({ ...ok, dev: { launches: 5, analysed: 5, bad: 4 } })).toBe("rugger");
    expect(bagFlag({ ...ok, mine: true, dev: { launches: 5, analysed: 5, bad: 4 } })).toBeUndefined();
    expect(bagFlag({ ...ok, marketCap: 900 })).toBe("dead");
    expect(bagFlag({ ...ok, warned: true })).toBe("warned");
  });
});
