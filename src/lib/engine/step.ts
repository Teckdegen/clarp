import type { ScanEvent } from "../types";
import { errMsg } from "../http";

export type Emit = (ev: ScanEvent) => void;

export interface StepCtx {
  emit: Emit;
  errors: { step: string; message: string }[];
}

/**
 * Run one scan step: emits run/ok/fail events and never throws.
 * `fn` may return a detail string via the `done` callback to show next to the step.
 */
export async function step<T>(ctx: StepCtx, id: string, label: string, fn: (done: (detail: string, status?: "ok" | "warn" | "skip") => void) => Promise<T>): Promise<T | undefined> {
  ctx.emit({ t: "step", id, label, status: "run" });
  let detail: string | undefined;
  let status: "ok" | "warn" | "skip" = "ok";
  try {
    const out = await fn((d, s) => {
      detail = d;
      if (s) status = s;
    });
    ctx.emit({ t: "step", id, label, status, detail });
    return out;
  } catch (e) {
    const message = errMsg(e);
    ctx.errors.push({ step: label, message });
    ctx.emit({ t: "step", id, label, status: "fail", detail: message });
    return undefined;
  }
}

export const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export const isAddr = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a);
