import { describe, expect, it } from "vitest";
import type { FundingTrace, TraceNode } from "../types";
import { isPassThrough, mixerSignals, mixerSized } from "./mixer";
import { scoreDev } from "./score";

const node = (p: Partial<TraceNode>): TraceNode => ({ address: "0x" + "1".repeat(40), depth: 0, chain: "ethereum", kind: "eoa", flags: [], isRugger: false, ...p });
const trace = (nodes: TraceNode[]): FundingTrace => ({ root: nodes[0].address, chain: "ethereum", nodes });

describe("mixer detection", () => {
  it("spots fee-shaved mixer notes, ignores round numbers", () => {
    expect(mixerSized(0.0997)).toBe(0.1);
    expect(mixerSized(0.98)).toBe(1);
    expect(mixerSized(1)).toBeUndefined();
    expect(mixerSized(0.5)).toBeUndefined();
  });

  it("flags a hop that is Tornado Cash as high", () => {
    const t = trace([
      node({ depth: 0, fundedBy: "0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936", fundValue: 0.5 }),
      node({ depth: 1, address: "0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936", kind: "mixer", label: "Tornado Cash (1 ETH pool)" }),
    ]);
    const s = mixerSignals(t);
    expect(s[0].level).toBe("high");
    expect(s[0].text).toContain("Tornado Cash");
    t.mixer = s;
    const dev = scoreDev(undefined, undefined, t);
    expect(dev.findings.some((f) => f.severity === "red" && f.text.includes("mixed"))).toBe(true);
  });

  it("flags layering through two throwaway wallets", () => {
    const at = (h: number) => new Date(Date.UTC(2026, 0, 1, h)).toISOString();
    const t = trace([
      node({ depth: 0, fundAt: at(10) }),
      node({ depth: 1, address: "0x" + "2".repeat(40), txCount: 1, fundAt: at(8) }),
      node({ depth: 2, address: "0x" + "3".repeat(40), txCount: 2, fundAt: at(5) }),
      node({ depth: 3, address: "0x" + "4".repeat(40), txCount: 900 }),
    ]);
    expect(isPassThrough(t.nodes[1], t.nodes[0])).toBe(true);
    const s = mixerSignals(t);
    expect(s.some((x) => x.level === "possible" && x.text.includes("2 throwaway wallets"))).toBe(true);
  });

  it("stays quiet on a normal exchange-funded dev", () => {
    const t = trace([node({ depth: 0, fundValue: 0.25 }), node({ depth: 1, address: "0x" + "5".repeat(40), kind: "hub", label: "Coinbase 1" })]);
    expect(mixerSignals(t)).toEqual([]);
  });
});
