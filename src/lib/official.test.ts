import { describe, expect, it } from "vitest";
import { OFFICIAL, isCopycat, isLive, isOfficial } from "./official";

const real = "0xAbcdef0123456789abcdef0123456789abcdcccc";
const other = "0x111111111111111111111111111111111111111";
const live = { chain: "base", symbol: "CLARP", address: real };
const off = { ...live, address: "" };

describe("official token", () => {
  it("matches only our exact contract on our chain, any letter case", () => {
    expect(isOfficial("base", real.toLowerCase(), live)).toBe(true);
    expect(isOfficial("base", other, live)).toBe(false);
    expect(isOfficial("ethereum", real, live)).toBe(false);
  });
  it("catches copies of the ticker or name", () => {
    for (const t of [{ symbol: "CLARP" }, { symbol: "$clarp" }, { symbol: "ＣＬＡＲＰ" }, { symbol: "XYZ", name: "Clarp" }]) expect(isCopycat({ chain: "base", address: other, ...t }, live)).toBe(true);
    expect(isCopycat({ chain: "ethereum", address: real, symbol: "CLARP" }, live)).toBe(true);
    expect(isCopycat({ chain: "base", address: other, symbol: "CLAMP" }, live)).toBe(false);
    expect(isCopycat({ chain: "base", address: real, symbol: "CLARP" }, live)).toBe(false);
  });
  it("stays silent until the address is filled in", () => {
    expect(isLive(off)).toBe(false);
    expect(isOfficial("base", "", off)).toBe(false);
    expect(isCopycat({ chain: "base", address: other, symbol: "CLARP" }, off)).toBe(false);
  });
  it("ships either empty or with a real address", () => {
    expect(OFFICIAL.address === "" || isLive()).toBe(true);
  });
});
