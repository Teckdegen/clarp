"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import type { Move } from "@/lib/engine/watch";
import { chainByKey, explorerTx } from "@/lib/chains";
import { ago, shortAddr } from "@/lib/format";
import type { TokenReport } from "@/lib/types";
import { money } from "./Uni";

const EVERY_MS = 45_000;

/** The dev's wallets, plus the traders and holder groups tied to them. */
export function watchList(r: TokenReport): Map<string, "Dev" | "Linked wallet"> {
  const out = new Map<string, "Dev" | "Linked wallet">();
  for (const w of r.dev?.wallets ?? []) out.set(w.address.toLowerCase(), "Dev");
  const linked = [...(r.traders?.top ?? []).filter((t) => t.role === "dev" || t.role === "linked").map((t) => t.address), ...(r.holders?.clusters ?? []).flatMap((c) => c.members)];
  for (const a of linked) if (!out.has(a.toLowerCase()) && out.size < 80) out.set(a.toLowerCase(), "Linked wallet");
  return out;
}

export function useSellAlerts(r?: TokenReport) {
  const [on, setOn] = useState(false);
  const [moves, setMoves] = useState<Move[]>([]);
  const [error, setError] = useState<string>();
  const seen = useRef(new Set<string>());
  const who = useMemo(() => (r ? watchList(r) : new Map<string, "Dev" | "Linked wallet">()), [r]);
  const latest = useRef({ r, who });
  latest.current = { r, who };

  useEffect(() => {
    if (!on) return;
    let block: number | undefined;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const title = document.title;
    const tick = async () => {
      const { r: rep, who: list } = latest.current;
      if (!rep) return;
      try {
        const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chain: rep.token.chain, token: rep.token.address, wallets: [...list.keys()], block }) });
        const j = (await res.json()) as { block?: number; moves?: Move[]; error?: string };
        if (stop) return;
        if (!res.ok || !j.block) throw new Error(j.error);
        const first = block === undefined;
        block = j.block;
        setError(undefined);
        // newest first
        const fresh = (j.moves ?? []).filter((m) => !seen.current.has(m.id)).reverse();
        for (const m of fresh) seen.current.add(m.id);
        if (fresh.length && !first) {
          setMoves((cur) => [...fresh, ...cur].slice(0, 20));
          document.title = `🔔 $${rep.token.symbol} ${fresh[0].kind}`;
          ping(rep, fresh[0], list);
        }
      } catch (e) {
        // keep trying from the same block, so nothing gets skipped
        if (!stop) setError((e as Error).message || "Lost the connection, still trying");
      }
      if (!stop) timer = setTimeout(tick, EVERY_MS);
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
      document.title = title;
    };
  }, [on]);

  const toggle = useCallback(() => {
    // ask while the tap is still fresh, browsers ignore it otherwise
    if (!on && typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => undefined);
    setError(undefined);
    setOn((x) => !x);
  }, [on]);

  return { on, toggle, moves, error, who };
}

const label = (m: Move, who: Map<string, string>) => `${who.get(m.wallet) ?? "Wallet"} ${m.kind}`;
const worth = (r: TokenReport, m: Move) => (r.token.market.priceUsd ? money(m.tokens * r.token.market.priceUsd) : `${Math.round(m.tokens).toLocaleString()} tokens`);

function ping(r: TokenReport, m: Move, who: Map<string, string>) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(`${label(m, who)} $${r.token.symbol}`, { body: `About ${worth(r, m)}`, tag: m.id });
  } catch {
    /* phones only allow these from installed apps: the list on the page still updates */
  }
}

export function AlertButton({ on, toggle }: { on: boolean; toggle: () => void }) {
  return (
    <button
      onClick={toggle}
      aria-pressed={on}
      className={`inline-flex h-9 items-center gap-2 rounded-full border px-3.5 font-sans text-[13px] font-medium backdrop-blur-xl transition ${on ? "border-[#1f5bd8] bg-[#1f5bd8] text-white" : "border-white/15 bg-white/[0.06] hover:bg-white/15"}`}
    >
      {on ? <BellRing size={14} /> : <Bell size={14} />} {on ? "Watching" : "Sell alerts"}
    </button>
  );
}

export function AlertFeed({ r, a }: { r: TokenReport; a: ReturnType<typeof useSellAlerts> }) {
  if (!a.on) return null;
  const chain = chainByKey(r.token.chain);
  return (
    <div className="glass mt-6 rounded-2xl px-4 py-3 font-sans text-[13.5px]" aria-live="polite">
      <p className={a.error ? "text-[#f5a623]" : "text-[var(--muted)]"}>{a.error ?? `Watching ${a.who.size} dev and linked wallet${a.who.size === 1 ? "" : "s"}. Keep this tab open.`}</p>
      {a.moves.map((m) => (
        <a key={m.id} href={chain ? explorerTx(chain, m.hash) : undefined} target="_blank" rel="noreferrer" className="mt-2 flex items-center justify-between gap-3 hover:underline">
          <span className="min-w-0 truncate">
            <span className={m.kind === "sold" ? "text-[#ff5f52]" : ""}>{label(m, a.who)}</span> <span className="text-[var(--muted)]">{shortAddr(m.wallet)} · {ago(m.at)}</span>
          </span>
          <span className="shrink-0">{worth(r, m)}</span>
        </a>
      ))}
    </div>
  );
}
