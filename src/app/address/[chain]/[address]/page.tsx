"use client";
import { useParams } from "next/navigation";
import { IncompleteNote } from "@/components/ScanNotes";
import { useCallback, useEffect, useState } from "react";
import { Flag, FlagOff } from "lucide-react";
import { ScoreRing, StatRow, TextTabs, TokenHero } from "@/components/Uni";
import { LaunchChart, OutcomesCard } from "@/components/WalletDash";
import { Findings, NetworkView, LaunchesTable, SolanaView, StepLog, TraceView } from "@/components/sections";
import { BagsView } from "@/components/Bags";
import { ChainBadge, CopyButton } from "@/components/ui";
import { chainByKey, explorerAddress } from "@/lib/chains";
import { ago, shortAddr } from "@/lib/format";
import { addHistory, flagWallet, isStale, getFlagged, loadReport, saveReport, subscribe, unflagWallet } from "@/lib/store";
import type { BagsReport, WalletReport } from "@/lib/types";
import { useScan } from "@/lib/useScan";

type Tab = "launches" | "bags" | "trace" | "findings" | "log";

const DEV_LINE: Record<string, string> = {
  CLEAN: "Clean record.",
  MIXED: "Mixed record.",
  RISKY: "Risky dev.",
  RUGGER: "Serial rugger.",
};

export default function AddressPage() {
  const { chain, address } = useParams<{ chain: string; address: string }>();
  const [report, setReport] = useState<WalletReport>();
  const [picked, setTab] = useState<Tab>();
  const [bags, setBags] = useState<BagsReport>();
  const [bagsFailed, setBagsFailed] = useState(false);
  const [flagged, setFlaggedState] = useState(false);
  const { run, steps, running, error } = useScan<WalletReport>("wallet");

  const scan = useCallback(async () => {
    const r = await run(address);
    if (!r) return;
    setReport(r);
    setTab((cur) => (cur === "log" ? undefined : cur));
    await saveReport("wallet", r.chain, r.address, r);
    await addHistory({ kind: "wallet", chain: r.chain, address: r.address, devLabel: r.devLabel, total: r.devScore, at: r.scannedAt });
    if (r.devLabel === "RUGGER" && r.launches && r.launches.rugged + r.launches.dead >= 3) {
      await flagWallet(r.address, `serial launcher: ${r.launches.rugged + r.launches.dead}/${r.launches.analysed} rugged or dead`, "auto");
    }
  }, [address, chain, run]);

  useEffect(() => {
    let cancelled = false;
    loadReport<WalletReport>("wallet", chain, address).then(async (r) => {
      if (cancelled) return;
      if (r) setReport(r);
      // no rescan button: saved reports refresh when 15+ min old or when the server's keys/engine changed
      if (await isStale(r)) {
        if (!cancelled) scan();
      }
    });
    const sync = () => getFlagged().then((l) => setFlaggedState(l.some((f) => f.address === address.toLowerCase())));
    sync();
    const unsub = subscribe(sync);
    return () => {
      cancelled = true;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chain, address]);

  useEffect(() => {
    const ctrl = new AbortController();
    setBags(undefined);
    setBagsFailed(false);
    fetch(`/api/bags?address=${address}`, { signal: ctrl.signal })
      .then(async (r) => (r.ok ? setBags(await r.json()) : setBagsFailed(true)))
      .catch((e) => e.name !== "AbortError" && setBagsFailed(true));
    return () => ctrl.abort();
  }, [address]);

  // a wallet that never launched anything is a holder: lead with what it holds
  const holder = report?.launches?.total === 0 && Boolean(bags?.total);
  const tab: Tab = picked ?? (holder ? "findings" : "launches");
  const c = chainByKey(report?.chain ?? chain);

  async function toggleFlag() {
    if (flagged) await unflagWallet(address);
    else {
      const reason = prompt("Why are you flagging this wallet?", "known rugger") ?? "";
      if (!reason) return;
      await flagWallet(address, reason, "manual");
    }
  }

  const l = report?.launches;
  const bad = l ? l.rugged + l.dead : 0;
  const tr = report?.trace;
  const mixHigh = tr?.mixer?.some((m) => m.level === "high");
  const mixMaybe = tr?.mixer?.some((m) => m.level === "possible");
  const funding = tr?.ruggerHop ? `rugger ${tr.ruggerHop} hop${tr.ruggerHop > 1 ? "s" : ""} back` : mixHigh ? "mixer" : mixMaybe ? "maybe mixed" : tr ? "clean" : "—";
  const score = report?.devScore ?? 0;
  const label: Record<string, { text: string; cls: string }> = {
    CLEAN: { text: "Clean record", cls: "bg-[#40b66b]/15 text-[#40b66b]" },
    MIXED: { text: "Mixed record", cls: "bg-[#f5a623]/15 text-[#f5a623]" },
    RISKY: { text: "Risky dev", cls: "bg-[#ff5f52]/15 text-[#ff5f52]" },
    RUGGER: { text: "Serial rugger", cls: "bg-[#ff5f52]/15 text-[#ff5f52]" },
  };
  const lb = report ? label[report.devLabel] ?? { text: report.devLabel, cls: "bg-white/[0.08]" } : undefined;

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <TokenHero
        name={shortAddr(address, 6, 4)}
        symbol={holder ? "Wallet" : "Dev wallet"}
        seed={address}
        ring={
          <>
            <span className="sm:hidden">
              <ScoreRing score={report?.devScore} label={report?.coverage?.missing.length ? "Incomplete" : lb?.text} size={76} pending={!report} />
            </span>
            <span className="hidden sm:block">
              <ScoreRing score={report?.devScore} label={report?.coverage?.missing.length ? "Incomplete" : lb?.text} size={116} pending={!report} />
            </span>
          </>
        }
      />
      <div className="mt-6 border-t line" />

      {error && !running && !report ? (
        <div className="mt-8">
          <h2 className="font-sans text-[20px] font-medium">Couldn&apos;t scan this wallet.</h2>
          <p className="mt-2 font-sans text-[14px] text-[var(--muted)]">{error}</p>
          <button onClick={scan} className="mt-4 h-9 rounded-full bg-[#1f5bd8] px-5 text-[13.5px] font-medium transition hover:brightness-110">
            Try again
          </button>
        </div>
      ) : !report ? (
        <div className="mt-8 space-y-4">
          {/* bags load in seconds, the dev scan takes longer */}
          {bags && bags.total > 0 && (
            <div className="overflow-hidden glass rounded-2xl">
              <BagsView b={bags} />
            </div>
          )}
          <div className="overflow-hidden glass rounded-2xl">
            <StepLog steps={steps} running />
          </div>
        </div>
      ) : (
        <div className="mt-8">
          <div className="min-w-0 space-y-10">
            <IncompleteNote c={report.coverage} running={running} onRetry={scan} />
            {holder ? (
              <div className="overflow-hidden glass rounded-2xl">
                <BagsView b={bags} />
              </div>
            ) : (
              <LaunchChart r={report} />
            )}
            <StatRow
              items={[
                { k: "Launches", v: l?.total ?? "—" },
                { k: "Rugged or dead", v: l ? bad : "—", tone: bad ? "red" : undefined },
                { k: "Still alive", v: l?.alive ?? "—", tone: l?.alive ? "green" : undefined },
                { k: "Funding", v: funding, tone: tr?.ruggerHop || mixHigh || mixMaybe ? "red" : tr ? "green" : undefined },
              ]}
            />
            <div className="grid gap-6 md:grid-cols-[300px_1fr] md:items-start">
              <OutcomesCard r={report} />
              <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5 font-sans text-[12.5px] text-[var(--muted)]">
                  <ChainBadge chain={report.chain} />
                  <span className="mono">{shortAddr(address, 6, 4)}</span>
                  <CopyButton text={address} />
                  {c && (
                    <a href={explorerAddress(c, address)} target="_blank" rel="noreferrer" className="hover:text-white">
                      explorer ↗
                    </a>
                  )}
                  <button onClick={toggleFlag} className="inline-flex h-7 items-center gap-1 rounded-full border line px-2.5 text-[11.5px] transition hover:text-white">
                    {flagged ? <FlagOff size={11} /> : <Flag size={11} />}
                    {flagged ? "Unflag" : "Flag as rugger"}
                  </button>
                </div>
                <p className="font-sans text-[13px] leading-relaxed text-[var(--muted)]">
                  {l ? `${l.total} launches found across ${l.chainsChecked.length} chains. ${bad ? `${bad} rugged or died.` : "None rugged or died."}` : "No launches found."}
                  {tr ? ` Funding trail: ${funding}.` : ""}
                </p>
                <button onClick={() => setTab("findings")} className="font-sans text-[13px] text-[var(--muted)] transition hover:text-white">
                  See all {report.findings.length} findings →
                </button>
              </div>
            </div>

            <section className="scroll-mt-20" id="details">
              <TextTabs<Tab>
                tabs={[
                  { id: "launches", label: "Launches" },
                  // already at the top of the page for a holder
                  ...(holder ? [] : [{ id: "bags" as const, label: bags?.total ? `Bags ${bags.total}` : "Bags" }]),
                  { id: "trace", label: "Funding" },
                  { id: "findings", label: "Findings" },
                  { id: "log", label: running ? "Log ●" : "Log" },
                ]}
                value={tab}
                onChange={setTab}
              />
              <div className="mt-4 overflow-x-auto glass rounded-2xl">
                {tab === "log" ? (
                  <StepLog steps={steps} running={running} />
                ) : tab === "findings" ? (
                  <Findings findings={report.findings} />
                ) : tab === "bags" ? (
                  <BagsView b={bags} error={bagsFailed} />
                ) : tab === "launches" ? (
                  <><LaunchesTable l={report.launches} /><SolanaView s={report.solana} /></>
                ) : (
                  <>
                    <TraceView t={report.trace} />
                    <NetworkView nets={report.network} trace={report.trace} chainHint={report.chain} />
                  </>
                )}
              </div>
            </section>
          </div>

        </div>
      )}
    </div>
  );
}
