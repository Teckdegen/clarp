import { expect, it, vi } from "vitest";
import type { Chain } from "../chains";

const DEV = "0x00000000000000000000000000000000000000d1";
const DEAD = "0x000000000000000000000000000000000000dead";
const move = (from: string, to: string, tokens: number) => ({ from, to, value: String(BigInt(tokens) * 10n ** 18n), tokenDecimal: "18" });
const txs = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("../sources/history", () => ({ tokenTransfers: async () => txs.list }));

import { devFlows } from "./dev";

it("doesn't count a burn as the dev sending tokens out", async () => {
  txs.list = [move("0xpool", DEV, 100), move(DEV, DEAD, 100)];
  expect((await devFlows({} as Chain, "0xt", [DEV])).soldPercent).toBe(0);
});

it("still counts tokens sent anywhere else", async () => {
  txs.list = [move("0xpool", DEV, 100), move(DEV, DEAD, 50), move(DEV, "0xpool", 50)];
  expect((await devFlows({} as Chain, "0xt", [DEV])).soldPercent).toBe(50);
});
