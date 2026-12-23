// The bot's reply: a compact token card. Pure text building, no network.
import { chainByKey, explorerToken } from "../chains";
import { isCopycat, isOfficial, OFFICIAL_LINE } from "../official";
import { siteUrl } from "../site";
import type { DexPair } from "../sources/market";
import type { Holder, TokenInfo, TokenReport } from "../types";

/** Telegram allows 1,024 visible characters under a photo. */
export const CAPTION_MAX = 1024;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Launchers pick names and tickers: no control or direction-flipping characters, and a sane length. */
const clean = (s: string | undefined, n: number) => {
  const t = [...(s ?? "").replace(/[\p{C}\s]+/gu, " ").trim()];
  return t.length > n ? `${t.slice(0, n - 1).join("").trimEnd()}…` : t.join("");
};
const link = (text: string, href: string) => `<a href="${esc(href)}">${esc(text)}</a>`;

export function compact(n?: number): string {
  if (n === undefined || !isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
}

export function age(iso: string | undefined, now = Date.now()): string {
  const m = iso ? Math.floor((now - Date.parse(iso)) / 60_000) : NaN;
  if (!isFinite(m)) return "—";
  if (m < 60) return `${Math.max(0, m)}m`;
  if (m < 48 * 60) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 1440)}d`;
}

const pct = (n: number) => `${n.toFixed(1)}%`;
const DOT: Record<string, string> = { "LOOKS LEGIT": "🟢", MIXED: "🟡", SKETCHY: "🟠", "LIKELY RUG": "🔴" };

export interface CardInput {
  token: TokenInfo;
  pair?: DexPair;
  /** quick holder list, used until the full scan is in */
  holders?: { count?: number; top: Pick<Holder, "address" | "percent">[] };
  report?: TokenReport;
  state: "scanning" | "done" | "failed" | "busy" | "own";
  now?: number;
  /** where the scan is, while it runs */
  progress?: { done: number; total: number; doing: string };
}

export const visibleLength = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot);/g, "x").length;

const safeUrl = (u?: string) => {
  try {
    const x = new URL(u ?? "");
    return x.protocol === "https:" ? x.href : undefined;
  } catch {
    return undefined;
  }
};

export const reportUrl = (t: Pick<TokenInfo, "chain" | "address">) => `${siteUrl()}/token/${t.chain}/${t.address}`;

function checks(r: TokenReport): string[] {
  const h = r.holders;
  const out: string[] = [];
  if (h?.transfersRead) {
    out.push(` └ 🔗 linked <code>${pct(h.linkedPercent)}</code>${h.bundle ? ` · 📦 bundle <code>${pct(h.bundle.heldPercent)}</code>` : ""}`);
    if (h.fresh) out.push(`🌱 Fresh wallets: <code>${h.fresh.count}</code> of ${h.fresh.sampled} · hold <code>${pct(h.fresh.percent)}</code>`);
  }
  const sold = r.dev?.soldPercent;
  if (h) out.push(`👨‍💻 Dev holds <code>${pct(h.devPercent)}</code>${sold !== undefined ? ` · moved out <code>${Math.round(sold)}%</code>` : ""}`);
  const l = r.launches;
  if (l) {
    const bad = l.rugged + l.dead;
    out.push(` └ launches <code>${l.total}</code> · dead or rugged <code>${bad}</code>`);
  }
  if (r.traders) {
    const p = r.traders.insiderProfit;
    out.push(`💰 Insider profit: ${p >= 1 ? `<code>$${compact(p)}</code>` : "none"}`);
  }
  return out;
}

/** The whole card as Telegram HTML, always short enough to sit under a photo. */
export function card(c: CardInput): string {
  const { token: t, pair, report: r } = c;
  const chain = chainByKey(t.chain);
  const own = isOfficial(t.chain, t.address);
  const m = t.market;
  const name = clean(t.name, 32) || "Token";
  const sym = `$${clean(t.symbol?.replace(/^\$+/, ""), 16)}`;
  const b = pair?.txns?.m5;
  const ch = pair?.priceChange?.m5;

  const head = [
    `🆕 <b>${link(name, reportUrl(t))}</b> - <b>${esc(sym)}</b>${own ? " ☑️" : ""}`,
    ...(own ? [`<b>${OFFICIAL_LINE}</b>`] : isCopycat(t) ? ["⚠️ <b>Not the official $CLARP</b>"] : []),
    `⏳ Launched @ Clanker V5 on ${esc(chain?.name ?? t.chain)}`,
    `💎 MC: <code>${compact(m.marketCap)}</code> · Liq: <code>${compact(m.liquidityUsd)}</code>`,
    `📊 Vol: <code>${compact(m.volume24h)}</code> · Age: <code>${age(t.deployedAt, c.now)}</code>`,
    ...(b || ch !== undefined ? [`📈 5M: <code>${(ch ?? 0).toFixed(1)}%</code> Ⓑ <code>${b?.buys ?? 0}</code> Ⓢ <code>${b?.sells ?? 0}</code>`] : []),
    "",
  ];

  const people = r?.holders ? r.holders.holders.filter((h) => !h.isContract && !h.tags.some((x) => /pool|burn|infra|locker|vault/.test(x))) : c.holders?.top;
  const top = people?.slice(0, 5) ?? [];
  const top10 = r?.holders ? r.holders.top10ExInfra : (people ?? []).slice(0, 10).reduce((s, h) => s + h.percent, 0);
  const count = r?.holders?.holderCount ?? c.holders?.count ?? m.holders;
  const body: string[] = [];
  if (top.length && chain) body.push(`👥 TH: ${top.map((h) => link(h.percent.toFixed(1), `${chain.explorer}/address/${h.address}`)).join("·")} [<code>${Math.round(top10)}%</code>]`);
  if (count !== undefined) body.push(`🤝 Holders: <code>${count.toLocaleString("en-US")}</code>`);

  const verdict: string[] = [];
  let flags: string[] = [];
  if (own) {
    // our own token isn't scanned, so there are no checks to show
  } else if (r) {
    body.push(...checks(r));
    const cov = r.coverage;
    const partial = cov && cov.checked < cov.total ? ` · ${cov.checked}/${cov.total} checks` : "";
    const reds = r.findings.filter((f) => f.severity === "red");
    verdict.push("", `${DOT[r.scores.verdict] ?? "⚪"} Clarp: <b>${r.scores.total}/100</b> · ${esc(r.scores.verdict.toLowerCase())}${partial}`);
    flags = reds.slice(0, 3).map((f) => ` └ ${esc(clean(f.text, 90))}`);
  } else if (c.state === "scanning") {
    const p = c.progress;
    verdict.push("", `🔎 <b>Scanning…</b>${p ? ` ${p.done} of ${p.total} · ${esc(p.doing)}` : ""}`, "This updates by itself, about 3 minutes");
  } else if (c.state === "busy") {
    verdict.push("", "🔎 Busy right now, open the full report below");
  } else {
    verdict.push("", "🔎 Couldn't finish the checks, open the full report below");
  }

  const find = (re: RegExp) => safeUrl(t.links.find((l) => re.test(l.type))?.url);
  const x = find(/twitter|^x$/i);
  const web = find(/web|site/i);
  const links = [
    chain && link("Explorer", explorerToken(chain, t.address)),
    link("Clanker", `https://www.clanker.world/clanker/${t.address}`),
    x && link("X", x),
    web && link("Web", web),
  ].filter(Boolean);
  const foot = ["", `<code>${t.address}</code>`, links.join(" · "), "", "<i>Not financial advice, dyor</i>"];

  // long names or findings must never push the card over the limit
  for (;;) {
    const text = [...head, ...body, ...verdict, ...flags, ...foot].join("\n");
    if (visibleLength(text) <= CAPTION_MAX || !flags.length) return text;
    flags = flags.slice(0, -1);
  }
}

/** ❌ deletes (only for whoever asked), ♻️ refreshes, the rest open pages. */
export function buttons(t: TokenInfo, askedBy: number) {
  const dex = safeUrl(t.market.dexUrl);
  return {
    inline_keyboard: [
      [
        { text: "❌", callback_data: `x:${askedBy}` },
        { text: "♻️", callback_data: `r:${t.address}` },
        ...(dex ? [{ text: "📈 Chart", url: dex }] : []),
        { text: isOfficial(t.chain, t.address) ? "Clarp" : "Full report", url: reportUrl(t) },
      ],
    ],
  };
}
