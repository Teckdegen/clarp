// Wallet / dev profile scan: launches everywhere, rug record, funding trace, reputation.
import { chainByKey, type Chain, type ChainKey } from "../chains";
import { goplusAddressFlags } from "../sources/goplus";
import type { LocalLists, WalletReport } from "../types";
import { launchHistory } from "./launches";
import { scoreDev } from "./score";
import { devLabel } from "./score";
import { guarded, SCAN_BUDGET_MS, step, type Emit, type StepCtx } from "./step";
import { traceAuto, traceChains } from "./trace";
import { scanStamp } from "../stamp";
import { walletCoverage } from "./coverage";
import { warmIndex } from "../sources/deployers";
import { funderNetworks, scoreNetworks } from "./network";
import { scoreSolana, solanaDetail, solanaHistory } from "./solana";

export async function scanWallet(address: string, chainHint: ChainKey | undefined, lists: LocalLists, send: Emit): Promise<WalletReport> {
  const emit = guarded(send);
  warmIndex(); // background: keeps the Clanker launcher index fresh for the funder checks
  const ctx: StepCtx = { emit, errors: [], deadline: Date.now() + SCAN_BUDGET_MS };
  let chain: Chain = chainByKey(chainHint ?? "base")!;
  const a = address.toLowerCase();

  const launches = await step(ctx, "launches", "Launch history (all chains)", async (done) => {
    const h = await launchHistory([a], {
      onProgress: (m) => emit({ t: "step", id: "launches", label: "Launch history (all chains)", status: "run", detail: m }),
    });
    done(`${h.total} launches · ${h.rugged} rugged · ${h.dead} dead · ${h.alive} alive`, h.rugged + h.dead > h.alive ? "warn" : "ok");
    return h;
  });

  const solana = await step(ctx, "solana", "Solana & pump.fun launches", async (done) => {
    const s = await solanaHistory([a], [], (m) => emit({ t: "step", id: "solana", label: "Solana & pump.fun launches", status: "run", detail: m }));
    done(solanaDetail(s), s.wallets.some((w) => w.isRugger) ? "warn" : s.wallets.length || !s.failed.length ? "ok" : "skip");
    return s;
  });

  const trace = await step(ctx, "trace", "Funding trace (auto chain)", async (done) => {
    const r = await traceAuto(traceChains((launches?.launches ?? []).map((l) => l.chain), chainHint), a, lists, (m) =>
      emit({ t: "step", id: "trace", label: "Funding trace (auto chain)", status: "run", detail: m }),
    );
    if (!r) throw new Error("no readable history for this wallet yet");
    chain = r.chain;
    done(`${chain.name}: ${r.trace.ruggerHop ? `rugger ${r.trace.ruggerHop} hop(s) back` : r.trace.stoppedReason ?? "clean"}`, r.trace.ruggerHop ? "warn" : "ok");
    return r.trace;
  });

  const network =
    trace && trace.nodes.length > 1
      ? await step(ctx, "network", "Who else the funders paid", async (done) => {
          const nets = await funderNetworks(trace, { devWallets: [a], lists });
          const bad = nets.reduce((s, n) => s + n.ruggers, 0);
          done(nets.length ? `${nets.reduce((s, n) => s + n.totalFunded, 0)} funded wallets · ${bad} ruggers` : "no regular wallet in the funding trail to expand", bad ? "warn" : "ok");
          return nets;
        })
      : undefined;

  const goplusFlags =
    (await step(ctx, "goplus", "Reputation (GoPlus)", async (done) => {
      const f = await goplusAddressFlags(chain, a);
      done(f.length ? f.join(", ") : "no flags", f.length ? "warn" : "ok");
      return f;
    })) ?? [];

  const flagged = lists.flagged.some((f) => f.toLowerCase() === a);
  const ds = scoreDev({ primary: a, wallets: [{ address: a, role: "wallet" }], flagged, goplusFlags }, launches, trace);
  const ns = scoreNetworks(network);
  const ss = scoreSolana(solana);
  const coverage = walletCoverage(chainHint ?? "base", launches, trace);
  // an incomplete scan can't call a wallet clean
  const cap = coverage.missing.length ? 64 : 100;
  const score = Math.max(0, Math.min(cap, Math.round(ds.score + ns.devDelta + ss.devDelta)));
  const findings = [...ds.findings, ...ss.findings, ...ns.findings.filter((f) => f.area === "dev")];
  return {
    version: 1,
    stamp: scanStamp(),
    scannedAt: new Date().toISOString(),
    chain: chain.key,
    address: a,
    launches,
    solana,
    trace,
    network,
    goplusFlags,
    flagged,
    findings,
    devScore: score,
    devLabel: devLabel(score),
    coverage,
    errors: ctx.errors,
  };
}
