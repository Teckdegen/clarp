"use client";
import Link from "next/link";
import { Fragment } from "react";
import { AlertTriangle, ArrowDown, CheckCircle2, CircleDashed, ExternalLink, Info, MinusCircle, Shuffle, XCircle } from "lucide-react";
import { chainById, chainByKey, explorerTx, type ChainKey } from "@/lib/chains";
import { ago, date, pct, shortAddr, usd } from "@/lib/format";
import type { StepState } from "@/lib/useScan";
import type { CreatorInfo, Finding, FunderNetwork, FundingTrace, Holder, HolderAnalysis, LaunchHistory, SolanaReport, TraderAnalysis, MixerSignal, TechCheck, TechGroup, TechInfo, TradeFlow } from "@/lib/types";
import { Addr, Badge, ChainBadge, Empty, LabelBadge, Spinner } from "./ui";

export function StepLog({ steps, running }: { steps: StepState[]; running: boolean }) {
  if (!steps.length && running)
    return (
      <div className="flex items-center gap-2 p-4 text-[14px] muted">
        <Spinner /> Starting scan…
      </div>
    );
  return (
    <ol className="divide-y divide-[var(--line)]">
      {steps.map((s) => (
        <li key={s.id} className="flex items-start gap-3 px-5 py-3.5 text-[14.5px] sm:px-6">
          <span className="mt-0.5 shrink-0">
            {s.status === "run" ? (
              <Spinner />
            ) : s.status === "ok" ? (
              <CheckCircle2 size={15} className="text-[var(--muted)]" />
            ) : s.status === "warn" ? (
              <AlertTriangle size={15} className="text-[var(--text)]" />
            ) : s.status === "skip" ? (
              <MinusCircle size={15} className="muted" />
            ) : (
              <XCircle size={15} className="text-[#ff5f52]" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-medium">{s.label}</div>
            {s.detail && <div className={`mt-0.5 break-words text-[13.5px] ${s.status === "fail" ? "text-[#ff5f52]" : "muted"}`}>{s.detail}</div>}
          </div>
        </li>
      ))}
      {running && steps.every((s) => s.status !== "run") && (
        <li className="flex items-center gap-3 px-4 py-2.5 text-[14px] muted">
          <CircleDashed size={15} className="pulse-dot" /> working…
        </li>
      )}
    </ol>
  );
}

const SEV = {
  red: { icon: XCircle, cls: "text-[#ff5f52]" },
  yellow: { icon: AlertTriangle, cls: "text-[var(--text)]" },
  green: { icon: CheckCircle2, cls: "text-[var(--muted)]" },
  info: { icon: Info, cls: "text-[var(--muted)]" },
};

export function Findings({ findings }: { findings: Finding[] }) {
  if (!findings.length) return <Empty>No findings.</Empty>;
  return (
    <ul className="divide-y divide-[var(--line)]">
      {findings.map((f, i) => {
        const S = SEV[f.severity];
        return (
          <li key={i} className="flex items-start gap-3 px-5 py-4 text-[15px] leading-snug sm:px-6">
            <S.icon size={16} className={`mt-0.5 shrink-0 ${S.cls}`} />
            <span className="flex-1">{f.text}</span>
            <Badge tone="slate" className="hidden uppercase sm:inline-flex">
              {f.area}
            </Badge>
            {f.href &&
              (f.href.startsWith("/") ? (
                <Link href={f.href} className="muted hover:text-[var(--text)]">
                  <ExternalLink size={14} />
                </Link>
              ) : (
                <a href={f.href} target="_blank" rel="noreferrer" className="muted hover:text-[var(--text)]">
                  <ExternalLink size={14} />
                </a>
              ))}
          </li>
        );
      })}
    </ul>
  );
}

const CLUSTER_COLORS = ["#f43f5e", "#f59e0b", "#8b5cf6", "#06b6d4", "#84cc16", "#ec4899", "#14b8a6", "#f97316"];

const ACQ: Record<NonNullable<Holder["acquired"]>, { label: string; bad?: boolean }> = {
  launch: { label: "sniped at launch", bad: true },
  bought: { label: "bought" },
  dev: { label: "sent by the dev", bad: true },
  transfer: { label: "sent by" },
  mint: { label: "minted" },
};

function IntelTile({ k, v, sub, bad }: { k: string; v: string; sub?: string; bad?: boolean }) {
  return (
    <div className="bg-[var(--panel)] px-4 py-3.5">
      <div className="text-[12.5px] muted">{k}</div>
      <div className={`mt-0.5 text-[16px] font-semibold tracking-tight ${bad ? "text-[#ff5f52]" : ""}`}>{v}</div>
      {sub && <div className="mt-0.5 text-[12px] leading-snug muted">{sub}</div>}
    </div>
  );
}

export function HoldersTable({ h, chain }: { h?: HolderAnalysis; chain: ChainKey }) {
  if (!h) return <Empty>Holder data unavailable for this token.</Empty>;
  const b = h.bundle;
  const d = h.devDistribution;
  return (
    <div>
      <div className="grid grid-cols-2 gap-px bg-[var(--line)] sm:grid-cols-3 lg:grid-cols-6">
        <IntelTile k="Holders" v={h.holderCount?.toLocaleString() ?? "—"} />
        <IntelTile k="Top 10 (ex. pool/burn)" v={pct(h.top10ExInfra)} bad={h.top10ExInfra > 35} />
        <IntelTile k="Dev holds" v={pct(h.devPercent)} bad={h.devPercent > 5} />
        <IntelTile k="Linked groups" v={`${h.clusters.length} · ${pct(h.linkedPercent)}`} bad={h.linkedPercent > 10} />
        <IntelTile
          k="Bundled at launch"
          v={b ? `${b.wallets} wallets` : "none"}
          sub={b ? `${b.boughtPercent !== undefined ? `bought ${pct(b.boughtPercent)}, ` : ""}hold ${pct(b.heldPercent)}` : undefined}
          bad={(b?.heldPercent ?? 0) >= 3}
        />
        <IntelTile k="Fresh wallets" v={h.fresh ? `${h.fresh.count} of ${h.fresh.sampled}` : "—"} sub={h.fresh?.count ? `hold ${pct(h.fresh.percent)}` : undefined} bad={(h.fresh?.percent ?? 0) >= 8} />
        <IntelTile k="Dev handed out" v={d ? `${d.recipients} wallet${d.recipients === 1 ? "" : "s"}` : "none"} sub={d ? `${d.sentPercent !== undefined ? `sent ${pct(d.sentPercent)}, ` : ""}still held ${pct(d.heldPercent)}` : undefined} bad={(d?.heldPercent ?? 0) >= 5} />
        <IntelTile
          k="Launch snipers"
          v={h.earlyBuyers.length ? `${h.earlyBuyers.length} wallets` : "none"}
          sub={h.sniperSoldShare !== undefined ? `sold ${Math.round(h.sniperSoldShare)}% · hold ${pct(h.sniperHeldPercent ?? 0)}` : h.sniperHeldPercent !== undefined ? `hold ${pct(h.sniperHeldPercent)}` : undefined}
          bad={(h.sniperHeldPercent ?? 0) > 5}
        />
        <IntelTile k="Sniper swaps" v={h.sniperCount?.toString() ?? "—"} sub="Clanker's own count" />
        <IntelTile k="History read" v={`${(h.transfersRead ?? 0).toLocaleString()} transfers`} sub={h.historyComplete ? "the full history" : "the earliest part"} />
      </div>

      {h.clusters.length > 0 && (
        <div className="border-t line px-4 py-4 sm:px-5">
          <div className="mb-3 text-[12.5px] font-semibold uppercase tracking-[0.08em] muted">Linked wallet groups</div>
          <div className="grid gap-2.5 md:grid-cols-2">
            {h.clusters.map((c) => (
              <div key={c.id} className="rounded-2xl bg-[var(--panel-2)] px-4 py-3 ring-1 ring-[var(--line)]">
                <div className="flex flex-wrap items-center gap-2 text-[14px]">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: CLUSTER_COLORS[(c.id - 1) % CLUSTER_COLORS.length] }} />
                  <b>
                    {c.members.length} wallet{c.members.length === 1 ? "" : "s"} · {pct(c.percent)}
                  </b>
                  {c.funderLabel === "DEV" && <Badge tone="red">funded by dev</Badge>}
                  {c.funderLabel === "FLAGGED" && <Badge tone="red">flagged funder</Badge>}
                </div>
                <div className="mt-1.5 text-[13px] leading-relaxed muted">{(c.reasons?.length ? c.reasons : ["same funder"]).join(" · ")}</div>
                <div className="mt-1.5 text-[13px]">
                  <span className="muted">funder </span>
                  <Addr address={c.funder} chain={chain} label={c.funderLabel && !["DEV", "FLAGGED"].includes(c.funderLabel) ? c.funderLabel : undefined} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {b && (
        <div className="border-t line px-4 py-4 sm:px-5">
          <div className="mb-2 text-[12.5px] font-semibold uppercase tracking-[0.08em] muted">Bundle blocks</div>
          <div className="flex flex-wrap gap-2">
            {b.blocks.map((x) => (
              <div key={x.block} className="rounded-xl bg-[var(--panel-2)] px-3 py-2 text-[13px] ring-1 ring-[var(--line)]">
                <b>{x.offset === 0 ? "Launch block" : `Block +${x.offset}`}</b>
                <span className="muted"> · {x.buyers.length} wallets bought together</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="overflow-x-auto border-t line">
        <table className="table-x w-full">
          <thead>
            <tr>
              <th>#</th>
              <th>Address</th>
              <th>Tags</th>
              <th>Got it by</th>
              <th>Wallet</th>
              <th className="text-right">Share</th>
              <th>Funded by</th>
            </tr>
          </thead>
          <tbody>
            {h.holders.map((x, i) => (
              <tr key={x.address}>
                <td className="muted">{i + 1}</td>
                <td>
                  <span className="inline-flex items-center gap-2">
                    {x.cluster && <span className="h-2.5 w-2.5 rounded-full" title={`group ${x.cluster}`} style={{ background: CLUSTER_COLORS[(x.cluster - 1) % CLUSTER_COLORS.length] }} />}
                    <Addr address={x.address} chain={chain} label={x.label} />
                  </span>
                </td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    {x.tags.map((t) => (
                      <Badge key={t} tone={t === "dev" || t.startsWith("funded by") || t === "bundle" ? "red" : t === "sniper" ? "orange" : t === "contract" ? "violet" : "slate"}>
                        {t}
                      </Badge>
                    ))}
                  </span>
                </td>
                <td className="whitespace-nowrap text-[13.5px]">
                  {x.acquired ? (
                    <span className={ACQ[x.acquired].bad ? "text-[#ff5f52]" : ""}>
                      {ACQ[x.acquired].label}
                      {x.acquired === "transfer" && x.acquiredFrom ? (
                        <>
                          {" "}
                          <Addr address={x.acquiredFrom} chain={chain} />
                        </>
                      ) : null}
                    </span>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap text-[13px] muted">
                  {x.txCount !== undefined ? `${x.txCount.toLocaleString()} txs` : "—"}
                  {x.fundedAt ? <div className="text-[12px]">funded {ago(x.fundedAt)}</div> : null}
                </td>
                <td className="text-right font-medium">
                  <div>{pct(x.percent, 2)}</div>
                  <div className="ml-auto mt-1 h-1 w-24 overflow-hidden rounded-full bg-[var(--line)]">
                    <div className="h-full bg-[var(--paper)]" style={{ width: `${Math.min(100, x.percent * 2)}%` }} />
                  </div>
                </td>
                <td>{x.funder ? <Addr address={x.funder} chain={chain} /> : <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t line px-4 py-2 text-[12.5px] muted">
        Source: {h.source}. For the top 25 real holders we trace who funded them, how they got their tokens and how fresh the wallet is.
      </div>
    </div>
  );
}

export function LaunchesTable({ l, current }: { l?: LaunchHistory; current?: string }) {
  if (!l) return <Empty>Launch history unavailable.</Empty>;
  return (
    <div>
      <div className="grid grid-cols-2 gap-px bg-[var(--line)] sm:grid-cols-5">
        {[
          ["Total launches", l.total],
          ["Rugged", l.rugged],
          ["Dead", l.dead],
          ["Alive", l.alive],
          ["Too new", l.tooNew],
        ].map(([k, v]) => (
          <div key={k} className="bg-[var(--panel)] px-4 py-3">
            <div className="text-[12.5px] muted">{k}</div>
            <div className={`mt-0.5 text-[18px] font-bold ${k === "Rugged" && Number(v) > 0 ? "text-[#ff5f52]" : k === "Dead" && Number(v) > 0 ? "text-orange-500" : ""}`}>{v}</div>
          </div>
        ))}
      </div>
      {l.launches.length ? (
        <div className="overflow-x-auto border-t line">
          <table className="table-x w-full">
            <thead>
              <tr>
                <th>Token</th>
                <th>Chain</th>
                <th>Launchpad</th>
                <th>Launched</th>
                <th className="text-right">Mcap</th>
                <th className="text-right">Peak</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {l.launches.map((x) => (
                <tr key={`${x.chain}:${x.address}`} className={x.address === current?.toLowerCase() ? "bg-[var(--panel-2)]" : ""}>
                  <td>
                    <Link href={`/token/${x.chain}/${x.address}`} className="font-medium underline decoration-white/25 underline-offset-4 hover:decoration-[#ffffff]">
                      {x.symbol ? `$${x.symbol}` : shortAddr(x.address)}
                    </Link>
                    {x.name && <span className="ml-1.5 text-[13px] muted">{x.name.slice(0, 28)}</span>}
                    {x.address === current?.toLowerCase() && <Badge tone="blue" className="ml-2">this token</Badge>}
                  </td>
                  <td>
                    <ChainBadge chain={x.chain} />
                  </td>
                  <td className="muted">{x.launchpad ?? "—"}</td>
                  <td className="muted">{ago(x.deployedAt)}</td>
                  <td className="text-right">{usd(x.marketCap)}</td>
                  <td className="text-right muted">{usd(x.athMarketCap)}</td>
                  <td>
                    <span className="flex items-center gap-2">
                      <LabelBadge label={x.status} />
                      {x.reason && <span className="text-[13px] muted">{x.reason}</span>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No launches found for this wallet.</Empty>
      )}
    </div>
  );
}

/** The dev's Solana wallets, what they launched there, and who funded them. Hidden when there's nothing tied to the dev. */
export function SolanaView({ s }: { s?: SolanaReport }) {
  if (!s?.wallets.length) return null;
  return (
    <div className="border-t line p-4 sm:p-6">
      <div className="text-[15px] font-medium">On Solana</div>
      <ol className="mt-3 space-y-3">
        {s.wallets.map((w) => (
          <li key={w.address} className={`min-w-0 rounded-2xl p-4 ring-1 ${w.isRugger ? "bg-[#ff5f52]/10 ring-[#ff5f52]/40" : "bg-[var(--panel-2)] ring-[var(--line)]"}`}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {w.depth > 0 && <Badge tone="slate">{`HOP ${w.depth}`}</Badge>}
              <a href={`https://solscan.io/account/${w.address}`} target="_blank" rel="noreferrer" className="font-medium underline decoration-white/25 underline-offset-4 hover:decoration-white">
                {`${w.address.slice(0, 4)}…${w.address.slice(-4)}`}
              </a>
              <span className="text-[13px] muted">{w.via}</span>
            </div>
            <div className="mt-1.5 text-[13.5px]">
              {w.busy && !w.total ? (
                <span className="muted">Exchange or busy service, so the trail stops here</span>
              ) : w.total ? (
                <>
                  {w.total.toLocaleString()} launch{w.total === 1 ? "" : "es"}
                  {w.rugged + w.dead > 0 && <span className="text-[#ff5f52]"> · {w.rugged + w.dead} of {w.rugged + w.dead + w.alive} checked rugged or died</span>}
                </>
              ) : w.unread.some((u) => u !== "funding") ? (
                <span className="muted">Couldn&apos;t read their launches</span>
              ) : (
                <span className="muted">No launches found</span>
              )}
            </div>
            {w.coins.length > 0 && (
              <div className="mt-2 space-y-1">
                {w.coins.slice(0, 5).map((c) => (
                  <a key={c.mint} href={c.launchpad === "pump.fun" ? `https://pump.fun/coin/${c.mint}` : `https://solscan.io/token/${c.mint}`} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 text-[13px] hover:underline">
                    <span className="min-w-0 truncate">
                      ${c.symbol ?? c.mint.slice(0, 6)} <span className="muted">{c.launchpad} · {ago(c.createdAt)}</span>
                    </span>
                    <span className={`shrink-0 ${c.status === "RUGGED" || c.status === "DEAD" ? "text-[#ff5f52]" : c.status === "ALIVE" ? "text-[#40b66b]" : "muted"}`}>
                      {({ RUGGED: "rugged", DEAD: "dead", ALIVE: "alive", TOO_NEW: "new", UNKNOWN: "?" } as const)[c.status]}
                    </span>
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

const KIND_TONE = { eoa: "slate", hub: "blue", contract: "violet", bridge: "amber", mixer: "red",
  unknown: "slate" } as const;

export function TraceView({ t }: { t?: FundingTrace }) {
  if (!t) return <Empty>Funding trace unavailable.</Empty>;
  const mix = t.mixer ?? [];
  const strong = mix.filter((m) => m.level !== "info");
  const mixAt = new Set(strong.map((m) => m.address));
  return (
    <div className="p-4 sm:p-6">
      {strong.length > 0 && <MixerBanner signals={mix} chain={t.chain} />}
      <ol className="space-y-0">
        {t.nodes.map((n, i) => {
          const c = chainByKey(n.chain);
          return (
            <li key={`${n.address}-${i}`}>
              <div className={`rounded-2xl p-4 ring-1 sm:p-5 ${n.isRugger || n.kind === "mixer" || n.mixerFlag ? "bg-[#ff5f52]/10 ring-[#ff5f52]/40" : mixAt.has(n.address) ? "bg-[#ff5f52]/[0.05] ring-[#ff5f52]/25" : "bg-[var(--panel-2)] ring-[var(--line)]"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={n.depth === 0 ? "blue" : "slate"}>{n.depth === 0 ? "DEV" : `HOP ${n.depth}`}</Badge>
                  <Addr address={n.address} chain={n.chain} />
                  <Badge tone={KIND_TONE[n.kind]}>{n.label ?? n.kind}</Badge>
                  {n.chain !== t.chain && <ChainBadge chain={n.chain} />}
                  {n.launches !== undefined && (
                    <Badge tone={n.rugs ? "orange" : "slate"}>
                      {n.launches} launches{n.rugs ? ` · ${n.rugs} dead/rugged` : ""}
                    </Badge>
                  )}
                  {n.isRugger && <Badge tone="red">RUGGER LINK</Badge>}
                  {(n.kind === "mixer" || n.mixerFlag) && <Badge tone="red">MIXER</Badge>}
                  {n.kind !== "mixer" && !n.mixerFlag && mixAt.has(n.address) && <Badge tone="red">POSSIBLE MIXER</Badge>}
                </div>
                {n.flags.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-[13.5px] text-[#ff5f52]">
                    {n.flags.map((f) => (
                      <li key={f}>• {f}</li>
                    ))}
                  </ul>
                )}
              </div>
              {n.fundedBy && i < t.nodes.length - 1 && (
                <div className="flex items-center gap-2 py-2 pl-6 text-[13px] muted">
                  <ArrowDown size={14} className="rotate-180" />
                  funded with {n.fundValue !== undefined ? `${n.fundValue.toFixed(4)} ${c?.nativeSymbol ?? ""}` : "funds"} {n.fundAt ? `· ${date(n.fundAt)}` : ""}
                  {n.fundTx && c && (
                    <a href={explorerTx(c, n.fundTx)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-[var(--text)]">
                      tx <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {strong.length === 0 && mix.length > 0 && (
        <p className="mt-3 text-[13px] muted">Note: {mix.map((m) => m.text).join(" · ")}.</p>
      )}
      <p className="mt-3 text-[13px] muted">
        Stopped: {t.stoppedReason ?? "—"}. Each hop is checked against your flagged list, GoPlus, its own Clanker launch record, and for mixer use.
      </p>
    </div>
  );
}

/** Red callout at the top of the Funding tab when the money may have been mixed. */
function MixerBanner({ signals, chain }: { signals: MixerSignal[]; chain: string }) {
  const high = signals.some((s) => s.level === "high");
  return (
    <div className="mb-5 rounded-2xl bg-[#ff5f52]/10 p-5 ring-1 ring-[#ff5f52]/35">
      <div className="flex items-center gap-2 font-sans text-[15px] font-semibold text-[#ff5f52]">
        <Shuffle size={16} />
        {high ? "Funded through a mixer" : "Might be mixer money"}
      </div>
      <p className="mt-1.5 font-sans text-[13.5px] leading-relaxed text-[var(--text)]/75">
        {high
          ? "Mixers exist to hide where money came from. Devs who fund launches through one usually don't want the trail back to them seen."
          : "The way this money moved looks like someone trying to hide where it came from. Not proof, but worth a closer look."}
      </p>
      <details className="group mt-3">
        <summary className="cursor-pointer list-none font-sans text-[13px] font-medium text-[#ff5f52] transition hover:text-[#ffc2cd]">
          <span className="mr-1 inline-block transition group-open:rotate-90">›</span>
          Why we think so ({signals.length})
        </summary>
        <ul className="mt-2 space-y-1.5 pl-4 font-sans text-[13.5px] text-[var(--text)]/80">
          {signals.map((s) => (
            <li key={s.text} className="flex gap-2">
              <span className={s.level === "high" ? "text-[#ff5f52]" : s.level === "possible" ? "text-[#ff5f52]" : "muted"}>•</span>
              <span>
                {s.text}{" "}
                <Link href={`/address/${chain}/${s.address}`} className="muted underline decoration-[#ffffff]/25 underline-offset-4 hover:text-[var(--text)]">
                  {shortAddr(s.address)}
                </Link>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

const GROUPS: { key: TechGroup; label: string; hint: string }[] = [
  { key: "code", label: "Code", hint: "Is there real source code?" },
  { key: "history", label: "History", hint: "Was it built over time, or faked?" },
  { key: "ownership", label: "Ownership", hint: "Is the repo actually theirs?" },
  { key: "product", label: "Shipped product", hint: "Packages, releases, a working app" },
  { key: "website", label: "Website", hint: "Real site, template or clone?" },
  { key: "claims", label: "Claims", hint: "What they say vs. what exists" },
];

function CheckIcon({ s }: { s: TechCheck["status"] }) {
  if (s === "pass") return <CheckCircle2 size={17} className="mt-[1px] shrink-0 text-[var(--text)]" />;
  if (s === "fail") return <XCircle size={17} className="mt-[1px] shrink-0 text-[#ff5f52]" />;
  if (s === "warn") return <AlertTriangle size={17} className="mt-[1px] shrink-0 text-[var(--text)]/55" />;
  return <Info size={17} className="mt-[1px] shrink-0 text-[var(--muted)]" />;
}

export function TechView({ t }: { t?: TechInfo }) {
  if (!t) return <Empty>Tech check unavailable.</Empty>;
  if (!t.checks) return <TechEvidence t={t} />; // report from an older scan
  const count = (st: TechCheck["status"]) => t.checks!.filter((c) => c.status === st).length;
  const groups = GROUPS.map((g) => ({ ...g, items: t.checks!.filter((c) => c.group === g.key) })).filter((g) => g.items.length);
  const bad = count("fail") > 0 && /^Doesn't hold up/.test(t.verdict ?? "");
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className={`rounded-2xl p-5 ring-1 sm:p-6 ${bad ? "bg-[#ff5f52]/[0.07] ring-[#ff5f52]/30" : "bg-[var(--panel-2)] ring-[var(--line)]"}`}>
        <div className="font-sans text-[12px] font-semibold uppercase tracking-[0.08em] muted">Proof of tech</div>
        <p className="mt-2 font-sans text-[17px] font-semibold leading-snug tracking-tight sm:text-[19px]">{t.verdict}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="slate">{count("pass")} passed</Badge>
          <Badge tone="slate">{count("warn")} warnings</Badge>
          <Badge tone={count("fail") ? "red" : "slate"}>{count("fail")} failed</Badge>
          {t.githubLimited && <Badge tone="red">GitHub was busy: code only partly checked</Badge>}
        </div>
      </div>

      {groups.length === 0 ? (
        <Empty>No website, GitHub or product claims: nothing to verify.</Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <section key={g.key} className="rounded-2xl bg-[var(--panel-2)] ring-1 ring-[var(--line)]">
              <header className="flex items-baseline justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
                <h4 className="font-sans text-[14.5px] font-semibold tracking-tight">{g.label}</h4>
                <span className="font-sans text-[12.5px] muted">{g.hint}</span>
              </header>
              <ul className="divide-y divide-[var(--line)]">
                {g.items.map((c, i) => (
                  <li key={i} className="flex gap-3 px-5 py-3.5">
                    <CheckIcon s={c.status} />
                    <div className="min-w-0 flex-1">
                      <div className={`font-sans text-[14px] font-medium leading-snug ${c.status === "fail" ? "text-[#ffb3c0]" : ""}`}>
                        {c.href ? (
                          <a href={c.href} target="_blank" rel="noreferrer" className="hover:underline hover:decoration-[#ffffff]/30 hover:underline-offset-4">
                            {c.title}
                            <ExternalLink size={11} className="mb-0.5 ml-1.5 inline opacity-40" />
                          </a>
                        ) : (
                          c.title
                        )}
                      </div>
                      {c.detail && <p className="mt-1 break-words font-sans text-[13px] leading-relaxed muted">{c.detail}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <details className="group rounded-2xl ring-1 ring-[var(--line)]">
        <summary className="cursor-pointer list-none px-5 py-4 font-sans text-[13.5px] font-medium muted transition hover:text-[var(--text)]">
          <span className="mr-1.5 inline-block transition group-open:rotate-90">›</span>
          Raw evidence: website and repo details
        </summary>
        <div className="border-t border-[var(--line)]">
          <TechEvidence t={t} />
        </div>
      </details>
    </div>
  );
}

function TechEvidence({ t }: { t: TechInfo }) {
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div>
        <div className="mb-2 text-[13px] font-semibold muted">WEBSITE</div>
        {t.site ? (
          <div className="rounded-2xl bg-[var(--panel-2)] p-4 sm:p-5 text-[14.5px] ring-1 ring-[var(--line)]">
            <div className="flex flex-wrap items-center gap-2">
              <a href={t.site.url} target="_blank" rel="noreferrer" className="font-medium underline decoration-white/25 underline-offset-4 hover:decoration-[#ffffff]">
                {t.site.url}
              </a>
              <Badge tone={t.site.ok ? "green" : "red"}>{t.site.ok ? `HTTP ${t.site.status ?? 200}` : "DOWN"}</Badge>
              <Badge tone={t.site.mentionsContract ? "green" : "amber"}>{t.site.mentionsContract ? "shows CA" : "CA not on site"}</Badge>
              {t.site.domainCreated && <Badge tone="slate">domain {ago(t.site.domainCreated)}</Badge>}
            </div>
            {t.site.title && <div className="mt-1.5 muted">“{t.site.title}”</div>}
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[13.5px]">
              {t.site.words !== undefined && (
                <>
                  <span className="muted">Content</span>
                  <span>
                    {t.site.words} words · {t.site.scripts ?? 0} scripts{t.site.bundleKb ? ` · ${t.site.bundleKb} KB JS` : ""}
                  </span>
                </>
              )}
              <span className="muted">Wallet code</span>
              <span>{t.site.web3?.length ? t.site.web3.join(", ") : "none found"}</span>
              {t.site.builder && (
                <>
                  <span className="muted">Built with</span>
                  <span>{t.site.builder}</span>
                </>
              )}
              {t.site.app && (
                <>
                  <span className="muted">App link</span>
                  <a href={t.site.app.url} target="_blank" rel="noreferrer" className="break-all underline decoration-white/25 underline-offset-4">
                    {t.site.app.ok ? "works" : `broken (${t.site.app.error})`}
                  </a>
                </>
              )}
              {t.site.docs && (
                <>
                  <span className="muted">Docs</span>
                  <a href={t.site.docs.url} target="_blank" rel="noreferrer" className="break-all underline decoration-white/25 underline-offset-4">
                    {t.site.docs.ok ? "works" : `broken (${t.site.docs.error})`}
                  </a>
                </>
              )}
              <span className="muted">First archived</span>
              <span>{t.site.archivedSince ? new Date(t.site.archivedSince).toLocaleDateString() : "never"}</span>
            </div>
            {t.site.templateHints.length > 0 && <div className="mt-1.5 text-[#ff5f52]">Template signs: {t.site.templateHints.join(", ")}</div>}
            {t.site.error && <div className="mt-1.5 text-[#ff5f52]">{t.site.error}</div>}
          </div>
        ) : (
          <div className="text-[14px] muted">No website linked.</div>
        )}
      </div>
      <div>
        <div className="mb-2 text-[13px] font-semibold muted">GITHUB</div>
        {t.repos.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {t.repos.map((r) => (
              <div key={r.fullName} className="rounded-2xl bg-[var(--panel-2)] p-4 sm:p-5 text-[14px] ring-1 ring-[var(--line)]">
                <a href={r.url} target="_blank" rel="noreferrer" className="font-semibold underline decoration-white/25 underline-offset-4 hover:decoration-[#ffffff]">
                  {r.fullName}
                </a>
                {r.fork && <Badge tone="red" className="ml-2">fork{r.parent ? ` of ${r.parent}` : ""}</Badge>}
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                  <span className="muted">Created</span>
                  <span>{ago(r.createdAt)}</span>
                  <span className="muted">Last push</span>
                  <span>{ago(r.pushedAt)}</span>
                  <span className="muted">Commits</span>
                  <span>{r.commitsCapped ? "100+" : r.commits}</span>
                  <span className="muted">First → last commit</span>
                  <span>
                    {r.firstCommit ? new Date(r.firstCommit).toLocaleDateString() : "—"} → {r.lastCommit ? new Date(r.lastCommit).toLocaleDateString() : "—"}
                  </span>
                  <span className="muted">Authors</span>
                  <span>{r.authors}</span>
                  <span className="muted">Stars · size</span>
                  <span>
                    {r.stars} · {r.sizeKb} KB {r.language ? `· ${r.language}` : ""}
                  </span>
                  <span className="muted">Owner account</span>
                  <span>{r.ownerCreatedAt ? ago(r.ownerCreatedAt) : "—"}</span>
                  {r.deep && (
                    <>
                      <span className="muted">Code</span>
                      <span>
                        {r.deep.codeFiles} files · {Math.round(r.deep.codeBytes / 1024)} KB
                      </span>
                      <span className="muted">Tests · CI</span>
                      <span>
                        {r.deep.hasTests ? "yes" : "no"} · {r.deep.hasCI ? "yes" : "no"}
                      </span>
                      <span className="muted">Backdated commits</span>
                      <span>{r.deep.backdated}</span>
                      <span className="muted">Web-upload commits</span>
                      <span>{r.deep.uploadCommits}</span>
                      <span className="muted">Releases</span>
                      <span>{r.deep.releases}</span>
                      {r.deep.manifests.length > 0 && (
                        <>
                          <span className="muted">Manifests</span>
                          <span className="break-words">{r.deep.manifests.join(", ")}</span>
                        </>
                      )}
                    </>
                  )}
                  {r.packages?.map((p) => (
                    <Fragment key={p.url}>
                      <span className="muted">{p.registry}</span>
                      <a href={p.url} target="_blank" rel="noreferrer" className="break-words underline decoration-white/25 underline-offset-4">
                        {p.name}
                        {p.downloads !== undefined ? ` · ${p.downloads.toLocaleString()}/wk` : ""}
                      </a>
                    </Fragment>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[14px] muted">{t.codebase?.unread ? "GitHub was busy, so their code was only partly checked." : "No GitHub repo found."}</div>
        )}
        {(t.codebase?.repos.length ?? 0) > 1 && (
          <div className="mt-3 rounded-2xl bg-[var(--panel-2)] p-4 text-[14px] ring-1 ring-[var(--line)] sm:p-5">
            {t.codebase!.repos.map((r) => (
              <div key={r.fullName} className="flex items-baseline justify-between gap-4 py-1">
                <a href={r.url} target="_blank" rel="noreferrer" className="min-w-0 break-words underline decoration-white/25 underline-offset-4">
                  {r.fullName.split("/")[1]}
                </a>
                <span className="shrink-0 muted">{r.codeFiles ? `${r.codeFiles} files · ${Math.max(1, Math.round(r.codeBytes / 1024))} KB code` : "no code"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {t.notes.length > 0 && (
        <ul className="text-[13px] muted">
          {t.notes.map((n) => (
            <li key={n}>• {n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** For each funder in the trail: everyone else it sent money to, and which of them are ruggers, holders or snipers. */
/** "Other token creators this funder paid": matched against the local launch index, any funder size. */
function LaunchersBlock({ n, priv }: { n: FunderNetwork; priv: boolean }) {
  const ls = n.launcherScan;
  if (!ls) return null;
  const rows = (n.launchers ?? []).filter((l) => !l.isDev);
  const bad = priv && ls.rugs > 0;
  const coverage = `Matched its last ${ls.payments.toLocaleString()} payment${ls.payments === 1 ? "" : "s"}${ls.paymentsSince ? ` (back to ${date(ls.paymentsSince)})` : ""} against ${ls.indexTokens.toLocaleString()} Clanker launches${ls.indexSince ? ` since ${date(ls.indexSince)}` : ""}${ls.indexComplete ? "" : ". The launch index is still filling in, so rescan later for full coverage"}.`;
  return (
    <div className="px-5 pt-4">
      <div className={`rounded-2xl p-4 ring-1 sm:p-5 ${bad ? "bg-[#ff5f52]/[0.07] ring-[#ff5f52]/30" : "bg-[var(--panel-2)] ring-[var(--line)]"}`}>
        <div className="font-sans text-[12px] font-semibold uppercase tracking-[0.08em] muted">Other token creators it paid</div>
        {rows.length ? (
          <div className="mt-2 flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <span className="font-sans text-[15px]">
              <b className="text-[22px] font-semibold tracking-tight">{ls.creators}</b> creator{ls.creators === 1 ? "" : "s"}
            </span>
            <span className="font-sans text-[15px]">
              <b className="text-[22px] font-semibold tracking-tight">{ls.tokens}</b> token{ls.tokens === 1 ? "" : "s"}
            </span>
            <span className={`font-sans text-[15px] ${ls.rugs ? "text-[#ff5f52]" : ""}`}>
              <b className="text-[22px] font-semibold tracking-tight">{ls.rugs}</b> dead or rugged
            </span>
          </div>
        ) : (
          <p className="mt-2 font-sans text-[14px]">None of these payments went to a recent Clanker token creator.</p>
        )}
        {!priv && rows.length > 0 && (
          <p className="mt-2 font-sans text-[13px] muted">This funder is an exchange or service that pays lots of people, so this is context, not a mark against the dev.</p>
        )}
        <p className="mt-2 font-sans text-[12.5px] leading-relaxed muted">{coverage}</p>
      </div>
      {rows.length > 0 && (
        <div className="overflow-x-auto pt-3">
          <table className="table-x w-full">
            <thead>
              <tr>
                <th>Creator</th>
                <th>Got</th>
                <th>Recent tokens</th>
                <th>Clanker record</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 40).map((l) => (
                <tr key={l.address} className={priv && (l.rugs ?? 0) > 0 ? "bg-[#ff5f52]/[0.05]" : ""}>
                  <td>
                    <Addr address={l.address} chain={n.chain} />
                  </td>
                  <td className="whitespace-nowrap font-sans text-[13.5px] text-[var(--muted)]">
                    {l.value < 0.001 ? "<0.001" : l.value.toFixed(3)} {chainByKey(n.chain)?.nativeSymbol ?? "ETH"}
                    {l.at ? <div className="text-[12px]">{date(l.at)}</div> : null}
                  </td>
                  <td>
                    <span className="flex flex-wrap gap-1">
                      {l.recent.map((t) => {
                        const ck = chainById(t.chainId)?.key;
                        return (
                          <Link key={t.address} href={ck ? `/token/${ck}/${t.address}` : `https://www.clanker.world/clanker/${t.address}`} className="rounded-full bg-[var(--panel-2)] px-2 py-0.5 font-sans text-[12.5px] ring-1 ring-[var(--line)] transition hover:bg-white/[0.09]">
                            ${t.symbol}
                          </Link>
                        );
                      })}
                    </span>
                  </td>
                  <td className="whitespace-nowrap font-sans text-[13.5px]">
                    {l.launches !== undefined ? (
                      <Link href={`/address/${n.chain}/${l.address}`} className={`underline decoration-white/25 underline-offset-4 hover:decoration-[#ffffff] ${(l.rugs ?? 0) > 0 ? "text-[#ff5f52]" : ""}`}>
                        {l.launches} launches · {l.rugs ?? 0} dead/rugged
                      </Link>
                    ) : (
                      <span className="muted">{l.recent.length} recent</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 40 && <p className="pt-2 font-sans text-[13px] muted">+{rows.length - 40} more creators.</p>}
        </div>
      )}
    </div>
  );
}

export function NetworkView({ nets, chainHint, note, trace }: { nets?: FunderNetwork[]; chainHint: ChainKey | string; note?: string; trace?: FundingTrace }) {
  if (!note && !nets?.length) {
    const hops = trace?.nodes.filter((n) => n.depth > 0) ?? [];
    if (!trace) note = "No funding trace for this wallet.";
    else if (!hops.length) note = `No funder found: ${trace.stoppedReason ?? "no inbound transfers"}.`;
    else if (hops.every((n) => n.kind !== "eoa" && n.kind !== "unknown"))
      note = `The dev was funded straight from ${hops[0].label ?? "an exchange, bridge or contract"}, so there is no private funder to expand.`;
  }
  if (!nets?.length)
    return (
      <div className="border-t line px-5 py-6 font-sans text-[14px] text-[var(--muted)]">
        <div className="mb-1 font-medium text-[var(--text)]">Who else the funders paid</div>
        {note ?? "No funder with readable transfer history in the trail."}
      </div>
    );
  return (
    <div className="border-t line">
      {nets.map((n) => {
        const interesting = n.wallets.filter((w) => w.isRugger || w.isSniper || (w.holdsPercent ?? 0) > 0 || w.isDev || (w.launches ?? 0) > 0);
        const quiet = n.totalFunded - interesting.length;
        const priv = !n.kind || n.kind === "eoa" || n.kind === "unknown";
        return (
          <div key={`${n.chain}:${n.funder}`} className="border-b line last:border-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 pt-5">
              <span className="font-sans text-[14px] font-medium">{n.depth === 1 ? "Dev's funder" : `Hop ${n.depth} funder`}</span>
              <Addr address={n.funder} chain={n.chain} />
              {n.label && <Badge tone="slate">{n.label}</Badge>}
              {priv && <span className="font-sans text-[13px] text-[var(--muted)]">funded {n.totalFunded} wallet{n.totalFunded === 1 ? "" : "s"}</span>}
              {priv && <span className="ml-auto flex flex-wrap gap-1.5">
                <Badge tone={n.ruggers ? "red" : "slate"}>{n.ruggers} ruggers</Badge>
                <Badge tone={n.holders ? "orange" : "slate"}>
                  {n.holders} holders{n.holders ? ` · ${n.holdersPercent.toFixed(1)}%` : ""}
                </Badge>
                <Badge tone={n.snipers ? "red" : "slate"}>{n.snipers} snipers</Badge>
              </span>}
            </div>
            <LaunchersBlock n={n} priv={priv} />
            {priv && interesting.length ? (
              <div className="overflow-x-auto pt-3">
                <table className="table-x w-full">
                  <thead>
                    <tr>
                      <th>Funded wallet</th>
                      <th>Got</th>
                      <th>In this token</th>
                      <th>Clanker record</th>
                      <th>Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {interesting.map((w) => (
                      <tr key={w.address} className={w.isRugger ? "bg-[#ff5f52]/[0.06]" : ""}>
                        <td>
                          <Addr address={w.address} chain={n.chain ?? chainHint} />
                        </td>
                        <td className="font-sans text-[13.5px] text-[var(--muted)]">
                          {w.value < 0.001 ? "<0.001" : w.value.toFixed(3)} {chainByKey(n.chain)?.nativeSymbol ?? "ETH"}
                        </td>
                        <td>
                          <span className="flex flex-wrap gap-1">
                            {w.isDev && <Badge tone="blue">dev</Badge>}
                            {(w.holdsPercent ?? 0) > 0 && <Badge tone="orange">holds {pct(w.holdsPercent, 2)}</Badge>}
                            {w.isSniper && <Badge tone="red">sniper</Badge>}
                            {!w.isDev && !w.holdsPercent && !w.isSniper && <span className="text-[var(--muted)]">—</span>}
                          </span>
                        </td>
                        <td className="font-sans text-[13.5px]">
                          {w.launches ? (
                            <Link href={`/address/${n.chain}/${w.address}`} className="underline decoration-white/25 underline-offset-4 hover:decoration-[#ffffff]">
                              {w.launches} launches · {w.rugs ?? 0} dead/rugged
                            </Link>
                          ) : (
                            <span className="text-[var(--muted)]">none</span>
                          )}
                        </td>
                        <td className="font-sans text-[13px]">{w.flags.length ? <span className="text-[#ff5f52]">{w.flags.join(" · ")}</span> : <span className="text-[var(--muted)]">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {priv && (() => {
              const clean = n.wallets.filter((w) => !interesting.includes(w));
              const note = `${n.totalFunded > n.checked ? ` · checked the top ${n.checked} of ${n.totalFunded}` : ""}`;
              if (!clean.length) return <p className="px-5 pb-5 pt-3 font-sans text-[13px] text-[var(--muted)]">Nothing else to show{note}.</p>;
              return (
                <details className="group px-5 pb-5 pt-3">
                  <summary className="cursor-pointer list-none font-sans text-[13px] text-[var(--muted)] transition hover:text-[var(--text)]">
                    <span className="mr-1 inline-block transition group-open:rotate-90">›</span>
                    {quiet} other wallet{quiet === 1 ? "" : "s"} it funded look clean{note}. Show them
                  </summary>
                  <ul className="mt-3 divide-y divide-[var(--line)] rounded-2xl bg-[var(--panel-2)] ring-1 ring-[var(--line)]">
                    {clean.map((w) => (
                      <li key={w.address} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 font-sans text-[13.5px]">
                        <Addr address={w.address} chain={n.chain ?? chainHint} />
                        <span className="text-[var(--muted)]">
                          got {w.value < 0.001 ? "<0.001" : w.value.toFixed(3)} {chainByKey(n.chain)?.nativeSymbol ?? "ETH"}
                          {w.at ? ` · ${date(w.at)}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })()}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------- trading flow

const ROLE: Record<string, string> = { dev: "dev", cluster: "linked group", sniper: "sniper", "funder-linked": "funded by dev's funder" };
const money = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : `$${n.toFixed(n < 10 ? 2 : 0)}`);

export function FlowView({ f, holderCount, chain }: { f?: TradeFlow; holderCount?: number; chain: ChainKey }) {
  if (!f) return <Empty>No trades found for this token yet.</Empty>;
  const h24 = f.windows.find((w) => w.key === "h24");
  const signals: { label: string; value: string; bad: boolean; hint: string }[] = [
    { label: "Round-trip volume", value: `${Math.round(f.roundTripShare)}%`, bad: f.roundTripShare >= 50, hint: `${f.roundTrippers} wallet${f.roundTrippers === 1 ? "" : "s"} cycling the same dollars in and out` },
    { label: "Top 3 wallets", value: `${Math.round(f.top3Share)}%`, bad: f.top3Share >= 70, hint: "of the volume in the sample" },
    { label: "Trade sizes", value: f.sizeSpread === undefined ? "—" : f.sizeSpread < 0.15 ? "uniform" : "varied", bad: f.sizeSpread !== undefined && f.sizeSpread < 0.15, hint: "same-size trades again and again look like a bot" },
    {
      label: "Traders vs holders",
      value: h24 ? `${h24.traders ?? h24.buyers} vs ${holderCount ?? "?"}` : "—",
      bad: Boolean(h24 && holderCount !== undefined && (h24.traders ?? h24.buyers) >= 15 && holderCount <= Math.max(3, (h24.traders ?? h24.buyers) / 5)),
      hint: "traded in 24h vs hold now",
    },
  ];
  const bad = signals.filter((x) => x.bad).length;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className={`rounded-2xl p-5 ring-1 sm:p-6 ${bad >= 2 ? "bg-[#ff5f52]/[0.07] ring-[#ff5f52]/30" : "bg-[var(--panel-2)] ring-[var(--line)]"}`}>
        <div className="text-[12px] font-semibold uppercase tracking-[0.08em] muted">Is the volume real?</div>
        <p className="mt-2 text-[17px] font-semibold leading-snug tracking-tight sm:text-[19px]">
          {bad >= 2 ? "Looks fake: the same wallets are trading with themselves." : bad === 1 ? "Some wash-trading signs. Watch it." : "Looks organic."}
        </p>
        <p className="mt-1 text-[13px] muted">
          From the last {f.sampled} trades ({money(f.volumeUsd)}){f.since ? ` since ${date(f.since)}` : ""}: {f.traders} wallets, {money(f.buyUsd)} bought, {money(f.sellUsd)} sold.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {signals.map((x) => (
            <div key={x.label} className="rounded-xl bg-[var(--panel-2)] px-3.5 py-3 ring-1 ring-[var(--line)]">
              <div className="text-[12px] muted">{x.label}</div>
              <div className={`mt-0.5 text-[18px] font-semibold tracking-tight ${x.bad ? "text-[#ff5f52]" : ""}`}>{x.value}</div>
              <div className="mt-0.5 text-[11.5px] leading-snug muted">{x.hint}</div>
            </div>
          ))}
        </div>
      </div>

      {f.windows.length > 0 && (
        <div className="overflow-x-auto rounded-2xl ring-1 ring-[var(--line)]">
          <table className="table-x w-full">
            <thead>
              <tr>
                <th>Window</th>
                <th className="text-right">Buys</th>
                <th className="text-right">Sells</th>
                <th className="text-right">Buyers</th>
                <th className="text-right">Sellers</th>
                <th className="text-right">Volume</th>
              </tr>
            </thead>
            <tbody>
              {f.windows.map((w) => (
                <tr key={w.key}>
                  <td className="font-medium">{w.key.replace("m", "").replace("h", "")}{w.key.startsWith("m") ? " min" : " h"}</td>
                  <td className="text-right">{w.buys}</td>
                  <td className="text-right">{w.sells}</td>
                  <td className="text-right">{w.buyers}</td>
                  <td className={`text-right ${w.sellers > 2 * Math.max(1, w.buyers) && w.sellers >= 10 ? "text-[#ff5f52]" : ""}`}>{w.sellers}</td>
                  <td className="text-right">{w.volumeUsd !== undefined ? money(w.volumeUsd) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div>
        <div className="mb-2 px-1 text-[12.5px] font-semibold uppercase tracking-[0.08em] muted">Insiders in the recent trades</div>
        {f.insiders.length ? (
          <div className="overflow-x-auto rounded-2xl ring-1 ring-[var(--line)]">
            <table className="table-x w-full">
              <thead>
                <tr>
                  <th>Wallet</th>
                  <th>Who</th>
                  <th className="text-right">Trades</th>
                  <th className="text-right">Bought</th>
                  <th className="text-right">Sold</th>
                </tr>
              </thead>
              <tbody>
                {f.insiders.map((i) => (
                  <tr key={i.wallet} className={i.sellUsd > i.buyUsd ? "bg-[#ff5f52]/[0.05]" : ""}>
                    <td><Addr address={i.wallet} chain={chain} /></td>
                    <td><Badge tone={i.role === "dev" ? "red" : "slate"}>{ROLE[i.role]}{i.cluster ? ` ${i.cluster}` : ""}</Badge></td>
                    <td className="text-right">{i.trades}</td>
                    <td className="text-right">{money(i.buyUsd)}</td>
                    <td className={`text-right ${i.sellUsd > 0 ? "text-[#ff5f52]" : ""}`}>{money(i.sellUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-1 text-[14px] muted">No dev, linked or sniper wallets in the recent trades.</p>
        )}
      </div>

      {f.topTraders.length > 0 && (
        <div>
          <div className="mb-2 px-1 text-[12.5px] font-semibold uppercase tracking-[0.08em] muted">Biggest recent traders</div>
          <div className="overflow-x-auto rounded-2xl ring-1 ring-[var(--line)]">
            <table className="table-x w-full">
              <thead>
                <tr>
                  <th>Wallet</th>
                  <th className="text-right">Buys / sells</th>
                  <th className="text-right">Bought</th>
                  <th className="text-right">Sold</th>
                  <th className="text-right">Holds now</th>
                </tr>
              </thead>
              <tbody>
                {f.topTraders.map((t) => (
                  <tr key={t.wallet}>
                    <td>
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <Addr address={t.wallet} chain={chain} />
                        {t.role && <Badge tone={t.role === "dev" ? "red" : "slate"}>{ROLE[t.role]}</Badge>}
                      </span>
                    </td>
                    <td className="text-right">{t.buys} / {t.sells}</td>
                    <td className="text-right">{money(t.buyUsd)}</td>
                    <td className="text-right">{money(t.sellUsd)}</td>
                    <td className="text-right">{t.holdsPercent !== undefined ? pct(t.holdsPercent, 2) : <span className="muted">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="px-1 text-[12.5px] muted">Trades from GeckoTerminal. Insiders are matched against the dev wallets, linked holder groups, launch snipers and wallets funded by the dev&apos;s funder.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------- creator

export function CreatorCard({ c }: { c?: CreatorInfo }) {
  if (!c?.profile) return null;
  const p = c.profile;
  const fc = c.username ? `https://farcaster.xyz/${c.username}` : undefined;
  const spam = p.spamLabel === 0 ? "likely spammy" : p.spamLabel === 1 ? "spam status unsure" : p.spamLabel === 2 ? "not spammy" : undefined;
  return (
    <div className="border-b line p-4 sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        {c.pfp ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.pfp} alt="" className="h-14 w-14 rounded-full object-cover ring-1 ring-[var(--line)]" />
        ) : (
          <div className="h-14 w-14 rounded-full bg-[var(--panel-2)] ring-1 ring-[var(--line)]" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[18px] font-semibold tracking-tight">{c.displayName ?? c.username ?? `FID ${c.fid}`}</span>
            {c.username && (
              <a href={fc} target="_blank" rel="noreferrer" className="text-[14px] muted hover:text-[var(--text)]">
                @{c.username} <ExternalLink size={11} className="mb-0.5 inline" />
              </a>
            )}
            {spam && <Badge tone={p.spamLabel === 0 ? "red" : "slate"}>{spam}</Badge>}
            {p.x && (
              <a href={`https://x.com/${p.x}`} target="_blank" rel="noreferrer">
                <Badge tone="slate">X @{p.x} verified</Badge>
              </a>
            )}
            {c.fid && <Badge tone="slate">FID {c.fid.toLocaleString()}</Badge>}
          </div>
          {p.bio && <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed muted">{p.bio}</p>}
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-[var(--line)] ring-1 ring-[var(--line)] sm:grid-cols-3 lg:grid-cols-6">
        <IntelTile k="Followers" v={p.followers.toLocaleString()} bad={p.followers < 50} />
        <IntelTile k="Following" v={p.following.toLocaleString()} bad={p.following >= 1000 && p.followers / Math.max(1, p.following) < 0.1} />
        <IntelTile k="Wallets" v={`${p.ethWallets.length}`} sub="all checked as dev wallets" />
        <IntelTile k="Casts (30 days)" v={`${p.casts.last30d}`} sub={p.casts.last ? `last ${ago(p.casts.last)}` : "never"} />
        <IntelTile k="Avg likes" v={`${p.casts.avgLikes}`} sub={`${p.casts.avgRecasts} recasts avg`} bad={p.followers >= 2000 && p.casts.sampled >= 10 && p.casts.avgLikes < 1} />
        <IntelTile k="About this token" v={`${p.casts.aboutToken} cast${p.casts.aboutToken === 1 ? "" : "s"}`} sub={`of the last ${p.casts.sampled}`} />
      </div>
      {p.casts.topAboutToken && (
        <a
          href={c.username ? `https://farcaster.xyz/${c.username}/${p.casts.topAboutToken.hash.slice(0, 10)}` : fc}
          target="_blank"
          rel="noreferrer"
          className="mt-4 block rounded-2xl bg-[var(--panel-2)] px-4 py-3 ring-1 ring-[var(--line)] transition hover:ring-[#ffffff]/30"
        >
          <div className="text-[12px] muted">Their top cast about it · {p.casts.topAboutToken.likes} likes · {date(p.casts.topAboutToken.at)}</div>
          <p className="mt-1 text-[14px] leading-relaxed">“{p.casts.topAboutToken.text.trim()}{p.casts.topAboutToken.text.length >= 200 ? "…" : ""}”</p>
        </a>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- who profited

const ROLE_T: Record<string, string> = { dev: "dev", sniper: "sniper", linked: "linked", split: "got split tokens" };

export function TradersView({ t, chain }: { t?: TraderAnalysis; chain: ChainKey }) {
  if (!t) return null;
  return (
    <div className="space-y-4 border-b line p-4 sm:p-6">
      <div className="rounded-2xl bg-[var(--panel-2)] p-5 ring-1 ring-[var(--line)] sm:p-6">
        <div className="text-[12px] font-semibold uppercase tracking-[0.08em] muted">Who made money</div>
        <p className="mt-2 text-[17px] font-semibold leading-snug tracking-tight sm:text-[19px]">
          {t.linkedWinners >= 3
            ? `${t.linkedWinners} of the top ${t.top.length} winners are tied to insiders or each other.`
            : t.insiderProfit >= 1000
              ? `The dev's side is up ${money(t.insiderProfit)}.`
              : t.linkedWinners
                ? `${t.linkedWinners} top winner${t.linkedWinners > 1 ? "s" : ""} tied to insiders. The rest look independent.`
                : "The biggest winners look independent."}
        </p>
        <p className="mt-1 text-[13px] muted">
          {t.swaps.toLocaleString()} swaps priced{t.complete ? " (the full history)" : " (from launch)"} · {t.wallets} traders · {t.profitable} in profit · {t.losing} at a loss
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Total profit taken", money(t.totalProfit), `top 10 took ${Math.round(t.top10Share)}%`, false],
            ["Total lost", money(t.totalLoss), `by ${t.losing} wallets`, false],
            ["Dev side profit", t.insiderProfit > 0 ? money(t.insiderProfit) : "none", t.insiderProfit > 0 ? "dev + wallets tied to it" : "no profit seen from trades", t.insiderProfit >= 1000],
            ["Snipers PnL", money(t.sniperProfit), "launch-window buyers", false],
          ].map(([k, v, s, bad]) => (
            <div key={k as string} className="rounded-xl bg-[var(--panel-2)] px-3.5 py-3 ring-1 ring-[var(--line)]">
              <div className="text-[12px] muted">{k}</div>
              <div className={`mt-0.5 text-[18px] font-semibold tracking-tight ${bad ? "text-[#ff5f52]" : ""}`}>{v}</div>
              <div className="mt-0.5 text-[11.5px] leading-snug muted">{s}</div>
            </div>
          ))}
        </div>
      </div>

      {t.distributors.length > 0 && (
        <div className="rounded-2xl bg-[#ff5f52]/[0.07] p-4 ring-1 ring-[#ff5f52]/30">
          <div className="text-[13px] font-semibold">Split or airdrop dumps</div>
          <ul className="mt-2 space-y-1.5 text-[13.5px]">
            {t.distributors.map((d) => (
              <li key={d.address} className="flex flex-wrap items-center gap-1.5">
                <Addr address={d.address} chain={chain} label={d.isDev ? "DEV" : undefined} />
                <span className="muted">sent tokens to</span> <b>{d.recipients} wallets</b> <span className="muted">that sold</span> <b>{money(d.soldUsd)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <div className="mb-2 px-1 text-[12.5px] font-semibold uppercase tracking-[0.08em] muted">Most profitable traders, traced</div>
        <div className="overflow-x-auto rounded-2xl ring-1 ring-[var(--line)]">
          <table className="table-x w-full">
            <thead>
              <tr>
                <th>Wallet</th>
                <th className="text-right">PnL</th>
                <th className="text-right">In / out</th>
                <th className="text-right">Holding</th>
                <th>Funded by</th>
                <th>Ties</th>
              </tr>
            </thead>
            <tbody>
              {t.top.map((w) => (
                <tr key={w.address} className={w.links.some((x) => /dev/.test(x)) || w.role === "dev" ? "bg-[#ff5f52]/[0.05]" : ""}>
                  <td className="whitespace-nowrap">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <Addr address={w.address} chain={chain} />
                      {w.role && <Badge tone={w.role === "dev" ? "red" : "slate"}>{ROLE_T[w.role]}</Badge>}
                    </span>
                    <div className="mt-0.5 text-[12px] muted">{w.txCount !== undefined ? `${w.txCount.toLocaleString()} txs` : ""}{w.firstBuyAt ? ` · first buy ${ago(w.firstBuyAt)}` : ""}</div>
                  </td>
                  <td className="whitespace-nowrap text-right font-semibold">
                    {money(w.pnlUsd)}
                    {w.roi !== undefined && w.buyUsd >= 20 && <div className="text-[12px] font-normal muted">{w.roi >= 0 ? "+" : ""}{Math.round(w.roi * 100)}%</div>}
                  </td>
                  <td className="whitespace-nowrap text-right text-[13px]">
                    {money(w.buyUsd)} / {money(w.sellUsd)}
                    <div className="text-[12px] muted">{w.buys} buys · {w.sells} sells</div>
                  </td>
                  <td className="whitespace-nowrap text-right text-[13px]">{w.holdUsd >= 1 ? money(w.holdUsd) : <span className="muted">sold out</span>}</td>
                  <td className="whitespace-nowrap">{w.funder ? <Addr address={w.funder} chain={chain} /> : <span className="muted">—</span>}</td>
                  <td className="min-w-[200px] text-[12.5px] leading-snug">
                    {w.links.length ? w.links.map((x) => <div key={x} className={/dev/.test(x) ? "text-[#ff5f52]" : ""}>{x}</div>) : <span className="muted">none found</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 px-1 text-[12.5px] muted">PnL = sold + still held at today&apos;s price − bought, each swap priced at its minute on GeckoTerminal. Tokens moved between wallets keep what they cost.</p>
      </div>
    </div>
  );
}
