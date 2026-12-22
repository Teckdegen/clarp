// What moved between two scans of the same token. Pure: both reports come from this browser.
import type { Finding, TokenReport } from "./types";
import { usd } from "./format";

export interface Change {
  text: string;
  tone: "red" | "green" | "plain";
}

const DAY = 86400_000;
const isFull = (r: TokenReport) => Boolean(r.coverage && !r.coverage.missing.length);

/** Same finding with different numbers or a different wallet is not a new finding. */
const shape = (f: Finding) => `${f.area}:${f.text.toLowerCase().replace(/0x[0-9a-f…]+/g, "#").replace(/[$]?\d[\d.,]*[kmb%]?/g, "#")}`;

/** Keep the saved report when a refresh comes back with fewer checks done. */
export function keepSaved(saved: TokenReport | undefined, next: TokenReport, now = Date.now()): boolean {
  if (!saved?.coverage || !next.coverage || saved.stamp !== next.stamp) return false;
  return next.coverage.checked < saved.coverage.checked && now - Date.parse(saved.scannedAt) < DAY;
}

export function changes(prev: TokenReport | undefined, next: TokenReport): Change[] {
  // only compare two full scans by the same engine, or missing data would show up as a change
  if (!prev || prev.stamp !== next.stamp || !isFull(prev) || !isFull(next)) return [];
  const out: Change[] = [];
  const score = next.scores.total - prev.scores.total;
  if (Math.abs(score) >= 3) out.push({ text: `Score ${prev.scores.total} → ${next.scores.total}`, tone: score < 0 ? "red" : "green" });

  const a = prev.token.market.marketCap;
  const b = next.token.market.marketCap;
  if (a && b && Math.abs(b / a - 1) >= 0.1) out.push({ text: `Market cap ${usd(a)} → ${usd(b)}`, tone: b < a ? "red" : "green" });

  const h0 = prev.holders?.holderCount;
  const h1 = next.holders?.holderCount;
  if (h0 && h1 && Math.abs(h1 - h0) >= Math.max(5, h0 * 0.03)) out.push({ text: `Holders ${h0.toLocaleString()} → ${h1.toLocaleString()}`, tone: "plain" });

  const s0 = prev.dev?.soldPercent;
  const s1 = next.dev?.soldPercent;
  if (s0 !== undefined && s1 !== undefined && s1 - s0 >= 1) out.push({ text: `Dev has now sent out ${s1.toFixed(0)}% of its tokens, was ${s0.toFixed(0)}%`, tone: "red" });

  const reds = (r: TokenReport) => r.findings.filter((f) => f.severity === "red");
  const before = new Set(reds(prev).map(shape));
  const after = new Set(reds(next).map(shape));
  for (const f of reds(next).filter((f) => !before.has(shape(f))).slice(0, 3)) out.push({ text: `New flag: ${f.text}`, tone: "red" });
  for (const f of reds(prev).filter((f) => !after.has(shape(f))).slice(0, 2)) out.push({ text: `Gone: ${f.text}`, tone: "green" });
  return out;
}
