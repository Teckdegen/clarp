// Which of the checks that can move a score actually got their data.
// A check that couldn't be read takes nothing off, so without this a broken scan looks safer than a full one.
import type { Coverage, FundingTrace, HolderAnalysis, LaunchHistory, Scores, TraderAnalysis } from "../types";
import { verdictOf } from "./score";

/** Highest total an incomplete scan can show: never "looks legit". */
export const PARTIAL_CAP = 69;

function build(checks: [string, boolean][]): Coverage {
  return { checked: checks.filter(([, ok]) => ok).length, total: checks.length, missing: checks.filter(([, ok]) => !ok).map(([k]) => k) };
}

const launchesRead = (l: LaunchHistory | undefined, chain: string) =>
  Boolean(l && (l.chainsChecked as string[]).includes(chain) && !l.notes.some((n) => n.startsWith("Clanker lookup failed")));
const traceRead = (t?: FundingTrace) => Boolean(t && t.nodes.length > 1);

export function tokenCoverage(p: {
  chain: string;
  holders?: HolderAnalysis;
  devSells?: unknown;
  launches?: LaunchHistory;
  trace?: FundingTrace;
  traders?: TraderAnalysis;
  network?: unknown;
}): Coverage {
  const history = (p.holders?.transfersRead ?? 0) > 0;
  return build([
    ["holder list", Boolean(p.holders)],
    ["transfer history", history],
    // with no transfers readable, "dev received nothing" is a guess
    ["dev's buys and sells", Boolean(p.devSells) && history],
    ["dev's past launches", launchesRead(p.launches, p.chain)],
    ["who funded the dev", traceRead(p.trace)],
    // only a gap when there was a funder to look into
    ...(traceRead(p.trace) ? ([["who else the funders paid", Boolean(p.network)]] as [string, boolean][]) : []),
    ["who made money", Boolean(p.traders)],
  ]);
}

export function walletCoverage(chain: string, launches?: LaunchHistory, trace?: FundingTrace): Coverage {
  return build([
    ["past launches", launchesRead(launches, chain)],
    ["who funded this wallet", traceRead(trace)],
  ]);
}

/** Keep an incomplete scan from claiming a token is fine. */
export function applyCoverage(scores: Scores, c: Coverage): Scores {
  if (!c.missing.length || scores.total <= PARTIAL_CAP) return scores;
  return { ...scores, total: PARTIAL_CAP, verdict: verdictOf(PARTIAL_CAP) };
}
