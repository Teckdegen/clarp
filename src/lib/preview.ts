// What a shared token link shows on X and Telegram. Server only.
import { clankerTokenByAddress, isV5 } from "./sources/clanker";
import { safeBytes } from "./sources/site";
import { isUnlisted } from "./unlisted";

export interface TokenPreview {
  name: string;
  symbol: string;
  marketCap?: number;
  image?: string;
}

const clean = (s: string, n: number) => {
  const t = [...s.replace(/[\p{C}\s]+/gu, " ").trim()];
  return t.length > n ? `${t.slice(0, n - 1).join("").trimEnd()}…` : t.join("");
};

/** Undefined for anything that isn't a Clanker v5 token, or when Clanker is slow: previews must not hang. */
export async function tokenPreview(address: string): Promise<TokenPreview | undefined> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address) || isUnlisted(address)) return undefined;
  const t = await Promise.race([clankerTokenByAddress(address).catch(() => undefined), new Promise<undefined>((r) => setTimeout(() => r(undefined), 5000))]);
  if (!t || !isV5(t)) return undefined;
  return { name: clean(t.name ?? "", 28) || "Token", symbol: `$${clean((t.symbol ?? "").replace(/^\$+/, ""), 14)}`, marketCap: t.related?.market?.marketCap, image: t.img_url };
}

/** Image type from the first bytes. Only formats the card renderer can draw; never SVG. */
export function imageType(b: Uint8Array): string | undefined {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  return undefined;
}

/** The logo as a data URL, fetched through the guarded fetcher because the launcher picks the link. */
export async function logoData(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  try {
    const src = url.startsWith("ipfs://") ? `https://ipfs.io/ipfs/${url.slice(7)}` : url;
    const { bytes, cut } = await safeBytes(src, { maxBytes: 3_000_000, timeoutMs: 5000 });
    const type = imageType(bytes);
    return type && !cut ? `data:${type};base64,${Buffer.from(bytes).toString("base64")}` : undefined;
  } catch {
    return undefined;
  }
}
