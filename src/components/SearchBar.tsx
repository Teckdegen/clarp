"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";
import { ago, shortAddr } from "@/lib/format";
import { parseQuery, type SearchHit } from "@/lib/query";
import { isOfficial } from "@/lib/official";
import { getHistory, type HistoryEntry } from "@/lib/store";
import { OfficialCheck } from "./Official";
import { Avatar, money } from "./Uni";
import { Spinner } from "./ui";

/** One glass box: paste an address or link, or type a ticker and pick. Recent scans sit underneath. */
export function GlassSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [recent, setRecent] = useState<HistoryEntry[]>([]);
  const [hits, setHits] = useState<{ q: string; tokens: SearchHit[] }>();
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    getHistory().then((h) => setRecent(h.filter((x) => x.kind === "token").slice(0, 8)));
  }, []);

  const parsed = parseQuery(q);
  const ticker = parsed.kind === "ticker" ? parsed.text : "";
  const shown = ticker && hits?.q === ticker ? hits.tokens : undefined;

  // tickers: look them up while typing
  useEffect(() => {
    if (!ticker) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await (await fetch(`/api/search?q=${encodeURIComponent(ticker)}`, { signal: ctrl.signal })).json();
        if (r.error) throw new Error(r.error);
        // our own token goes first when it matches, so a copy is never on top of it
        const tokens: SearchHit[] = r.tokens;
        setHits({ q: ticker, tokens: [...tokens].sort((a, b) => Number(isOfficial(b.chain, b.address)) - Number(isOfficial(a.chain, a.address))) });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setErr((e as Error).message);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [ticker]);

  async function go(raw: string) {
    const p = parseQuery(raw);
    if (p.kind === "ticker") {
      // never guess between tokens that share a ticker
      const exact = shown?.filter((t) => t.exact) ?? [];
      if (exact.length === 1) router.push(`/token/${exact[0].chain}/${exact[0].address}`);
      else if (shown?.length) setErr("Pick one below");
      return;
    }
    if (p.kind === "none") {
      setErr(raw.trim() ? "Not an address or ticker" : undefined);
      box.current?.focus();
      return;
    }
    setErr(undefined);
    setBusy(true);
    try {
      const res = await fetch(`/api/resolve?q=${encodeURIComponent(p.kind === "pool" ? `dexscreener.com/${p.chain}/${p.id}` : p.address)}`);
      const r = await res.json();
      if (r.error) throw new Error(r.error);
      router.push(r.kind === "token" ? `/token/${r.chain}/${r.address}` : `/address/${r.chain}/${r.address}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(q);
        }}
        className="relative overflow-hidden rounded-[30px] border border-white/15 bg-black/55 p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,.8),inset_0_1px_0_rgba(255,255,255,.12)] backdrop-blur-2xl sm:p-6"
      >
        <textarea
          ref={box}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setErr(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              go(q);
            }
          }}
          rows={2}
          placeholder="Token, $ticker or dev wallet …"
          spellCheck={false}
          autoFocus
          className="block w-full resize-none bg-transparent font-sans text-[17px] leading-snug text-white outline-none placeholder:text-white/80 sm:text-[20px]"
        />
        <div className="mt-6 flex items-center justify-end">
          <div className="flex items-center gap-3">
            {err && <span className="font-sans text-[12.5px] text-[#ff8a80]">{err}</span>}
            <button
              type="submit"
              disabled={busy}
              aria-label="Scan"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1f5bd8] text-white shadow-[0_8px_24px_-6px_rgba(31,91,216,.8)] transition hover:bg-[#2a68e8] disabled:opacity-70"
            >
              {busy ? <Spinner size={16} /> : <SendHorizontal size={20} />}
            </button>
          </div>
        </div>
      </form>
      {ticker && (
        <div className="mt-3 overflow-hidden rounded-[22px] border border-white/15 bg-[#0b0d12]/90 p-1.5 text-left backdrop-blur-2xl">
          {!shown ? (
            <div className="flex items-center gap-2.5 px-3 py-3 font-sans text-[13.5px] text-white/70">
              {!err && <Spinner size={13} />} {err ? "No results" : "Searching…"}
            </div>
          ) : !shown.length ? (
            <div className="px-3 py-3 font-sans text-[13.5px] text-white/70">No Clanker v5 token found for &quot;{ticker}&quot;</div>
          ) : (
            shown.map((t) => (
              <button key={t.address} onClick={() => router.push(`/token/${t.chain}/${t.address}`)} className="flex w-full min-w-0 items-center gap-3 rounded-2xl px-3 py-2 text-left font-sans transition hover:bg-white/[0.08]">
                <Avatar src={t.image} name={t.symbol} seed={t.address} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">
                    {t.name} <span className="font-normal text-white/60">${t.symbol.replace(/^\$+/, "")}</span>
                    {isOfficial(t.chain, t.address) && <OfficialCheck size={15} className="ml-1 align-[-2px]" />}
                  </span>
                  <span className="block text-[12px] text-white/60">
                    {shortAddr(t.address)} · {ago(t.deployedAt)}
                  </span>
                </span>
                <span className="shrink-0 text-[13.5px]">{money(t.marketCap)}</span>
              </button>
            ))
          )}
        </div>
      )}
      {!ticker && recent.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2 px-2">
          <span className="mr-1 font-sans text-[13px] text-white/80">Recent</span>
          {recent.map((r) => (
            <button
              key={r.address}
              onClick={() => router.push(`/token/${r.chain}/${r.address}`)}
              title={`${r.name ?? ""} ${r.symbol ? `$${r.symbol}` : r.address}`.trim()}
              aria-label={`Open ${r.symbol ? `$${r.symbol}` : r.address}`}
              className="flex rounded-full ring-1 ring-white/15 transition hover:-translate-y-0.5 hover:ring-white/50"
            >
              <Avatar src={r.image} name={r.symbol || r.name || r.address} seed={r.address} size={34} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
