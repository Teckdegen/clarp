"use client";
import Link from "next/link";
import type { Coverage, SameTicker, TokenReport } from "@/lib/types";
import { ago, shortAddr } from "@/lib/format";
import { Avatar, money } from "./Uni";

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Says plainly when some checks couldn't be read, so nobody trusts a thin score. */
export function IncompleteNote({ c, running, onRetry }: { c?: Coverage; running: boolean; onRetry: () => void }) {
  if (!c?.missing.length) return null;
  return (
    <div className="glass flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 font-sans text-[13.5px]">
      <p className="min-w-0 flex-1 basis-[260px] leading-snug">
        <span className="font-medium text-[#f5a623]">Incomplete scan.</span>{" "}
        <span className="text-[var(--muted)]">Couldn&apos;t read {list(c.missing)}, so the real score could be lower.</span>
      </p>
      <button onClick={onRetry} disabled={running} className="h-8 shrink-0 rounded-full bg-[#1f5bd8] px-4 text-[13px] font-medium transition hover:brightness-110 disabled:opacity-50">
        {running ? "Scanning…" : "Try again"}
      </button>
    </div>
  );
}

const TONE = { red: "bg-[#ff5f52]", green: "bg-[#40b66b]", plain: "bg-white/50" };

export function SinceLast({ since }: { since: TokenReport["since"] }) {
  if (!since?.changes.length) return null;
  return (
    <section>
      <h2 className="font-sans text-[20px] font-medium tracking-[-0.02em]">
        Since your last scan <span className="text-[13px] font-normal tracking-normal text-[var(--muted)]">{ago(since.at)}</span>
      </h2>
      <ul className="mt-3 gap-8 sm:columns-2">
        {since.changes.map((c) => (
          <li key={c.text} className="mb-2.5 flex break-inside-avoid gap-2.5 font-sans text-[13px] leading-snug">
            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${TONE[c.tone]}`} />
            <span className="min-w-0 break-words">{c.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SameTickerList({ s, symbol }: { s?: SameTicker; symbol: string }) {
  if (!s?.count) return null;
  return (
    <section>
      <h2 className="font-sans text-[20px] font-medium tracking-[-0.02em]">Other ${symbol.replace(/^\$+/, "")} tokens</h2>
      <p className="mt-1 font-sans text-[13px] text-[var(--muted)]">
        {s.count}
        {s.capped ? "+" : ""} more on Clanker with this ticker. Check the address before you buy.
      </p>
      <div className="mt-3 grid gap-x-8 sm:grid-cols-2">
        {s.top.map((t) => {
          const row = (
            <>
              <Avatar src={t.image} name={t.symbol} seed={t.address} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{t.name}</span>
                <span className="block text-[12px] text-[var(--muted)]">
                  {shortAddr(t.address)} · {ago(t.deployedAt)}
                  {t.sameDev && <span className="text-[#ff5f52]"> · same dev</span>}
                </span>
              </span>
              <span className="shrink-0 text-[13.5px]">{money(t.marketCap)}</span>
            </>
          );
          const cls = "flex min-w-0 items-center gap-3 border-b line py-2.5 font-sans transition hover:bg-white/[0.04]";
          return t.v5 && t.chain ? (
            <Link key={t.address} href={`/token/${t.chain}/${t.address}`} className={cls}>
              {row}
            </Link>
          ) : (
            <a key={t.address} href={`https://www.clanker.world/clanker/${t.address}`} target="_blank" rel="noreferrer" className={cls}>
              {row}
            </a>
          );
        })}
      </div>
    </section>
  );
}
