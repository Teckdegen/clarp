"use client";
import Link from "next/link";
import type { Bag, BagsReport } from "@/lib/types";
import { Avatar, money } from "./Uni";

/** One line on the bag: the warning first, then what the dev has done before. */
function line(x: Bag) {
  if (x.flag === "warned") return "Clanker warning";
  if (x.flag === "dead") return "dead";
  if (x.mine) return "your launch";
  if (!x.dev) return x.name;
  if (x.dev.launches < 2) return "dev's only launch";
  return `dev has ${x.dev.launches.toLocaleString()} launches${x.dev.bad ? `, ${x.dev.bad} died` : ""}`;
}

/** The Clanker v5 tokens in a wallet. Every row opens the full scan. */
export function BagsView({ b, error }: { b?: BagsReport; error?: boolean }) {
  const note = (t: string) => <div className="p-5 font-sans text-[14px] text-[var(--muted)]">{t}</div>;
  if (error) return note("Couldn't read this wallet right now. Refresh to try again.");
  if (!b) return note("Reading the bags…");
  const gaps = b.failed.length > 0 || b.unread > 0;
  if (!b.bags.length) return note(gaps ? "Couldn't read everything in this wallet. Refresh to try again." : "No Clanker v5 tokens in this wallet.");
  const risky = b.bags.filter((x) => x.flag).length;
  return (
    <div className="p-4 sm:p-6">
      <div className="font-sans text-[14px]">
        <span className="text-[20px] font-medium">{money(b.valueUsd)}</span>
        <span className="text-[var(--muted)]">
          {" "}
          in {b.total} token{b.total === 1 ? "" : "s"}
        </span>
        {risky > 0 && <span className="text-[#ff5f52]"> · {risky} to look at</span>}
      </div>
      <div className="mt-3">
        {b.bags.map((x: Bag) => (
          <Link key={x.chain + x.address} href={`/token/${x.chain}/${x.address}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-white/[0.06]">
            <Avatar src={x.image} name={x.symbol} seed={x.address} size={34} />
            <span className="min-w-0 flex-1 font-sans">
              <span className="block truncate text-[14px] font-medium">${x.symbol.replace(/^\$+/, "")}</span>
              <span className={`block truncate text-[12.5px] ${x.flag ? "text-[#ff5f52]" : "text-[var(--muted)]"}`}>
                {line(x)}
              </span>
            </span>
            <span className="shrink-0 text-right font-sans">
              <span className="block text-[14px] font-medium">{money(x.valueUsd)}</span>
              <span className="block text-[12.5px] text-[var(--muted)]">{money(x.marketCap)} mcap</span>
            </span>
          </Link>
        ))}
      </div>
      {gaps && <p className="mt-3 font-sans text-[12.5px] text-[var(--muted)]">Some tokens couldn&apos;t be read, so this may be missing a few.</p>}
    </div>
  );
}
