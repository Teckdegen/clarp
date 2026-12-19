import { describe, expect, it } from "vitest";
import { scoreNetworks } from "./network";
import type { FunderNetwork } from "../types";

const net = (p: Partial<FunderNetwork>): FunderNetwork => ({
  funder: "0xf", chain: "base", depth: 1, totalFunded: 5, checked: 5, wallets: [], ruggers: 0, holders: 0, holdersPercent: 0, snipers: 0, ...p,
});

describe("scoreNetworks", () => {
  it("is neutral-positive when the funder's other wallets are clean", () => {
    const r = scoreNetworks([net({})]);
    expect(r.devDelta).toBe(0);
    expect(r.holderDelta).toBe(0);
    expect(r.findings[0].severity).toBe("green");
  });
  it("punishes a funder that also funded ruggers, holders and snipers", () => {
    const r = scoreNetworks([net({ ruggers: 2, holders: 3, holdersPercent: 12, snipers: 1 })]);
    expect(r.devDelta).toBe(-20);
    expect(r.holderDelta).toBe(-35);
    expect(r.findings.filter((f) => f.severity === "red")).toHaveLength(3);
  });
  it("weighs a deeper hop less", () => {
    expect(scoreNetworks([net({ depth: 2, ruggers: 1 })]).devDelta).toBe(-10);
  });
});
