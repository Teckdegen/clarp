"use client";
import { usePathname } from "next/navigation";
import { useId, type CSSProperties } from "react";

/** Floating glossy 3D detective props in the page margins. Full strength on the home page, quieter elsewhere. */
export function Shapes() {
  const home = usePathname() === "/";
  const o = home ? 1 : 0.55;
  return (
    <div aria-hidden className="hidden md:block">
      <Float style={{ top: 96, right: "3vw", opacity: o }} delay={0}>
        <Magnifier size={home ? 170 : 130} />
      </Float>
      <Float style={{ bottom: 70, left: "2.5vw", opacity: o }} delay={-3}>
        <Fedora size={home ? 190 : 150} />
      </Float>
      <Float style={{ bottom: 110, right: "6vw", opacity: o }} delay={-5}>
        <Fingerprint size={home ? 96 : 78} />
      </Float>
      <Float style={{ top: 190, left: "5vw", opacity: o }} delay={-1.5}>
        <Pushpin size={home ? 70 : 56} />
      </Float>
    </div>
  );
}

function Float({ children, style, delay }: { children: React.ReactNode; style: CSSProperties; delay: number }) {
  return (
    <div className="shape" style={{ ...style, animationDelay: `${delay}s` }}>
      {children}
    </div>
  );
}

/** Soft blur used for glossy highlights. */
function Soft({ id, amount = 3 }: { id: string; amount?: number }) {
  return (
    <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation={amount} />
    </filter>
  );
}

/** Tube shading across a ring drawn as a thick stroke (inner/outer edges dark, middle lit). */
function TubeShade({ id, cx, cy, r, w }: { id: string; cx: number; cy: number; r: number; w: number }) {
  const inner = (r - w / 2) / (r + w / 2);
  const mid = (inner + 1) / 2;
  return (
    <radialGradient id={id} cx={cx} cy={cy} r={r + w / 2} gradientUnits="userSpaceOnUse">
      <stop offset={inner} stopColor="#000" stopOpacity=".38" />
      <stop offset={inner + (mid - inner) * 0.55} stopColor="#000" stopOpacity="0" />
      <stop offset={mid} stopColor="#fff" stopOpacity=".18" />
      <stop offset={mid + (1 - mid) * 0.5} stopColor="#000" stopOpacity="0" />
      <stop offset="1" stopColor="#000" stopOpacity=".42" />
    </radialGradient>
  );
}

/** Candy magnifying glass: rainbow donut rim, dark glass, sky-blue handle. */
export function Magnifier({ size = 160 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" fill="none">
      <defs>
        <linearGradient id={`${id}rim`} x1="25" y1="25" x2="140" y2="140" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7fd636" />
          <stop offset=".33" stopColor="#f6e84a" />
          <stop offset=".66" stopColor="#ff9b2f" />
          <stop offset="1" stopColor="#ef3f2d" />
        </linearGradient>
        <TubeShade id={`${id}tube`} cx={80} cy={80} r={50} w={24} />
        <radialGradient id={`${id}lens`} cx=".4" cy=".35" r=".8">
          <stop offset="0" stopColor="#3a4a78" />
          <stop offset=".6" stopColor="#141a33" />
          <stop offset="1" stopColor="#05070f" />
        </radialGradient>
        <linearGradient id={`${id}handle`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2f7fe6" />
          <stop offset=".45" stopColor="#8fd0ff" />
          <stop offset="1" stopColor="#2a6fd0" />
        </linearGradient>
        <Soft id={`${id}blur`} amount={3.2} />
        <Soft id={`${id}blur2`} amount={6} />
      </defs>
      {/* handle */}
      <g transform="rotate(-45 80 80)">
        <rect x="66" y="132" width="28" height="74" rx="14" fill={`url(#${id}handle)`} />
        <rect x="66" y="132" width="28" height="74" rx="14" fill="#000" opacity=".18" style={{ mixBlendMode: "multiply" }} />
        <rect x="73" y="140" width="6" height="58" rx="3" fill="#fff" opacity=".7" filter={`url(#${id}blur)`} />
      </g>
      {/* lens */}
      <circle cx="80" cy="80" r="40" fill={`url(#${id}lens)`} />
      <ellipse cx="66" cy="62" rx="16" ry="10" transform="rotate(-35 66 62)" fill="#fff" opacity=".55" filter={`url(#${id}blur2)`} />
      <ellipse cx="96" cy="98" rx="6" ry="3.5" transform="rotate(-45 96 98)" fill="#9fd4ff" opacity=".5" filter={`url(#${id}blur)`} />
      {/* rainbow donut rim */}
      <circle cx="80" cy="80" r="50" stroke={`url(#${id}rim)`} strokeWidth="24" />
      <circle cx="80" cy="80" r="50" stroke={`url(#${id}tube)`} strokeWidth="24" />
      <path d="M38 62a46 46 0 0 1 30-30" stroke="#fff" strokeOpacity=".85" strokeWidth="6" strokeLinecap="round" filter={`url(#${id}blur)`} />
      <path d="M118 112a46 46 0 0 1-18 14" stroke="#fff" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" filter={`url(#${id}blur)`} />
    </svg>
  );
}

/** Candy fedora: glossy violet felt, hot-pink band. */
export function Fedora({ size = 180 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  const crown = "M56 106c-2-22 2-46 10-60 8-14 22-18 34-12 6 3 14 3 20 0 12-6 26-2 34 12 8 14 12 38 10 60-18 8-38 11-54 11s-36-3-54-11z";
  return (
    <svg width={size} height={size * 0.72} viewBox="0 0 220 158" fill="none">
      <defs>
        <linearGradient id={`${id}brim`} x1="10" y1="96" x2="210" y2="136" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4b3bd6" />
          <stop offset=".45" stopColor="#8f7dff" />
          <stop offset="1" stopColor="#3326b0" />
        </linearGradient>
        <linearGradient id={`${id}crown`} x1="55" y1="30" x2="165" y2="118" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#b3a6ff" />
          <stop offset=".5" stopColor="#7462ff" />
          <stop offset="1" stopColor="#3a2bc4" />
        </linearGradient>
        <linearGradient id={`${id}band`} x1="56" y1="0" x2="164" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#d81b6f" />
          <stop offset=".4" stopColor="#ff7ab8" />
          <stop offset="1" stopColor="#c0125f" />
        </linearGradient>
        <radialGradient id={`${id}shade`} cx=".5" cy=".2" r=".9">
          <stop offset=".55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".35" />
        </radialGradient>
        <Soft id={`${id}blur`} amount={3} />
        <Soft id={`${id}blur2`} amount={7} />
      </defs>
      <ellipse cx="110" cy="124" rx="102" ry="26" fill="#1d1470" />
      <ellipse cx="110" cy="116" rx="102" ry="27" fill={`url(#${id}brim)`} />
      <path d="M20 112c24-14 60-19 90-19s66 5 90 19" stroke="#fff" strokeOpacity=".55" strokeWidth="4" strokeLinecap="round" filter={`url(#${id}blur)`} />
      <path d={crown} fill={`url(#${id}crown)`} />
      <path d={crown} fill={`url(#${id}shade)`} />
      <path d="M86 42c8 8 40 8 48 0" stroke="#2a1d9a" strokeOpacity=".55" strokeWidth="5" strokeLinecap="round" filter={`url(#${id}blur)`} />
      <ellipse cx="82" cy="62" rx="12" ry="22" transform="rotate(12 82 62)" fill="#fff" opacity=".5" filter={`url(#${id}blur2)`} />
      <path d="M57 88c18 7 36 10 53 10s35-3 53-10l1 18c-18 8-37 11-54 11s-36-3-54-11z" fill={`url(#${id}band)`} />
      <path d="M62 92c16 6 32 8 48 8" stroke="#fff" strokeOpacity=".6" strokeWidth="2.5" strokeLinecap="round" filter={`url(#${id}blur)`} />
    </svg>
  );
}

/** Fingerprint on a glossy coral-pink tile. Ridges are generated as broken ellipse arcs. */
export function Fingerprint({ size = 96 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  const ridges = Array.from({ length: 6 }, (_, i) => {
    const rx = 9 + i * 8.5;
    const ry = 11 + i * 9.5;
    const start = 200 - i * 6 + (i % 2) * 14;
    const end = 520 - i * 4 - (i % 3) * 18;
    return arc(80, 82, rx, ry, start, Math.min(end, start + 330));
  });
  return (
    <svg width={size} height={size} viewBox="0 0 160 160" fill="none">
      <defs>
        <linearGradient id={`${id}tile`} x1="10" y1="8" x2="150" y2="148" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffb36b" />
          <stop offset=".5" stopColor="#ff5f8f" />
          <stop offset="1" stopColor="#d9246b" />
        </linearGradient>
        <radialGradient id={`${id}edge`} cx=".5" cy=".45" r=".7">
          <stop offset=".7" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#7a0030" stopOpacity=".45" />
        </radialGradient>
        <Soft id={`${id}blur`} amount={2} />
        <Soft id={`${id}blur2`} amount={6} />
      </defs>
      <rect x="10" y="18" width="140" height="138" rx="40" fill="#8f0f45" />
      <rect x="10" y="8" width="140" height="140" rx="40" fill={`url(#${id}tile)`} />
      <rect x="10" y="8" width="140" height="140" rx="40" fill={`url(#${id}edge)`} />
      <ellipse cx="52" cy="34" rx="30" ry="12" transform="rotate(-20 52 34)" fill="#fff" opacity=".55" filter={`url(#${id}blur2)`} />
      <g stroke="#fff" strokeOpacity=".95" strokeWidth="5.5" strokeLinecap="round">
        {ridges.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}

function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number) {
  const pt = (a: number) => {
    const r = (a * Math.PI) / 180;
    return `${(cx + rx * Math.cos(r)).toFixed(1)} ${(cy + ry * Math.sin(r)).toFixed(1)}`;
  };
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${pt(a0)} A${rx} ${ry} 0 ${large} 1 ${pt(a1)}`;
}

/** Candy pushpin: glossy yellow-orange head, silver needle. */
export function Pushpin({ size = 64 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size * 1.4} viewBox="0 0 120 168" fill="none" style={{ rotate: "18deg" }}>
      <defs>
        <radialGradient id={`${id}head`} cx=".38" cy=".32" r=".8">
          <stop offset="0" stopColor="#fff59a" />
          <stop offset=".35" stopColor="#ffd23f" />
          <stop offset=".75" stopColor="#ff8a1f" />
          <stop offset="1" stopColor="#d9480f" />
        </radialGradient>
        <linearGradient id={`${id}neck`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d9480f" />
          <stop offset=".45" stopColor="#ffb347" />
          <stop offset="1" stopColor="#c23d0a" />
        </linearGradient>
        <linearGradient id={`${id}needle`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7d8794" />
          <stop offset=".5" stopColor="#f4f7fb" />
          <stop offset="1" stopColor="#6b7480" />
        </linearGradient>
        <Soft id={`${id}blur`} amount={3.5} />
      </defs>
      <path d="M57 98h6l-2 66h-2z" fill={`url(#${id}needle)`} />
      <ellipse cx="60" cy="96" rx="26" ry="9" fill={`url(#${id}neck)`} />
      <path d="M46 62h28l-6 32H52z" fill={`url(#${id}neck)`} />
      <circle cx="60" cy="40" r="32" fill={`url(#${id}head)`} />
      <ellipse cx="47" cy="26" rx="12" ry="7" transform="rotate(-30 47 26)" fill="#fff" opacity=".85" filter={`url(#${id}blur)`} />
    </svg>
  );
}

/** The Clarp mark: a glossy lime orb with a scan ring. */
export function Orb({ size = 40, ring = true }: { size?: number; ring?: boolean }) {
  return (
    <span className="relative inline-block" style={{ width: size, height: size }}>
      <span className="shape-orb absolute inset-0 rounded-full" style={{ boxShadow: `0 ${size / 6}px ${size / 2.5}px rgba(120,220,60,.25)` }} />
      {ring && (
        <span
          className="absolute rounded-full border-[1.5px] border-white/70"
          style={{ inset: -size * 0.14, transform: "rotateX(70deg) rotateZ(-18deg)", borderTopColor: "transparent", borderLeftColor: "rgba(255,255,255,.25)" }}
        />
      )}
    </span>
  );
}

/**
 * The Clarp mark: the "C" is a glossy candy torus (green → yellow → orange → red, safe to rug)
 * that doubles as a magnifying glass with a blue handle.
 */
/** Clarp mark: three slanted, stepped bars, like a stack of scan lines settling into place. */
export function ClarpMark({ size = 40, id = "cm" }: { size?: number; id?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <defs>
        <linearGradient id={`${id}w`} x1="6" y1="6" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c9d9ff" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="14" y1="5" x2="30" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7fb0ff" />
          <stop offset="1" stopColor="#1f5bd8" />
        </linearGradient>
      </defs>
      <g transform="skewX(-14) translate(8 0)">
        <rect x="13" y="5" width="14" height="7" rx="2.4" fill={`url(#${id}b)`} />
        <g fill={`url(#${id}w)`}>
          <path d="M10.4 17H19.6Q22 17 22 19.4V19.5Q22 21.5 24 21.5H36.6Q39 21.5 39 23.9V26.1Q39 28.5 36.6 28.5H19.4Q17 28.5 17 26.1V26Q17 24 15 24H10.4Q8 24 8 21.6V19.4Q8 17 10.4 17Z" />
          <path d="M10.4 17H19.6Q22 17 22 19.4V19.5Q22 21.5 24 21.5H36.6Q39 21.5 39 23.9V26.1Q39 28.5 36.6 28.5H19.4Q17 28.5 17 26.1V26Q17 24 15 24H10.4Q8 24 8 21.6V19.4Q8 17 10.4 17Z" transform="translate(-4 14)" />
        </g>
      </g>
    </svg>
  );
}

export function ClarpLogo({ size = 34 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <ClarpMark size={size} id={`cl${size}`} />
      <span className="font-sans font-semibold tracking-[-0.02em]" style={{ fontSize: size * 0.68 }}>
        clarp
      </span>
    </span>
  );
}
