"use client";
// Bubble map: top holders + most profitable traders + the wallets that funded or fed them.
// Bubbles are sized by share held (holders) or profit (traders); lines are funding / token transfers.
// Layout is a small deterministic force simulation, no libraries.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ChainKey } from "@/lib/chains";
import type { TokenReport } from "@/lib/types";

type Kind = "holder" | "trader" | "funder" | "source";
interface Node {
  id: string;
  kind: Kind;
  r: number;
  percent?: number;
  pnl?: number;
  dev?: boolean;
  tags: string[];
  x: number;
  y: number;
  vx: number;
  vy: number;
  group?: number;
}
interface Edge {
  a: string;
  b: string;
  kind: "funded" | "tokens";
}

const W = 960;
const H = 620;
const PALETTE = ["#ffffff", "#6b6b6b", "#b3b3b3", "#f7a531", "#ffffff", "#9b9b9b"];
const DANGER = "#ff5f52";

function build(report: TokenReport) {
  const nodes = new Map<string, Node>();
  const edges: Edge[] = [];
  const devSet = new Set((report.dev?.wallets ?? []).map((w) => w.address.toLowerCase()));
  const add = (id: string, kind: Kind, r: number, extra: Partial<Node> = {}) => {
    const cur = nodes.get(id);
    if (cur) {
      cur.r = Math.max(cur.r, r);
      if (kind === "holder" || (kind === "trader" && cur.kind !== "holder")) cur.kind = cur.kind === "funder" || cur.kind === "source" ? kind : cur.kind;
      Object.assign(cur, Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined)));
      cur.tags = [...new Set([...cur.tags, ...(extra.tags ?? [])])];
      return cur;
    }
    const n: Node = { id, kind, r, tags: [], x: 0, y: 0, vx: 0, vy: 0, dev: devSet.has(id), ...extra };
    nodes.set(id, n);
    return n;
  };
  const people = (report.holders?.holders ?? []).filter((h) => !h.isContract && !h.tags.some((t) => /infra|pool|burn|locker|vault/.test(t))).slice(0, 40);
  for (const h of people) add(h.address, "holder", 7 + Math.sqrt(Math.max(0, h.percent)) * 9, { percent: h.percent, tags: h.tags });
  for (const t of report.traders?.top ?? []) add(t.address, "trader", Math.min(34, 6 + Math.sqrt(Math.max(0, t.pnlUsd) / 50) * 2.4), { pnl: t.pnlUsd, tags: t.links.length ? ["linked"] : [] });
  for (const d of report.traders?.distributors ?? []) {
    add(d.address, "source", 10, { tags: ["split source"] });
    for (const m of d.members.slice(0, 24)) {
      add(m, "trader", 4.5, { tags: ["got tokens"] });
      edges.push({ a: d.address, b: m, kind: "tokens" });
    }
  }
  // funders shared by 2+ bubbles (or the dev) become their own bubbles
  const funderOf = new Map<string, string>();
  for (const h of people) if (h.funder) funderOf.set(h.address, h.funder);
  for (const t of report.traders?.top ?? []) if (t.funder) funderOf.set(t.address, t.funder);
  const count = new Map<string, number>();
  for (const f of funderOf.values()) count.set(f, (count.get(f) ?? 0) + 1);
  for (const [a, f] of funderOf) {
    if (nodes.has(f) || (count.get(f) ?? 0) >= 2 || devSet.has(f)) {
      add(f, "funder", 5, { tags: ["funder"] });
      edges.push({ a: f, b: a, kind: "funded" });
    }
  }
  for (const h of people) if (h.acquiredFrom && nodes.has(h.acquiredFrom)) edges.push({ a: h.acquiredFrom, b: h.address, kind: "tokens" });
  for (const t of report.traders?.top ?? []) if (t.receivedFrom && nodes.has(t.receivedFrom) && !edges.some((e) => e.a === t.receivedFrom && e.b === t.address)) edges.push({ a: t.receivedFrom, b: t.address, kind: "tokens" });

  // connected groups
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    adj.set(e.a, [...(adj.get(e.a) ?? []), e.b]);
    adj.set(e.b, [...(adj.get(e.b) ?? []), e.a]);
  }
  let g = 0;
  for (const n of nodes.values()) {
    if (n.group !== undefined || !adj.has(n.id)) continue;
    const stack = [n.id];
    const members: Node[] = [];
    while (stack.length) {
      const id = stack.pop() as string;
      const m = nodes.get(id);
      if (!m || m.group !== undefined) continue;
      m.group = g;
      members.push(m);
      stack.push(...(adj.get(id) ?? []));
    }
    if (members.length < 2) for (const m of members) m.group = undefined;
    else g++;
  }
  return { nodes: [...nodes.values()], edges, groups: g };
}

function layout(nodes: Node[], edges: Edge[]) {
  // deterministic start: golden-angle spiral, biggest in the middle
  const sorted = [...nodes].sort((a, b) => b.r - a.r);
  sorted.forEach((n, i) => {
    const a = i * 2.39996;
    const d = 18 * Math.sqrt(i + 1);
    n.x = W / 2 + Math.cos(a) * d;
    n.y = H / 2 + Math.sin(a) * d;
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // Fruchterman-Reingold style: ideal spacing grows with the canvas / bubble count
  const k = Math.sqrt((W * H) / Math.max(1, nodes.length)) * 0.55;
  for (let it = 0; it < 360; it++) {
    const alpha = 1 - it / 360;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) (dx = 0.1), (dy = 0.1), (d2 = 0.02);
        const d = Math.sqrt(d2);
        const min = a.r + b.r + 6;
        const push = ((k * k) / d) * 0.02 * alpha + (d < min ? (min - d) * 0.5 : 0);
        const fx = (dx / d) * push;
        const fy = (dy / d) * push;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }
    for (const e of edges) {
      const a = byId.get(e.a);
      const b = byId.get(e.b);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const pull = ((d - (a.r + b.r + 16)) / d) * 0.08;
      a.vx += dx * pull;
      a.vy += dy * pull;
      b.vx -= dx * pull;
      b.vy -= dy * pull;
    }
    for (const n of nodes) {
      const gr = n.group === undefined ? 2.2 : 1;
      n.vx += (W / 2 - n.x) * 0.004 * gr;
      n.vy += (H / 2 - n.y) * 0.007 * gr;
      n.x += n.vx * 0.6;
      n.y += n.vy * 0.6;
      n.vx *= 0.55;
      n.vy *= 0.55;
      n.x = Math.max(n.r + 4, Math.min(W - n.r - 4, n.x));
      n.y = Math.max(n.r + 4, Math.min(H - n.r - 4, n.y));
    }
  }
}

const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n) >= 1000 ? `${(Math.abs(n) / 1000).toFixed(1)}K` : Math.round(Math.abs(n))}`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function BubbleMap({ report, chain }: { report: TokenReport; chain: ChainKey }) {
  const { nodes, edges, groups } = useMemo(() => {
    const g = build(report);
    layout(g.nodes, g.edges);
    return g;
  }, [report]);
  const [hover, setHover] = useState<string | null>(null);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const near = useMemo(() => {
    if (!hover) return null;
    const s = new Set([hover]);
    for (const e of edges) if (e.a === hover || e.b === hover) s.add(e.a).add(e.b);
    return s;
  }, [hover, edges]);
  if (nodes.length < 2) return <div className="p-6 text-[14px] muted">Not enough holders or traders to map yet.</div>;

  const danger = (n: Node) => n.dev || n.tags.some((t) => /dev|bundle|split source/.test(t));
  const fill = (n: Node) => {
    if (danger(n)) return DANGER;
    if (n.group !== undefined) return PALETTE[n.group % PALETTE.length];
    return "#333333";
  };
  const h = hover ? byId.get(hover) : undefined;
  const linkedCount = nodes.filter((n) => n.group !== undefined && n.kind !== "funder").length;

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-[0.08em] muted">Bubble map</div>
          <p className="mt-1 text-[15px] font-semibold tracking-tight">
            {groups ? `${groups} connected group${groups > 1 ? "s" : ""} · ${linkedCount} wallets tied together` : "No wallets tied together"}
          </p>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] muted">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#b3b3b3]" /> holder (size = share)</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-[#b3b3b3]" /> top trader (size = profit)</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-[#6b6b6b]" /> funder</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: DANGER }} /> dev / bundle / split source</span>
        </div>
      </div>
      <div className="relative overflow-hidden rounded-2xl bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.05),transparent_70%)] ring-1 ring-[var(--line)]">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" onMouseLeave={() => setHover(null)}>
          <defs>
            <radialGradient id="bm-gloss" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.55" />
              <stop offset="45%" stopColor="#fff" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#000" stopOpacity="0.35" />
            </radialGradient>
          </defs>
          {edges.map((e, i) => {
            const a = byId.get(e.a);
            const b = byId.get(e.b);
            if (!a || !b) return null;
            const on = !near || (near.has(e.a) && near.has(e.b));
            return (
              <line
                key={i}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={danger(a) || danger(b) ? DANGER : "#ffffff"}
                strokeOpacity={on ? (near ? 0.8 : 0.28) : 0.05}
                strokeWidth={near && on ? 1.6 : 1}
                strokeDasharray={e.kind === "funded" ? "3 4" : undefined}
              />
            );
          })}
          {nodes.map((n) => {
            const on = !near || near.has(n.id);
            const hollow = n.kind === "trader" && n.percent === undefined;
            return (
              <Link key={n.id} href={`/address/${chain}/${n.id}`}>
                <g opacity={on ? 1 : 0.18} onMouseEnter={() => setHover(n.id)} className="cursor-pointer transition-opacity">
                  {n.kind === "funder" ? (
                    <circle cx={n.x} cy={n.y} r={n.r} fill="#ffffff" stroke={danger(n) ? DANGER : "#6b6b6b"} strokeDasharray="2 2" strokeWidth={1.4} />
                  ) : hollow ? (
                    <circle cx={n.x} cy={n.y} r={n.r} fill={fill(n)} fillOpacity={0.14} stroke={fill(n)} strokeWidth={1.6} />
                  ) : (
                    <>
                      <circle cx={n.x} cy={n.y} r={n.r} fill={fill(n)} fillOpacity={n.group === undefined && !danger(n) ? 0.9 : 1} />
                      <circle cx={n.x} cy={n.y} r={n.r} fill="url(#bm-gloss)" />
                    </>
                  )}
                  {n.r >= 18 && n.percent !== undefined && (
                    <text x={n.x} y={n.y + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill={danger(n) || n.group !== undefined ? "#111" : "#ffffff"} className="pointer-events-none select-none">
                      {n.percent.toFixed(1)}%
                    </text>
                  )}
                </g>
              </Link>
            );
          })}
        </svg>
        {h && (
          <div
            className="pointer-events-none absolute rounded-xl bg-black/85 px-3 py-2 text-[12.5px] shadow-xl ring-1 ring-[var(--line)] backdrop-blur"
            style={{ left: `${Math.min(78, (h.x / W) * 100)}%`, top: `${Math.min(80, (h.y / H) * 100)}%`, transform: "translate(12px, 12px)" }}
          >
            <div className="font-mono text-[12px]">{short(h.id)}</div>
            <div className="mt-0.5 muted">
              {[
                h.dev ? "dev wallet" : undefined,
                h.percent !== undefined ? `holds ${h.percent.toFixed(2)}%` : undefined,
                h.pnl !== undefined ? `PnL ${money(h.pnl)}` : undefined,
                h.kind === "funder" ? "funded the wallets it touches" : undefined,
                h.kind === "source" ? "handed out tokens that got sold" : undefined,
                ...h.tags.filter((t) => !["funder", "split source"].includes(t)),
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 px-1 text-[12.5px] muted">Dashed lines: who funded whom. Solid lines: tokens sent wallet to wallet. Hover a bubble to light up its links; click to open the wallet.</p>
    </div>
  );
}
