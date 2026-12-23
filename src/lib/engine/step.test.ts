import { describe, expect, it } from "vitest";
import type { ScanEvent } from "../types";
import { guarded, step, within } from "./step";

const never = () => new Promise<never>(() => {});

describe("a slow step can't hold a scan up", () => {
  it("gives up at its own limit and reports it", async () => {
    const seen: ScanEvent[] = [];
    const ctx = { emit: (e: ScanEvent) => void seen.push(e), errors: [] as { step: string; message: string }[] };
    expect(await step(ctx, "network", "Funders", never, 10)).toBeUndefined();
    expect(ctx.errors).toHaveLength(1);
    expect(seen.at(-1)).toMatchObject({ id: "network", status: "fail" });
  });
  it("gives up when the whole scan is out of time", async () => {
    const ctx = { emit: () => {}, errors: [], deadline: Date.now() + 10 };
    expect(await step(ctx, "a", "A", never)).toBeUndefined();
    expect(await step(ctx, "b", "B", never)).toBeUndefined();
    expect(ctx.errors).toHaveLength(2);
  });
  it("leaves quick steps alone", async () => {
    expect(await within(Promise.resolve(1), 50)).toBe(1);
  });
  it("ignores progress from a step that already ended", () => {
    const seen: string[] = [];
    const emit = guarded((e) => void (e.t === "step" && seen.push(e.status)));
    for (const status of ["run", "fail", "run"] as const) emit({ t: "step", id: "x", label: "X", status });
    expect(seen).toEqual(["run", "fail"]);
  });
});
