// How much of what the dev wallets received did they send back out (sell/dump/transfer)?
import type { Chain } from "../chains";
import { pool } from "../http";
import { tokenTransfers } from "../sources/history";

/** Burned tokens are gone: not sold, not handed to anyone. */
export const BURN = /^0x(0{40}|0{36}dead)$/;

export async function devFlows(chain: Chain, token: string, wallets: string[]): Promise<{ received: number; sent: number; soldPercent?: number }> {
  let received = 0;
  let sent = 0;
  const set = new Set(wallets.map((w) => w.toLowerCase()));
  const checked = wallets.slice(0, 3);
  const read = await pool(checked, 2, async (w) => {
    const txs = await tokenTransfers(chain, token, { address: w, sort: "asc", limit: 1000 });
    for (const t of txs) {
      const amount = Number(t.value) / 10 ** Number(t.tokenDecimal || 18);
      const from = t.from.toLowerCase();
      const to = t.to.toLowerCase();
      // moving tokens between the dev's own wallets is not selling
      if (set.has(from) && set.has(to)) continue;
      if (BURN.test(to)) continue;
      if (to === w.toLowerCase()) received += amount;
      if (from === w.toLowerCase()) sent += amount;
    }
    return true;
  });
  // the main dev wallet has to be readable, or "dev received nothing" would be a guess
  if (checked.length && !read[0]) throw new Error("couldn't read the dev wallet's transfers");
  return { received, sent, soldPercent: received > 0 ? Math.min(100, (sent / received) * 100) : undefined };
}
