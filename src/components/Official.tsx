"use client";
import Link from "next/link";
import { BadgeCheck, TriangleAlert } from "lucide-react";
import { shortAddr } from "@/lib/format";
import { OFFICIAL_LINE, OFFICIAL, isCopycat, isLive } from "@/lib/official";
import { ClarpMark } from "./Shapes";
import { LinkChips, XLogo } from "./Uni";
import { CopyButton } from "./ui";

export function OfficialCheck({ size = 18, className = "" }: { size?: number; className?: string }) {
  return <BadgeCheck size={size} role="img" aria-label="Official Clarp token" className={`inline-block shrink-0 fill-[#1f5bd8] text-white ${className}`} />;
}

/** Landing page: our token, one line under the search. */
export function OfficialHome() {
  if (!isLive()) return null;
  return (
    <div className="mt-6 flex justify-center">
      <div className="inline-flex max-w-full items-center gap-3 rounded-full border border-white/15 bg-black/55 py-2 pl-2.5 pr-4 font-sans backdrop-blur-2xl transition hover:border-white/35">
        <Link href={`/token/${OFFICIAL.chain}/${OFFICIAL.address}`} className="flex min-w-0 items-center gap-2.5">
          <ClarpMark size={30} id="official" />
          <span className="text-[14.5px] font-medium">${OFFICIAL.symbol}</span>
          <span className="inline-flex items-center gap-1 text-[13px] text-white/80">
            <OfficialCheck size={17} /> Official
          </span>
          <span className="mono truncate text-[12.5px] text-white/60">{shortAddr(OFFICIAL.address, 6, 4)}</span>
        </Link>
        <CopyButton text={OFFICIAL.address} />
      </div>
    </div>
  );
}

/** Our own token's page: never scanned, just the contract and links. */
export function OfficialToken() {
  const a = OFFICIAL.address;
  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <div className="flex items-center gap-4 sm:gap-6">
        <ClarpMark size={76} id="own" />
        <div className="min-w-0">
          <h1 className="font-sans text-[24px] font-semibold leading-tight tracking-[-0.03em] sm:text-[40px]">Clarp</h1>
          <div className="mt-0.5 flex items-center gap-1.5 font-sans text-[14px] text-[var(--muted)] sm:text-[17px]">
            ${OFFICIAL.symbol} <OfficialCheck size={20} />
          </div>
        </div>
      </div>
      <div className="mt-6 border-t line" />
      <div className="mt-6 glass rounded-2xl p-5 font-sans sm:p-6">
        <p className="text-[16px] font-medium">{OFFICIAL_LINE}</p>
        <div className="mt-4 flex items-center gap-2 text-[13px]">
          <span className="mono min-w-0 break-all">{a}</span>
          <CopyButton text={a} />
        </div>
        <div className="mt-4">
          <LinkChips
            links={[
              { label: "Basescan", href: `https://basescan.org/token/${a}` },
              { label: "Clanker", href: `https://www.clanker.world/clanker/${a}` },
              { label: "Chart", href: `https://dexscreener.com/base/${a}` },
              { label: "X", href: "https://x.com/clarpdotfun", icon: <XLogo size={14} /> },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

/** Token page: warns when something only looks like ours. */
export function OfficialNote({ chain, address, symbol, name }: { chain: string; address: string; symbol?: string; name?: string }) {
  if (!isCopycat({ chain, address, symbol, name })) return null;
  return (
    <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-2xl border border-[#ff5f52]/40 bg-[#ff5f52]/10 px-4 py-3 font-sans text-[13.5px]">
      <TriangleAlert size={18} className="mt-px shrink-0 text-[#ff5f52]" />
      <span>
        This is not the official ${OFFICIAL.symbol}.{" "}
        <Link href={`/token/${OFFICIAL.chain}/${OFFICIAL.address}`} className="font-medium underline underline-offset-2">
          Open the real one
        </Link>
      </span>
    </div>
  );
}
