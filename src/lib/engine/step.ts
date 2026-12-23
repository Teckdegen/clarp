import type { ScanEvent } from "../types";
import { errMsg } from "../http";

export type Emit = (ev: ScanEvent) => void;

export interface StepCtx {
  emit: Emit;
  errors: { step: string; message: string }[];
  /** when the whole scan has to be done: a slow step gives up so the rest still gets shown */
  deadline?: number;
}

/** Comfortably inside the 300s a scan route may run. */
export const SCAN_BUDGET_MS = 230_000;

/** Reject if `job` takes longer than `ms`. The job itself is left to finish on its own. */
export function within<T>(job: Promise<T>, ms: number, message = "took too long, skipped"): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([job, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error(message)), Math.max(0, ms))))]).finally(() => clearTimeout(timer));
}

/** Drops progress from a step that already ended, so a skipped one can't flip back to running. */
export function guarded(emit: Emit): Emit {
  const ended = new Set<string>();
  return (ev) => {
    if (ev.t === "step") {
      if (ended.has(ev.id)) return;
      if (ev.status !== "run") ended.add(ev.id);
    }
    emit(ev);
  };
}

/**
 * Run one scan step: emits run/ok/fail events and never throws.
 * `fn` may return a detail string via the `done` callback to show next to the step.
 */
export async function step<T>(ctx: StepCtx, id: string, label: string, fn: (done: (detail: string, status?: "ok" | "warn" | "skip") => void) => Promise<T>, maxMs = Infinity): Promise<T | undefined> {
  ctx.emit({ t: "step", id, label, status: "run" });
  let detail: string | undefined;
  let status: "ok" | "warn" | "skip" = "ok";
  try {
    const job = fn((d, s) => {
      detail = d;
      if (s) status = s;
    });
    const ms = Math.min(maxMs, ctx.deadline === undefined ? Infinity : ctx.deadline - Date.now());
    const out = await (isFinite(ms) ? within(job, ms) : job);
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
