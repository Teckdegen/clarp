import { describe, expect, it } from "vitest";
import { parseQuery } from "./query";

const A = "0xe103f172387c19f515e605d4fb64da1dbe0dcccc";
const POOL = "0x6cbb18c621cf4c0c1023eb4124fc2180adcf0824eeaf3ad827942e320c22a5bd";

describe("parseQuery", () => {
  it("finds the address in plain text and links", () => {
    for (const q of [A, `  ${A} `, `https://www.clanker.world/clanker/${A}`, `https://basescan.org/token/${A}#code`, `https://dexscreener.com/base/${A}`]) expect(parseQuery(q)).toEqual({ kind: "address", address: A });
  });
  it("reads a DexScreener pool link as a pool, not a chopped address", () => {
    expect(parseQuery(`https://dexscreener.com/base/${POOL}`)).toEqual({ kind: "pool", chain: "base", id: POOL });
  });
  it("reads tickers with or without the $", () => {
    expect(parseQuery("$CRIME")).toEqual({ kind: "ticker", text: "CRIME" });
    expect(parseQuery("clanker wrapped")).toEqual({ kind: "ticker", text: "clanker wrapped" });
  });
  it("rejects half addresses, other links and single letters", () => {
    for (const q of ["", "a", "0x1234", A + "ab", "https://example.com/x"]) expect(parseQuery(q)).toEqual({ kind: "none" });
  });
});
