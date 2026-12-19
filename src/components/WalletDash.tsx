"use client";
// Overview cards for a dev wallet, in the same light dashboard style as the token page.
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Chip, PillToggle, money } from "@/components/Dashboard";
import { shortAddr } from "@/lib/format";
import type { Launch, LaunchStatus, WalletReport } from "@/lib/types";

const COLOR: Record<LaunchStatus, string> = {
  ALIVE: "#40b66b",
  TOO_NEW: "#6b6b6b",
  UNKNOWN: "#333333",
  DEAD: "#7a2e29",
  RUGGED: "#ff5f52",
};
const NAME: Record<LaunchStatus, string> = { ALIVE: "Alive", TOO_NEW: "Too new", UNKNOWN: "Unknown", DEAD: "Dead", RUGGED: "Rugged" };

// ------------------------------------------------------------------ outcome ring

export function OutcomesCard({ r }: { r: WalletReport }) {
  const l = r.launches;
  const unknown = l ? Math.max(0, l.total - l.alive - l.rugged - l.dead - l.tooNew) : 0;
  const parts: { k: LaunchStatus; v: number }[] = l
    ? [
        { k: "RUGGED", v: l.rugged },
        { k: "DEAD", v: l.dead },
        { k: "ALIVE", v: l.alive },
        { k: "TOO_NEW", v: l.tooNew },
        { k: "UNKNOWN", v: unknown },
      ]
    : [];
  const total = parts.reduce((a, b) => a + b.v, 0);
  const R = 80;
  const len = 2 * Math.PI * R;
  let acc = 0;
  const bad = l ? l.rugged + l.dead : 0;
  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex items-center justify-between">
        <span className="font-sans text-[15px] font-medium tracking-tight">Launch outcomes</span>
        {l && <span className="font-sans text-[12.5px] text-[var(--muted)]">{l.chainsChecked.length} chains checked</span>}
      </div>
      {total ? (
        <>
          <div className="relative mx-auto mt-4 aspect-square w-full max-w-[180px]">
            <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90">
              <circle cx="100" cy="100" r={R} fill="none" stroke="rgba(22,24,48,.05)" strokeWidth="18" />
              {parts.map((p) => {
                if (!p.v) return null;
                const seg = (p.v / total) * len;
                const gap = parts.filter((x) => x.v).length > 1 ? 4 : 0;
                const el = (
                  <circle
                    key={p.k}
                    cx="100"
                    cy="100"
                    r={R}
                    fill="none"
                    stroke={COLOR[p.k]}
                    strokeWidth="18"
                    strokeDasharray={`${Math.max(1, seg - gap)} ${len}`}
                    strokeDashoffset={-acc}
                  />
                );
                acc += seg;
                return el;
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`font-sans text-[40px] font-normal leading-none tracking-[-0.05em] ${bad ? "text-[#ff5f52]" : ""}`}>{bad}</span>
              <span className="mt-1 font-sans text-[13px] font-medium">rugged or dead</span>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2">
            {parts
              .filter((p) => p.v)
              .map((p) => (
                <div key={p.k} className="flex items-center justify-between rounded-2xl bg-[var(--panel-2)] px-3 py-2 font-sans text-[13px]">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR[p.k] }} />
                    {NAME[p.k]}
                  </span>
                  <span className="font-medium">{p.v}</span>
                </div>
              ))}
          </div>
        </>
      ) : (
        <div className="mt-6 flex h-[200px] items-center justify-center rounded-3xl bg-[var(--panel-2)] font-sans text-[14px] text-[var(--muted)]">No launches found from this wallet</div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ launch peaks chart

export function LaunchChart({ r }: { r: WalletReport }) {
  const [metric, setMetric] = useState<"ath" | "now">("ath");
  const [hover, setHover] = useState<number | null>(null);
  const list = [...(r.launches?.launches ?? [])]
    .filter((x) => x.deployedAt)
    .sort((a, b) => +new Date(a.deployedAt!) - +new Date(b.deployedAt!))
    .slice(-40);
  const val = (x: Launch) => (metric === "ath" ? x.athMarketCap ?? x.marketCap ?? 0 : x.marketCap ?? 0);
  const max = Math.max(1, ...list.map(val));
  const h = hover !== null ? list[hover] : undefined;
  const peakSum = list.reduce((a, x) => a + (x.athMarketCap ?? 0), 0);
  const nowSum = list.reduce((a, x) => a + (x.marketCap ?? 0), 0);
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 font-sans text-[12.5px] text-[var(--muted)]">
            Every launch, oldest to newest
            {peakSum > 0 && (
              <Chip tone={nowSum / peakSum < 0.2 ? "coral" : "violet"}>
                {Math.round((1 - nowSum / peakSum) * 100)}% off peaks
              </Chip>
            )}
          </div>
          <div className="mt-2 font-sans text-[34px] font-medium leading-none tracking-[-0.03em] sm:text-[40px]">{money(h ? val(h) : metric === "ath" ? peakSum : nowSum)}</div>
          <div className="mt-2 font-sans text-[12.5px] text-[var(--muted)]">
            {h ? `${h.name ?? shortAddr(h.address)} · ${NAME[h.status]}${h.reason ? ` · ${h.reason}` : ""}` : metric === "ath" ? "combined peak market cap" : "combined market cap today"}
          </div>
        </div>
        <PillToggle<"ath" | "now">
          value={metric}
          onChange={setMetric}
          options={[
            { id: "ath", label: "Peak" },
            { id: "now", label: "Today" },
          ]}
        />
      </div>
      {list.length ? (
        <>
          <div className="mt-6 flex h-[220px] items-end gap-[3px] sm:gap-1.5" onMouseLeave={() => setHover(null)}>
            {list.map((x, i) => (
              <Link
                key={x.address + x.chain}
                href={`/token/${x.chain}/${x.address}`}
                onMouseEnter={() => setHover(i)}
                className="group relative flex h-full max-w-[46px] flex-1 items-end"
                title={x.name}
              >
                <div
                  className="w-full rounded-t-[8px] rounded-b-[3px] transition"
                  style={{
                    height: `${Math.max(3, (val(x) / max) * 100)}%`,
                    background: COLOR[x.status],
                    opacity: hover === null || hover === i ? 1 : 0.35,
                  }}
                />
              </Link>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 font-sans text-[12.5px] text-[var(--muted)]">
            {(["ALIVE", "TOO_NEW", "DEAD", "RUGGED"] as LaunchStatus[]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR[k] }} />
                {NAME[k].toLowerCase()}
              </span>
            ))}
            <span>click a bar to scan that token</span>
          </div>
        </>
      ) : (
        <div className="mt-6 flex h-[200px] items-center justify-center rounded-3xl bg-[var(--panel-2)] font-sans text-[14px] text-[var(--muted)]">No dated launches to chart</div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ funding trail steps

export function TrailCard({ r, onJump }: { r: WalletReport; onJump: () => void }) {
  const nodes = r.trace?.nodes ?? [];
  return (
    <div className="panel p-6 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-sans text-[22px] font-medium tracking-tight">Who funded it</div>
          <div className="mt-0.5 font-sans text-[13px] text-[var(--muted)]">{nodes.length > 1 ? `${nodes.length - 1} hops back` : "No funder found"}</div>
        </div>
        <button onClick={onJump} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-1 ring-[var(--line)] transition hover:ring-[#ffffff]/40">
          <ArrowUpRight size={17} />
        </button>
      </div>
      <ol className="mt-5 space-y-0">
        {nodes.slice(0, 5).map((n, i) => {
          const bad = n.isRugger || n.kind === "mixer" || n.flags.length > 0;
          return (
            <li key={n.address + i} className="relative flex gap-3 pb-4 last:pb-0">
              {i < Math.min(nodes.length, 5) - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-24px)] w-px bg-[var(--line)]" />}
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-sans text-[12px] font-semibold text-white"
                style={{ background: bad ? "#ff5f52" : i === 0 ? "#3a3a3a" : "#2a2a2a" }}
              >
                {i === 0 ? "Dv" : i}
              </span>
              <div className="min-w-0 pt-1 font-sans text-[13.5px]">
                <Link href={`/address/${n.chain}/${n.address}`} className="mono text-[12.5px] hover:text-[#ffffff]">
                  {shortAddr(n.address)}
                </Link>
                <span className="ml-2 text-[var(--muted)]">{n.label ?? (i === 0 ? "this wallet" : n.kind)}</span>
                {(n.isRugger || n.flags.length > 0) && <div className="mt-0.5 text-[12.5px] text-[#ff5f52]">{n.isRugger ? "rugger" : n.flags.join(", ")}</div>}
                {n.fundValue !== undefined && i < nodes.length - 1 && <div className="mt-0.5 text-[12px] text-[var(--muted)]">sent {n.fundValue.toFixed(3)} to the wallet above</div>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ------------------------------------------------------------------ recent launches table

export function RecentLaunches({ r, onJump }: { r: WalletReport; onJump: () => void }) {
  const list = [...(r.launches?.launches ?? [])].sort((a, b) => +new Date(b.deployedAt ?? 0) - +new Date(a.deployedAt ?? 0)).slice(0, 8);
  if (!list.length) return null;
  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between p-6 pb-4 sm:p-7 sm:pb-4">
        <div>
          <div className="font-sans text-[22px] font-medium tracking-tight">Latest launches</div>
          <div className="mt-0.5 font-sans text-[13px] text-[var(--muted)]">{r.launches?.total} in total</div>
        </div>
        <button onClick={onJump} className="flex h-10 w-10 items-center justify-center rounded-full ring-1 ring-[var(--line)] transition hover:ring-[#ffffff]/40">
          <ArrowUpRight size={17} />
        </button>
      </div>
      <table className="w-full font-sans text-[13.5px]">
        <thead>
          <tr className="text-left text-[12px] text-[var(--muted)]">
            <th className="px-6 pb-2 font-normal sm:px-7">Token</th>
            <th className="pb-2 text-right font-normal">Peak</th>
            <th className="hidden pb-2 text-right font-normal sm:table-cell">Now</th>
            <th className="px-6 pb-2 text-right font-normal sm:px-7">Status</th>
          </tr>
        </thead>
        <tbody>
          {list.map((x) => (
            <tr key={x.address + x.chain} className="border-t line">
              <td className="max-w-[180px] truncate px-6 py-2.5 sm:px-7">
                <Link href={`/token/${x.chain}/${x.address}`} className="hover:text-[#ffffff]">
                  {x.name ?? shortAddr(x.address)}
                </Link>
                {x.symbol && <span className="ml-1.5 text-[12px] text-[var(--muted)]">${x.symbol}</span>}
              </td>
              <td className="py-2.5 text-right">{money(x.athMarketCap)}</td>
              <td className="hidden py-2.5 text-right text-[var(--muted)] sm:table-cell">{money(x.marketCap)}</td>
              <td className="px-6 py-2.5 text-right sm:px-7">
                <span className="inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-medium text-white" style={{ background: COLOR[x.status], color: "#fff" }}>
                  {NAME[x.status]}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ funder network summary

export function NetworkCard({ r, onJump }: { r: WalletReport; onJump: () => void }) {
  const nets = (r.network ?? []).slice(0, 4);
  if (!nets.length) return null;
  const max = Math.max(1, ...nets.map((n) => n.totalFunded));
  return (
    <div className="panel p-6 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-sans text-[22px] font-medium tracking-tight">Who else the funders paid</div>
          <div className="mt-0.5 font-sans text-[13px] text-[var(--muted)]">wallets each funder sent money to</div>
        </div>
        <button onClick={onJump} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-1 ring-[var(--line)] transition hover:ring-[#ffffff]/40">
          <ArrowUpRight size={17} />
        </button>
      </div>
      <div className="mt-5 space-y-4">
        {nets.map((n) => (
          <div key={n.funder + n.depth}>
            <div className="mb-1.5 flex justify-between gap-3 font-sans text-[13px]">
              <span className="truncate">
                <span className="mono text-[12.5px]">{shortAddr(n.funder)}</span>
                <span className="ml-2 text-[var(--muted)]">{n.label ?? `hop ${n.depth}`}</span>
              </span>
              <span className={`shrink-0 ${n.ruggers ? "text-[#ff5f52]" : "text-[var(--muted)]"}`}>
                {n.totalFunded} wallets{n.ruggers ? ` · ${n.ruggers} ruggers` : ""}
              </span>
            </div>
            <div className="h-3 rounded-full bg-[var(--panel-2)]">
              <div className="h-full rounded-full" style={{ width: `${Math.max(3, (n.totalFunded / max) * 100)}%`, background: n.ruggers ? "#ff5f52" : "#d9d9d9" }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
