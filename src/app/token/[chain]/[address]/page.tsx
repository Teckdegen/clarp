"use client";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AtSign, ExternalLink, LineChart, ScanSearch } from "lucide-react";
import { IncompleteNote, SameTickerList, SinceLast } from "@/components/ScanNotes";
import { ShareMenu } from "@/components/Share";
import { AlertButton, AlertFeed, useSellAlerts } from "@/components/SellAlerts";
import { ExitCheck } from "@/components/ExitCheck";
import { OfficialNote, OfficialToken } from "@/components/Official";
import { CheckPanel, LinkChips, PriceChart, ScoreRing, StatRow, TextTabs, TokenHero, XLogo, VolumeSplit, money, profit, verdictOf } from "@/components/Uni";
import { BubbleMap } from "@/components/BubbleMap";
import { CreatorCard, Findings, FlowView, TradersView, NetworkView, HoldersTable, LaunchesTable, SolanaView, StepLog, TechView, TraceView } from "@/components/sections";
import { Addr, Badge, Box, ChainBadge, CopyButton, KV, Row, Stat } from "@/components/ui";
import { chainByKey, explorerToken } from "@/lib/chains";
import { changes, keepSaved } from "@/lib/diff";
import { ago, shortAddr, signedPct, usd } from "@/lib/format";
import { addHistory, flagWallet, isStale, loadReport, saveReport } from "@/lib/store";
import { isOfficial } from "@/lib/official";
import { isUnlisted, UNLISTED_LINE } from "@/lib/unlisted";
import type { TokenReport } from "@/lib/types";
import { useScan } from "@/lib/useScan";

type Tab = "overview" | "findings" | "holders" | "map" | "trading" | "dev" | "trace" | "tech" | "launch" | "log";

const VERDICT_LINE: Record<string, string> = {
  "LOOKS LEGIT": "Looks legit.",
  MIXED: "Mixed signals.",
  SKETCHY: "Sketchy.",
  "LIKELY RUG": "Likely a rug.",
};

const SPLIT_COLORS = { creator: "#e8e8e4", dividends: "#9a9a96", burn: "#5e5e5b", integrator: "#353533" };

/** A dev who sold without making money still sold: say so instead of a bare "none". */
function insiderText(t: NonNullable<TokenReport["traders"]>) {
  return t.insiderProfit <= 0 && (t.devSold ?? 0) >= 1 ? `none, dev sold ${money(t.devSold)}` : profit(t.insiderProfit);
}

/** "basescan.org" -> "Basescan", "etherscan.io" -> "Etherscan" */
function explorerName(href: string) {
  try {
    const h = new URL(href).hostname.replace(/^www\./, "").split(".")[0];
    return h.charAt(0).toUpperCase() + h.slice(1);
  } catch {
    return "Explorer";
  }
}

export default function TokenPage() {
  const { chain, address } = useParams<{ chain: string; address: string }>();
  if (isUnlisted(address))
    return (
      <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6">
        <h1 className="font-sans text-[26px] font-medium tracking-[-0.02em]">Not available</h1>
        <p className="mt-2 font-sans text-[14.5px] text-[var(--muted)]">{UNLISTED_LINE}</p>
      </div>
    );
  // our own token is never scanned or scored
  return isOfficial(chain, address) ? <OfficialToken /> : <ScanPage chain={chain} address={address} />;
}

function ScanPage({ chain, address }: { chain: string; address: string }) {
  const [report, setReport] = useState<TokenReport>();
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("holders");
  const [kept, setKept] = useState(false);
  const [autoFlagged, setAutoFlagged] = useState<string>();
  const { run, steps, running, error } = useScan<TokenReport>("token");
  const alerts = useSellAlerts(report);

  const scan = useCallback(async () => {
    const prev = await loadReport<TokenReport>("token", chain, address);
    const r = await run(address, chain);
    if (!r) return;
    // a refresh that read less than the scan we already have would only make the score wrong
    if (prev && keepSaved(prev, r)) {
      setReport(prev);
      setKept(true);
      return;
    }
    setKept(false);
    if (prev) {
      const c = changes(prev, r);
      if (c.length) r.since = { at: prev.scannedAt, changes: c };
    }
    setReport(r);
    setTab((cur) => (cur === "log" ? "holders" : cur));
    await saveReport("token", r.token.chain, r.token.address, r);
    await addHistory({
      kind: "token",
      chain: r.token.chain,
      address: r.token.address,
      name: r.token.name,
      symbol: r.token.symbol,
      image: r.token.image,
      verdict: r.scores.verdict,
      total: r.scores.total,
      holdersLabel: r.scores.holdersLabel,
      devLabel: r.scores.devLabel,
      techLabel: r.scores.techLabel,
      marketCap: r.token.market.marketCap,
      at: r.scannedAt,
    });
    // Grow the local rugger list: a dev with a serial-rug record gets flagged automatically.
    if (r.dev && r.scores.devLabel === "RUGGER" && r.launches && r.launches.rugged + r.launches.dead >= 3) {
      const added = await flagWallet(r.dev.primary, `serial launcher: ${r.launches.rugged + r.launches.dead}/${r.launches.analysed} rugged or dead ($${r.token.symbol})`, "auto");
      if (added) setAutoFlagged(r.dev.primary);
    }
  }, [address, chain, run]);

  useEffect(() => {
    let cancelled = false;
    loadReport<TokenReport>("token", chain, address).then(async (r) => {
      if (cancelled) return;
      setLoaded(true);
      if (r) setReport(r);
      // no rescan button: saved reports refresh when 15+ min old or when the server's keys/engine changed
      if (await isStale(r)) {
        if (!cancelled) scan();
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chain, address]);

  const c = chainByKey(chain);
  const t = report?.token;
  const s = report?.scores;
  const v5 = t?.v5;
  const failed = !running && !report && error;

  const go = (id: Tab) => {
    setTab(id);
    requestAnimationFrame(() => document.getElementById("details")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const reds = report?.findings.filter((f) => f.severity === "red").length ?? 0;
  const candles = report?.traders?.chart?.candles ?? [];
  const athPrice = candles.length ? Math.max(...candles.map((x) => x.h)) : undefined;
  const vd = s ? verdictOf(s.verdict) : undefined;
  // the name is known seconds into a scan, so a copycat warning doesn't have to wait for the rest
  const early = steps.find((x) => x.id === "resolve")?.detail?.match(/^(.*) \(\$(.*)\) on /);
  const partial = Boolean(report?.coverage?.missing.length);
  const site = t?.links.find((l) => /website|site|web/i.test(l.type))?.url;
  const twitter = t?.links.find((l) => /twitter|x$/i.test(l.type))?.url;
  const tabs: { id: Tab; label: string }[] = [
    { id: "holders", label: "Holders" },
    { id: "trading", label: "Traders" },
    { id: "findings", label: "Findings" },
    { id: "map", label: "Bubble map" },
    { id: "trace", label: "Funding" },
    { id: "dev", label: "Dev" },
    { id: "tech", label: "Tech" },
    { id: "launch", label: "Launch" },
    { id: "log", label: running ? "Log ●" : "Log" },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <TokenHero
        name={t?.name ?? (running ? "Reading token…" : "Token")}
        symbol={t?.symbol ? `$${t.symbol}` : undefined}
        image={t?.image}
        seed={address}
        actions={
          report && s ? (
            <div className="flex flex-wrap items-center gap-2">
              <ShareMenu r={report} />
              {alerts.who.size > 0 && <AlertButton on={alerts.on} toggle={alerts.toggle} />}
            </div>
          ) : undefined
        }
        ring={
          <>
            <span className="sm:hidden">
              <ScoreRing score={s?.total} label={partial ? "Incomplete" : vd?.text} size={76} pending={!s} />
            </span>
            <span className="hidden sm:block">
              <ScoreRing score={s?.total} label={partial ? "Incomplete" : vd?.text} size={116} pending={!s} />
            </span>
          </>
        }
      />
      <div className="mt-6 border-t line" />

      <OfficialNote chain={chain} address={address} symbol={t?.symbol ?? early?.[2]} name={t?.name ?? early?.[1]} />

      {report && <AlertFeed r={report} a={alerts} />}

      {autoFlagged && (
        <div className="mt-6 glass rounded-2xl px-4 py-3 font-sans text-[13px] text-[var(--muted)]">
          Dev wallet {shortAddr(autoFlagged)} was added to your flagged list as a serial launcher.
        </div>
      )}

      {failed ? (
        <div className="mt-8">
          <h2 className="font-sans text-[20px] font-medium">Can&apos;t scan this one.</h2>
          <p className="mt-2 font-sans text-[14px] text-[var(--muted)]">{error}</p>
          <button onClick={scan} className="mt-4 h-9 rounded-full bg-[#1f5bd8] px-5 text-[13.5px] font-medium transition hover:brightness-110">
            Try again
          </button>
        </div>
      ) : !report || !s || !t ? (
        <div className="mt-8 overflow-hidden glass rounded-2xl">
          <StepLog steps={steps} running={running || !loaded} />
        </div>
      ) : (
        <div className="mt-8">
          <div className="min-w-0 space-y-10">
            <IncompleteNote c={report.coverage} running={running} onRetry={scan} />
            <PriceChart r={report} />

            <StatRow
              items={[
                { k: "Liquidity", v: money(t.market.liquidityUsd) },
                { k: "Market cap", v: money(t.market.marketCap) },
                { k: "Holders", v: (report.holders?.holderCount ?? t.market.holders)?.toLocaleString() ?? "—" },
                { k: "All-time high", v: athPrice ? usd(athPrice) : "—" },
              ]}
            />

            <VolumeSplit r={report} />

            <StatRow
              items={[
                { k: "Top 10 hold", v: report.holders ? `${report.holders.top10ExInfra.toFixed(1)}%` : "not read", tone: (report.holders?.top10ExInfra ?? 0) >= 40 ? "red" : undefined },
                { k: "Linked wallets", v: report.holders?.transfersRead ? `${report.holders.linkedPercent.toFixed(1)}%` : "not read", tone: (report.holders?.linkedPercent ?? 0) >= 10 ? "red" : undefined },
                { k: "Dev bought at launch", v: t.v5?.launchBuy ? `${t.v5.launchBuy.percentSupply.toFixed(1)}%` : "none", tone: (t.v5?.launchBuy?.percentSupply ?? 0) >= 5 ? "red" : undefined },
                { k: "Insider profit", v: report.traders ? insiderText(report.traders) : "not read", tone: (report.traders?.insiderProfit ?? 0) > 0 ? "green" : undefined },
              ]}
            />

            <ExitCheck r={report} />

            <SinceLast since={report.since} />

            <CheckPanel r={report} onFindings={() => go("findings")} onTab={(x) => go(x)} />

            <SameTickerList s={report.sameTicker} symbol={t.symbol} />

            <section>
              <h2 className="font-sans text-[20px] font-medium tracking-[-0.02em]">About</h2>
              <p className="mt-3 max-w-[640px] font-sans text-[13.5px] leading-relaxed text-[var(--muted)]">
                {t.description?.trim() || "No token description."}
                {t.creator?.username && (
                  <>
                    {" "}
                    Launched by{" "}
                    <a href={`https://farcaster.xyz/${t.creator.username}`} target="_blank" rel="noreferrer" className="text-white hover:underline">
                      @{t.creator.username}
                    </a>
                    .
                  </>
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 font-sans text-[12.5px] text-[var(--muted)]">
                <ChainBadge chain={chain} />
                <span className="mono">{shortAddr(address, 6, 4)}</span>
                <CopyButton text={address} />
                <span>· scanned {ago(report.scannedAt)}</span>
                {kept && <span>· last refresh was incomplete, showing the full scan</span>}
                {running && <span className="text-white">· updating…</span>}
              </div>
              <div className="mt-4">
                <LinkChips
                  links={[
                    ...(c ? [{ label: explorerName(explorerToken(c, address)), href: explorerToken(c, address) }] : []),
                    { label: "Clanker", href: `https://www.clanker.world/clanker/${address}` },
                    ...(t.market.dexUrl ? [{ label: "Chart", href: t.market.dexUrl }] : []),
                    ...(site ? [{ label: "Website", href: site }] : []),
                    ...(twitter ? [{ label: "X", href: twitter, icon: <XLogo size={14} /> }] : []),
                  ]}
                />
              </div>
            </section>


            <section id="details" className="scroll-mt-20">
              <TextTabs<Tab> tabs={tabs} value={tab === "overview" ? "holders" : tab} onChange={setTab} />
              <div className="mt-4 overflow-x-auto glass rounded-2xl">
            {tab === "log" ? (
              steps.length || running ? (
                <StepLog steps={steps} running={running} />
              ) : (
                <div className="p-5 font-sans text-[14px] text-[var(--muted)]">
                  {report?.errors.length ? (
                    <ul className="space-y-1">
                      {report.errors.map((e, i) => (
                        <li key={i} className="text-[#ff5f52]">
                          <b>{e.step}:</b> {e.message}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    "Loaded from your history. Rescan to watch a fresh run."
                  )}
                </div>
              )
            ) : !report ? (
              <StepLog steps={steps} running={running} />
            ) : tab === "findings" ? (
              <Findings findings={report.findings} />
            ) : tab === "holders" || tab === "overview" ? (
              <HoldersTable h={report.holders} chain={report.token.chain} />
            ) : tab === "trading" ? (
              <>
                <TradersView t={report.traders} chain={report.token.chain} />
                <FlowView f={report.flow} holderCount={report.holders?.holderCount} chain={report.token.chain} />
              </>
            ) : tab === "map" ? (
              <BubbleMap report={report} chain={report.token.chain} />
            ) : tab === "dev" ? (
              <>
                <CreatorCard c={report.token.creator} />
                <LaunchesTable l={report.launches} current={report.token.address} />
                <SolanaView s={report.solana} />
              </>
            ) : tab === "trace" ? (
              <><TraceView t={report.trace} /><NetworkView nets={report.network} trace={report.trace} chainHint={chain} /></>
            ) : tab === "launch" ? (
              <LaunchView t={report.token} chain={report.token.chain} />
            ) : (
              <TechView t={report.tech} />
            )}
              </div>
            </section>
          </div>

        </div>
      )}
    </div>
  );
}

function LaunchView({ t, chain }: { t: TokenReport["token"]; chain: string }) {
  const v5 = t.v5;
  if (!v5) return <div className="p-6 font-sans text-[14px] text-[var(--muted)]">No v5 launch config found.</div>;
  return (
          <div>
            <div className="grid grid-cols-2 lg:grid-cols-4 [&>*]:border-b [&>*]:border-r [&>*]:border-[var(--line)]">
              <Stat k="Buy tax" v={v5 ? `${v5.buyTax.toFixed(1)}%` : "—"} />
              <Stat k="Sell tax" v={v5 ? `${v5.sellTax.toFixed(1)}%` : "—"} tone={v5 && v5.sellTax >= 8 ? "amber" : undefined} />
              <Stat
                k="Dev launch buy"
                v={v5?.launchBuy ? `${v5.launchBuy.percentSupply.toFixed(v5.launchBuy.percentSupply < 1 ? 2 : 1)}%` : "none"}
                tone={v5?.launchBuy ? (v5.launchBuy.percentSupply >= 5 ? "red" : v5.launchBuy.percentSupply >= 2 ? "amber" : undefined) : "green"}
              />
              <Stat k="Anti-snipe" v={v5 ? (v5.antiSnipe ? "on" : "off") : "—"} tone={v5 ? (v5.antiSnipe ? "green" : "amber") : undefined} />
            </div>
            {v5 && (
              <div className="grid gap-8 border-t line p-5 sm:p-7 lg:grid-cols-2 lg:gap-12">
                <div>
                  <div className="font-sans text-[12px] font-medium uppercase tracking-[0.05em] text-[var(--muted)]">Where the tax goes</div>
                  <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-[var(--panel-2)]">
                    {(Object.keys(SPLIT_COLORS) as (keyof typeof SPLIT_COLORS)[]).map((k) =>
                      v5.split[k] > 0 ? <div key={k} style={{ width: `${v5.split[k]}%`, background: SPLIT_COLORS[k] }} /> : null,
                    )}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 font-sans text-[13px]">
                    {(Object.keys(SPLIT_COLORS) as (keyof typeof SPLIT_COLORS)[]).map((k) => (
                      <span key={k} className={`inline-flex items-center gap-1.5 ${v5.split[k] > 0 ? "" : "opacity-40"}`}>
                        <span className="h-2 w-2 rounded-full" style={{ background: SPLIT_COLORS[k] }} />
                        {k} {v5.split[k]}%
                      </span>
                    ))}
                  </div>
                  <div className="mt-4 space-y-2">
                    {v5.recipients.map((r) => (
                      <div key={r.address + r.share} className="flex flex-col gap-1 text-[14px] sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                        <Addr address={r.address} chain={chain} label={r.isCreator ? "creator" : "reward recipient"} />
                        <span className="font-sans text-[13.5px] text-[var(--muted)]">{r.share}% of creator share</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <Row k="Launch buy">{v5.launchBuy ? `${v5.launchBuy.eth.toFixed(4)} ETH → ${Math.round(v5.launchBuy.tokens).toLocaleString()} tokens` : "none"}</Row>
                  <Row k="Launch buy to">{v5.launchBuy?.recipient ? <Addr address={v5.launchBuy.recipient} chain={chain} /> : "—"}</Row>
                  <Row k="Creator">{t.creator?.username ? `@${t.creator.username}${t.creator.fid ? ` · fid ${t.creator.fid}` : ""}` : "anonymous"}</Row>
                  <Row k="Launched via">{v5.launchedVia ?? "—"}</Row>
                  <Row k="Holder dividends">{v5.dividendsEnabled ? "on" : "off"}</Row>
                  <Row k="Metadata editable">{v5.metadataEditable ? "yes" : "no"}</Row>
                </div>
              </div>
            )}
          </div>
  );
}
