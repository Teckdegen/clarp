"use client";
import type { TokenReport } from "@/lib/types";
import { StatRow, money } from "./Uni";

/** Have normal wallets managed to sell, and what does getting in and out cost? */
export function ExitCheck({ r }: { r: TokenReport }) {
  const x = r.traders?.exits;
  const v5 = r.token.v5;
  if (!x && !v5) return null;
  const back = v5 ? 100 * (1 - v5.buyTax / 100) * (1 - v5.sellTax / 100) : undefined;
  const { marketCap, liquidityUsd } = r.token.market;
  const top10 = r.holders && marketCap ? (r.holders.top10ExInfra / 100) * marketCap : undefined;
  const heavy = top10 !== undefined && liquidityUsd ? top10 / liquidityUsd : undefined;
  const stuck = Boolean(x && x.buyers >= 30 && x.sellers === 0);
  return (
    <section>
      <h2 className="font-sans text-[20px] font-medium tracking-[-0.02em]">Can you get out?</h2>
      <div className="mt-4">
        <StatRow
          items={[
            { k: "Buyers who sold", v: x ? `${x.sellers.toLocaleString()} of ${x.buyers.toLocaleString()}` : "not read", tone: stuck ? "red" : x && x.sellers >= 10 ? "green" : undefined },
            { k: "$100 in and out", v: back !== undefined ? `$${back.toFixed(2)} back` : "—", tone: back !== undefined && back < 85 ? "red" : undefined },
            { k: "Top 10 bags", v: money(top10) },
            { k: "Bags vs liquidity", v: heavy !== undefined ? `${heavy.toFixed(1)}x` : "—", tone: heavy !== undefined && heavy >= 3 ? "red" : undefined },
          ]}
        />
      </div>
      <p className="mt-3 font-sans text-[12.5px] text-[var(--muted)]">Dev and linked wallets aren&apos;t counted as buyers. The $100 is after tax only, price moves cost extra.</p>
    </section>
  );
}
