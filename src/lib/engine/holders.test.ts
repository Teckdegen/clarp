import { describe, expect, it } from "vitest";
import { chainByKey } from "../chains";
import { withDevBalances } from "./holders";
import { classifyAddress } from "./trace";

const h = (address: string, percent: number) => ({ address, percent, tags: [] });

describe("dev balances", () => {
  it("adds a dev wallet the holder list left out, in order", () => {
    const r = withDevBalances([h("0xa", 5), h("0xb", 1)], new Map([["0xdev", 1.41]]));
    expect(r.map((x) => [x.address, x.percent])).toEqual([["0xa", 5], ["0xdev", 1.41], ["0xb", 1]]);
  });
  it("lets the chain correct a stale balance", () => {
    expect(withDevBalances([h("0xdev", 4), h("0xb", 1)], new Map([["0xdev", 0.5]])).map((x) => x.percent)).toEqual([1, 0.5]);
  });
  it("doesn't list a dev who holds nothing", () => {
    expect(withDevBalances([h("0xa", 5)], new Map([["0xdev", 0]]))).toHaveLength(1);
  });
});

describe("Relay", () => {
  it.each(["0x4cd00e387622c35bddb9b4c962c136462338bc31", "0xF70da97812CB96acDF810712Aa562db8dfA3dbEF", "0x698dd6c03b50c3d4af12932a0388338bcdd3aaed"])("%s is a bridge, not a shared funder", async (a) => {
    expect((await classifyAddress(chainByKey("base")!, a, { flagged: [], hubs: [] })).kind).toBe("bridge");
  });
});
