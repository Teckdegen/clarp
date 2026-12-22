/** Text people post when they share a scan. Short, plain, no hype. */
import type { TokenReport } from "./types";

const DOT: Record<string, string> = { "LOOKS LEGIT": "🟢", MIXED: "🟡", SKETCHY: "🟠", "LIKELY RUG": "🔴" };

export function shareUrl(r: TokenReport, origin: string) {
  return `${origin.replace(/\/+$/, "")}/token/${r.token.chain}/${r.token.address}`;
}

function headline(r: TokenReport) {
  const s = r.scores;
  const who = r.token.symbol ? `$${r.token.symbol}` : r.token.name || "this token";
  return `${who} scored ${s.total}/100 on Clarp ${DOT[s.verdict] ?? "⚪"} ${s.verdict.toLowerCase()}${r.coverage?.missing.length ? " (incomplete scan)" : ""}`;
}

const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

/** Telegram / anywhere: headline, up to 3 red flags (yellow if no reds), link. */
export function telegramText(r: TokenReport, url: string) {
  const reds = r.findings.filter((f) => f.severity === "red");
  const flags = (reds.length ? reds : r.findings.filter((f) => f.severity === "yellow")).slice(0, 3);
  const mark = reds.length ? "🚩" : "⚠️";
  return [headline(r), ...flags.map((f) => `${mark} ${cut(f.text, 120)}`), "", `check it yourself: ${url}`].join("\n");
}

/** X: must fit in 280 characters (links count as 23). Adds flags only while they fit. */
export function xText(r: TokenReport, url: string) {
  const LINK = 23;
  const reds = r.findings.filter((f) => f.severity === "red");
  const flags = (reds.length ? reds : r.findings.filter((f) => f.severity === "yellow")).slice(0, 2);
  const mark = reds.length ? "🚩" : "⚠️";
  const tail = `\n\ncheck it yourself 👇\n${url}`;
  const tailLen = tail.length - url.length + LINK;
  let body = headline(r);
  for (const f of flags) {
    const line = `\n${mark} ${cut(f.text, 90)}`;
    if (body.length + line.length + tailLen > 280) break;
    body += line;
  }
  return body + tail;
}
