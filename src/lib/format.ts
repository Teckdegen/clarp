export function usd(n?: number): string {
  if (n === undefined || n === null || !isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (abs >= 1) return `$${n.toFixed(2)}`;
  if (abs === 0) return "$0";
  if (abs >= 0.001) return `$${n.toPrecision(3)}`;
  // tiny prices: $0.0₅401 (subscript = number of extra zeros)
  const zeros = Math.floor(-Math.log10(abs));
  const digits = Math.round(abs * 10 ** (zeros + 3)).toString().slice(0, 3);
  const sub = String(zeros).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]).join("");
  return `${n < 0 ? "-" : ""}$0.0${sub}${digits}`;
}

export function pct(n?: number, digits = 1): string {
  if (n === undefined || n === null || !isFinite(n)) return "—";
  return `${n.toFixed(digits)}%`;
}

export function signedPct(n?: number): string {
  if (n === undefined || n === null || !isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
}

export function shortAddr(a?: string, head = 6, tail = 4): string {
  if (!a) return "";
  return a.length > head + tail + 1 ? `${a.slice(0, head)}…${a.slice(-tail)}` : a;
}

export function ago(iso?: string): string {
  if (!iso) return "—";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return `${Math.max(0, Math.round(s))}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 60) return `${Math.round(s / 86400)}d ago`;
  if (s < 86400 * 730) return `${Math.round(s / (86400 * 30))}mo ago`;
  return `${(s / (86400 * 365)).toFixed(1)}y ago`;
}

export function date(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
