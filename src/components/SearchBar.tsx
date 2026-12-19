"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, ScanLine, SendHorizontal } from "lucide-react";
import { getHistory, type HistoryEntry } from "@/lib/store";
import { Avatar } from "./Uni";
import { Spinner } from "./ui";

export function SearchBar({ big = false, placeholder, autoFocus = false, onDone }: { big?: boolean; placeholder?: string; autoFocus?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const m = q.trim().match(/0x[0-9a-fA-F]{40}/);
    if (!m) {
      setErr("Paste a Clanker v5 contract address or a dev wallet (a clanker.world link works too).");
      return;
    }
    setErr(undefined);
    setBusy(true);
    try {
      const res = await fetch(`/api/resolve?q=${m[0]}`);
      const r = await res.json();
      if (r.error) throw new Error(r.error);
      router.push(r.kind === "token" ? `/token/${r.chain}/${r.address}` : `/address/${r.chain}/${r.address}`);
      setQ("");
      onDone?.();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full">
      <div className={`flex items-center gap-3 rounded-full bg-black/40 backdrop-blur-xl ring-1 ring-[var(--line)] focus-within:ring-white/25 ${big ? "h-[60px] pl-6 pr-2.5" : "h-11 pl-4 pr-1.5"}`}>
        <ScanLine size={big ? 18 : 15} className="shrink-0 text-white/45" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder ?? "Paste a Clanker v5 CA or a dev wallet"}
          className={`min-w-0 flex-1 bg-transparent font-sans font-medium tracking-tight text-white outline-none placeholder:text-white/40 ${big ? "text-[15px]" : "text-[14px]"}`}
          spellCheck={false}
          autoComplete="off"
          autoFocus={autoFocus}
        />
        <button
          type="submit"
          disabled={busy}
          aria-label="Scan"
          className={`flex shrink-0 items-center justify-center rounded-full bg-white text-[#131313] transition hover:brightness-110 disabled:opacity-70 ${big ? "h-10 w-10" : "h-8 w-8"}`}
        >
          {busy ? <Spinner size={14} /> : <ArrowUp size={big ? 18 : 15} strokeWidth={2.4} />}
        </button>
      </div>
      {err && <p className="mt-3 px-2 text-center font-sans text-[13.5px] text-[#ff5f52]">{err}</p>}
    </form>
  );
}

/** Home: one glass box, paste or type, send. Recent scans sit underneath as chips. */
export function GlassSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [recent, setRecent] = useState<HistoryEntry[]>([]);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    getHistory().then((h) => setRecent(h.filter((x) => x.kind === "token").slice(0, 8)));
  }, []);

  async function go(raw: string) {
    const m = raw.trim().match(/0x[0-9a-fA-F]{40}/);
    if (!m) {
      setErr(raw.trim() ? "Not an address" : undefined);
      box.current?.focus();
      return;
    }
    setErr(undefined);
    setBusy(true);
    try {
      const res = await fetch(`/api/resolve?q=${m[0]}`);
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
          placeholder="Paste a token or dev wallet …"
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
      {recent.length > 0 && (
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
