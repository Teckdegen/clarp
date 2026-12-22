// What did they type? An address, a link that contains one, a DexScreener pool, or a ticker.
export type Query = { kind: "address"; address: string } | { kind: "pool"; chain: string; id: string } | { kind: "ticker"; text: string } | { kind: "none" };

export function parseQuery(raw: string): Query {
  const q = raw.trim();
  // v4/v5 pool ids are 64 hex characters: never cut one down to a 40-character "address"
  const pool = q.match(/0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/);
  const addr = q.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/);
  if (addr) return { kind: "address", address: addr[0] };
  if (pool) return { kind: "pool", chain: q.match(/dexscreener\.com\/([a-z0-9]+)\//i)?.[1].toLowerCase() ?? "base", id: pool[0].toLowerCase() };
  const text = q.replace(/^\$+/, "").trim();
  if (text.length < 2 || text.length > 32 || /^0x[0-9a-f]*$/i.test(text) || /[/\\<>\n]|https?:/i.test(text)) return { kind: "none" };
  return { kind: "ticker", text };
}

export interface SearchHit {
  chain: string;
  address: string;
  name: string;
  symbol: string;
  image?: string;
  marketCap?: number;
  deployedAt?: string;
  /** the ticker is exactly what was typed */
  exact: boolean;
}
