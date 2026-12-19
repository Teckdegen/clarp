"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, type LucideIcon } from "lucide-react";
import { chainByKey, explorerAddress, type ChainKey } from "@/lib/chains";
import { shortAddr } from "@/lib/format";

/** A section in the thriverr style: line icon, small label, optional serif title, then content. */
export function Section({ icon: Icon, label, title, right, children, className = "" }: { icon?: LucideIcon; label: string; title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rise ${className}`}>
      <div className="mb-5 flex items-end justify-between gap-4 px-1 sm:mb-6">
        <div>
          <div className="flex items-center gap-2 font-sans text-[14px] font-medium">
            {Icon && <Icon size={16} strokeWidth={1.5} />}
            {label}
          </div>
          {title && <h2 className="serif mt-1.5 text-[28px] leading-tight sm:text-[36px]">{title}</h2>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Card({ title, right, children, className = "", bodyClass = "p-5" }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <div className={`panel overflow-hidden ${className}`}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-3 border-b line px-5 py-3.5">
          <h3 className="font-sans text-[14px] font-medium">{title}</h3>
          {right}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </div>
  );
}

type Tone = "green" | "red" | "orange" | "amber" | "blue" | "slate" | "violet";

const NEUTRAL = "bg-[var(--panel-2)] text-[var(--text)]/80 ring-[var(--line)]";
const TONES: Record<Tone, string> = {
  green: NEUTRAL,
  orange: NEUTRAL,
  amber: NEUTRAL,
  blue: NEUTRAL,
  violet: NEUTRAL,
  slate: "bg-[var(--panel-2)] text-[var(--muted)] ring-[var(--line)]",
  red: "bg-[#ff5f52]/10 text-[#ff5f52] ring-[#ff5f52]/25",
};

export function Badge({ tone = "slate", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-sans text-[12px] font-medium ring-1 ring-inset ${TONES[tone]} ${className}`}>{children}</span>;
}

export function toneOf(label?: string): Tone {
  switch (label) {
    case "OK":
    case "CLEAN":
    case "REAL":
    case "LOOKS LEGIT":
    case "ALIVE":
      return "green";
    case "MIXED":
      return "amber";
    case "SKETCHY":
    case "RISKY":
    case "WEAK":
    case "DEAD":
      return "orange";
    case "RIGGED":
    case "RUGGER":
    case "FAKE":
    case "LIKELY RUG":
    case "RUGGED":
      return "red";
    case "TOO_NEW":
      return "blue";
    default:
      return "slate";
  }
}

export function LabelBadge({ label, className }: { label?: string; className?: string }) {
  if (!label) return null;
  return (
    <Badge tone={toneOf(label)} className={className}>
      {label.replace("_", " ")}
    </Badge>
  );
}

export function scoreColor(score: number) {
  return score >= 65 ? "#40b66b" : score >= 45 ? "#ffffff" : score >= 25 ? "#f7a531" : "#ff5f52";
}

export function ScoreBar({ score }: { score: number | null }) {
  return (
    <div className="h-[3px] w-full overflow-hidden rounded-full bg-[var(--panel-2)]">
      {score !== null && <div className="h-full rounded-full bg-[var(--text)]/80" style={{ width: `${score}%`, transition: "width .8s ease" }} />}
    </div>
  );
}

export function CopyButton({ text, className = "" }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      title="Copy"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      className={`inline-flex items-center text-[var(--muted)] transition hover:text-[var(--text)] ${className}`}
    >
      {done ? <Check size={12.5} /> : <Copy size={12.5} />}
    </button>
  );
}

export function ChainBadge({ chain }: { chain: ChainKey | string }) {
  const c = chainByKey(chain);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--panel-2)] px-2 py-0.5 font-sans text-[12px] font-medium text-[var(--muted)] ring-1 ring-inset ring-[var(--line)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--text)]/60" />
      {c?.name ?? chain}
    </span>
  );
}

/** Address with link to its wallet page, copy button and explorer link. */
export function Addr({ address, chain, full = false, label, noLink = false }: { address: string; chain: ChainKey | string; full?: boolean; label?: string | null; noLink?: boolean }) {
  const c = chainByKey(chain);
  const text = full ? address : shortAddr(address);
  return (
    <span className="inline-flex items-center gap-1.5">
      {noLink ? (
        <span className="mono text-[13.5px]">{text}</span>
      ) : (
        <Link href={`/address/${chain}/${address}`} className="mono text-[13.5px] underline decoration-[#ffffff]/25 underline-offset-4 transition hover:decoration-[#ffffff]">
          {text}
        </Link>
      )}
      {label && <span className="font-sans text-[12.5px] text-[var(--muted)]">{label}</span>}
      <CopyButton text={address} />
      {c && (
        <a href={explorerAddress(c, address)} target="_blank" rel="noreferrer" title="Open in explorer" className="text-[var(--muted)] transition hover:text-[var(--text)]">
          <ExternalLink size={11.5} />
        </a>
      )}
    </span>
  );
}

/** Segmented pill tabs: active tab is the off-white pill. */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number | string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto border-b line px-2 sm:px-3">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-3.5 font-sans text-[13.5px] font-medium transition ${value === t.id ? "border-[var(--paper)] text-[var(--text)]" : "border-transparent text-[var(--muted)] hover:text-[var(--text)]"}`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 rounded-md bg-[var(--panel-2)] px-1.5 py-0.5 text-[11.5px] text-[var(--muted)]">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Explorer-style card: a titled header bar over a body. */
export function Box({ title, right, children, className = "" }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`panel overflow-hidden ${className}`}>
      <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
        <div className="font-sans text-[15.5px] font-medium tracking-tight">{title}</div>
        {right && <div className="font-sans text-[12.5px] text-[var(--muted)]">{right}</div>}
      </div>
      {children}
    </div>
  );
}

/** Explorer-style label / value row. */
export function KV({ k, children, hint, tone }: { k: ReactNode; children: ReactNode; hint?: ReactNode; tone?: "bad" | "warn" | "good" }) {
  return (
    <div className="grid grid-cols-[minmax(108px,42%)_1fr] items-baseline gap-3 border-b line px-5 py-2.5 text-[13px] last:border-0">
      <div className="flex items-center gap-1.5 font-sans text-[13px] text-[var(--muted)]">
        {tone && <span className={`h-2 w-2 shrink-0 rounded-full ${tone === "bad" ? "bg-[#ff5f52]" : tone === "warn" ? "bg-[#f7a531]" : "bg-[#40b66b]"}`} />}
        {k}
      </div>
      <div className={`min-w-0 font-sans text-[13.5px] ${tone === "bad" ? "text-[#ff5f52]" : ""}`}>
        <span className="font-medium">{children}</span>
        {hint && <span className="ml-1.5 text-[12.5px] text-[var(--muted)]">{hint}</span>}
      </div>
    </div>
  );
}

export function Stat({ k, v, tone }: { k: string; v: ReactNode; tone?: "red" | "green" | "amber" }) {
  const color = tone === "red" ? "text-[#ff5f52]" : "";
  return (
    <div className="px-5 py-5 sm:px-6 sm:py-6">
      <div className="font-sans text-[12px] font-medium uppercase tracking-[0.05em] text-[var(--muted)]">{k}</div>
      <div className={`serif mt-2 text-[26px] leading-none sm:text-[30px] ${color}`}>{v}</div>
    </div>
  );
}

export function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b line py-3 text-[14.5px] last:border-0">
      <div className="font-sans text-[13.5px] text-[var(--muted)]">{k}</div>
      <div className="min-w-0 truncate text-right">{children}</div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-5 py-12 text-center font-sans text-[14px] text-[var(--muted)]">{children}</div>;
}

export function Spinner({ size = 14, light = false }: { size?: number; light?: boolean }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-[1.5px] ${light ? "border-[var(--line)] border-t-white" : "border-[var(--line)] border-t-[var(--text)]"}`}
      style={{ width: size, height: size }}
    />
  );
}

/** Big score dial: a 270° arc that fills with the score, number in the middle. */
export function ScoreDial({ score, label = "out of 100", size = 220, pending = false }: { score: number; label?: string; size?: number; pending?: boolean }) {
  const r = 88;
  const len = 2 * Math.PI * r * 0.75; // 270° arc
  const color = pending ? "rgba(22,23,42,.25)" : scoreColor(score);
  return (
    <div className={`relative ${pending ? "animate-pulse" : ""}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" className="h-full w-full -rotate-[225deg]" aria-hidden>
        <circle cx="100" cy="100" r={r} fill="none" stroke="rgba(22,24,48,.07)" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${len} 999`} />
        <circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${(len * Math.max(0, Math.min(100, score))) / 100} 999`}
          style={{ filter: `drop-shadow(0 0 10px ${color}66)`, transition: "stroke-dasharray 1s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="serif leading-none" style={{ color, fontSize: size * 0.42 }}>
          {pending ? "··" : score}
        </span>
        <span className="mt-1 font-sans text-[12px] font-medium uppercase tracking-[0.1em] text-[var(--muted)]">{label}</span>
      </div>
    </div>
  );
}
