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
              setError(ev.message);
            }
          }
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        setRunning(false);
      }
      return result;
    },
    [kind],
  );

  return { run, steps, running, error };
}
