// "Check my bags": the Clanker v5 tokens a wallet holds, what they're worth, and each dev's record.
import { CHAIN_LIST } from "../chains";
import { pool } from "../http";
import { clankerTokenByAddress, isV5 } from "../sources/clanker";
import { hasAlchemy, v5Balances } from "../sources/history";
import type { Bag, BagsReport } from "../types";
import { isSerialRugger, RUG_RULES } from "./classify";
import { quickClankerRecord } from "./launches";

const MAX_BAGS = 30;

/** Pure: the one-word read on a bag. The full scan has the real answer. */
export function bagFlag(b: Pick<Bag, "marketCap" | "liquidityUsd" | "warned" | "dev" | "mine">): Bag["flag"] {
  if (b.warned) return "warned";
  if (!b.mine && b.dev && isSerialRugger({ analysed: b.dev.analysed, rugged: 0, dead: b.dev.bad })) return "rugger";
  if ((b.marketCap !== undefined && b.marketCap < RUG_RULES.deadMcap) || (b.liquidityUsd !== undefined && b.liquidityUsd < RUG_RULES.deadLiquidity)) return "dead";
  return undefined;
}

export async function walletBags(wallet: string): Promise<BagsReport> {
  const w = wallet.toLowerCase();
  const chains = CHAIN_LIST.filter(hasAlchemy);
  const failed: string[] = [];
  const held = (
    await pool(chains, 4, async (chain) => {
      try {
        return (await v5Balances(chain, w)).map((b) => ({ chain, ...b }));
      } catch {
        failed.push(chain.name);
        return [];
      }
    })
  ).flatMap((x) => x ?? []);

  let unread = 0;
  const found = await pool(held.slice(0, 80), 5, async ({ chain, address, raw }) => {
    const t = await clankerTokenByAddress(address).catch(() => void unread++);
    if (!t || !isV5(t) || t.chain_id !== chain.id) return undefined;
    const m = t.related?.market;
    const tokens = Number(raw / 10n ** 12n) / 1e6;
    const price = m?.priceUsd ?? t.priceUsd;
    const admin = t.admin?.toLowerCase();
    return { chain: chain.key, address, name: t.name, symbol: t.symbol, image: t.img_url || undefined, tokens, valueUsd: price !== undefined ? tokens * price : undefined, marketCap: m?.marketCap, liquidityUsd: m?.liquidityUsd, admin, mine: admin === w, warned: Boolean(t.warnings?.length) };
  });
  const all = found.filter((x): x is NonNullable<typeof x> => Boolean(x)).sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  const shown = all.slice(0, MAX_BAGS);
  const devs = [...new Set(shown.filter((b) => b.admin && !b.mine).map((b) => b.admin as string))];
  const records = new Map<string, Bag["dev"]>();
  await pool(devs, 4, async (d) => {
    const r = await quickClankerRecord(d).catch(() => undefined);
    if (r) records.set(d, { launches: r.launches, analysed: r.analysed, bad: r.rugs });
  });
  const bags: Bag[] = shown.map(({ admin, ...b }) => {
    const dev = admin && !b.mine ? records.get(admin) : undefined;
    return { ...b, dev, flag: bagFlag({ ...b, dev }) };
  });
  return { wallet: w, total: all.length, valueUsd: all.reduce((a, b) => a + (b.valueUsd ?? 0), 0), bags, failed, unread: unread + Math.max(0, held.length - 80) };
}
