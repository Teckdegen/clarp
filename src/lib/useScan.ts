"use client";
import { useCallback, useRef, useState } from "react";
import { localLists } from "./store";
import type { ScanEvent } from "./types";

export interface StepState {
  id: string;
  label: string;
  status: "run" | "ok" | "warn" | "fail" | "skip";
  detail?: string;
  log: string[];
}

const CUT_OFF = "The scan got cut off before it finished. Try again in a moment.";
/** the server gives up at 300s; past this, or after this long with no word from it, nothing is coming */
const MAX_MS = 320_000;
const QUIET_MS = 90_000;

/** Runs a streaming scan against the local API and exposes live step state. */
export function useScan<R>(kind: "token" | "wallet") {
  const [steps, setSteps] = useState<StepState[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const abort = useRef<AbortController | null>(null);

  const run = useCallback(
    async (address: string, chain?: string): Promise<R | undefined> => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      setSteps([]);
      setError(undefined);
      setRunning(true);
      let result: R | undefined;
      let told = false;
      let gaveUp = false;
      const giveUp = () => {
        gaveUp = true;
        ctrl.abort();
      };
      const whole = setTimeout(giveUp, MAX_MS);
      let quiet = setTimeout(giveUp, QUIET_MS);
      try {
        const lists = await localLists();
        const res = await fetch(`/api/scan/${kind}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ address, chain, ...lists }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({})))?.error ?? `HTTP ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          clearTimeout(quiet);
          quiet = setTimeout(giveUp, QUIET_MS);
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as ScanEvent;
            if (ev.t === "step") {
              setSteps((prev) => {
                const i = prev.findIndex((s) => s.id === ev.id);
                if (i < 0) return [...prev, { id: ev.id, label: ev.label, status: ev.status, detail: ev.detail, log: ev.detail ? [ev.detail] : [] }];
                const next = [...prev];
                const cur = next[i];
                next[i] = {
                  ...cur,
                  label: ev.label,
                  status: ev.status,
                  detail: ev.detail ?? cur.detail,
                  log: ev.detail && cur.log[cur.log.length - 1] !== ev.detail ? [...cur.log, ev.detail] : cur.log,
                };
                return next;
              });
            } else if (ev.t === "result") {
              result = ev.data as R;
            } else if (ev.t === "error") {
              told = true;
              setError(ev.message);
            }
          }
        }
        // the connection ended without a result: say so instead of spinning forever
        if (!result && !told) setError(CUT_OFF);
      } catch (e) {
        if (gaveUp || e instanceof TypeError) setError(CUT_OFF);
        else if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        clearTimeout(whole);
        clearTimeout(quiet);
        // a newer scan may have replaced this one
        if (abort.current === ctrl) setRunning(false);
      }
      return result;
    },
    [kind],
  );

  return { run, steps, running, error };
}
