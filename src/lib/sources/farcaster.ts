// Farcaster creator profile: free public client API, no key.
import { fetchJson } from "../http";
import type { CreatorProfile } from "../types";
import { isSolAddress } from "./solana";

const API = "https://api.farcaster.xyz/v2";

interface FcUser {
  fid: number;
  username?: string;
  displayName?: string;
  followerCount?: number;
  followingCount?: number;
  pfp?: { url?: string };
  profile?: { bio?: { text?: string } };
  connectedAccounts?: { platform?: string; username?: string }[];
}
interface FcCast {
  hash: string;
  text?: string;
  timestamp: number;
  reactions?: { count?: number };
  recasts?: { count?: number };
  embeds?: unknown;
}

export async function farcasterUser(fid: number): Promise<{ user: FcUser; custody?: string; ethWallets: string[]; solanaWallets: string[]; spamLabel?: number } | undefined> {
  try {
    const r = await fetchJson<{ result: { user: FcUser; extras?: { custodyAddress?: string; ethWallets?: string[]; solanaWallets?: string[]; publicSpamLabel?: string } } }>(`${API}/user?fid=${fid}`, {
      ttl: 3600,
      timeoutMs: 10000,
    });
    const ex = r.result.extras;
    const spam = ex?.publicSpamLabel?.match(/^(\d)/)?.[1];
    return {
      user: r.result.user,
      custody: ex?.custodyAddress?.toLowerCase(),
      ethWallets: (ex?.ethWallets ?? []).filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a)).map((a) => a.toLowerCase()),
      solanaWallets: (ex?.solanaWallets ?? []).filter(isSolAddress),
      spamLabel: spam !== undefined ? Number(spam) : undefined,
    };
  } catch {
    return undefined;
  }
}

async function casts(fid: number): Promise<FcCast[]> {
  try {
    const r = await fetchJson<{ result: { casts: FcCast[] } }>(`${API}/casts?fid=${fid}&limit=50`, { ttl: 900, timeoutMs: 12000 });
    return r.result.casts ?? [];
  } catch {
    return [];
  }
}

/** Full creator profile: audience, linked accounts, every wallet, and whether they actually talk about the token. */
export async function creatorProfile(
  fid: number,
  token: { address: string; symbol: string },
): Promise<{ profile: CreatorProfile; username?: string; displayName?: string; pfp?: string } | undefined> {
  const [u, cs] = await Promise.all([farcasterUser(fid), casts(fid)]);
  if (!u) return undefined;
  const ca = token.address.toLowerCase();
  const sym = token.symbol.replace(/^\$/, "");
  const symRe = sym.length >= 2 ? new RegExp(`\\$${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i") : undefined;
  const about = cs.filter((c) => {
    const text = `${c.text ?? ""} ${JSON.stringify(c.embeds ?? {})}`;
    return text.toLowerCase().includes(ca) || (symRe?.test(text) ?? false);
  });
  const month = Date.now() - 30 * 86400_000;
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0);
  const top = [...about].sort((a, b) => (b.reactions?.count ?? 0) - (a.reactions?.count ?? 0))[0];
  return {
    username: u.user.username,
    displayName: u.user.displayName,
    pfp: u.user.pfp?.url,
    profile: {
      followers: u.user.followerCount ?? 0,
      following: u.user.followingCount ?? 0,
      bio: u.user.profile?.bio?.text || undefined,
      x: u.user.connectedAccounts?.find((a) => a.platform === "x")?.username,
      custody: u.custody,
      ethWallets: u.ethWallets,
      solanaWallets: u.solanaWallets,
      spamLabel: u.spamLabel,
      casts: {
        sampled: cs.length,
        last: cs[0] ? new Date(cs[0].timestamp).toISOString() : undefined,
        last30d: cs.filter((c) => c.timestamp >= month).length,
        avgLikes: avg(cs.map((c) => c.reactions?.count ?? 0)),
        avgRecasts: avg(cs.map((c) => c.recasts?.count ?? 0)),
        aboutToken: about.length,
        topAboutToken: top ? { text: (top.text ?? "").slice(0, 200), likes: top.reactions?.count ?? 0, at: new Date(top.timestamp).toISOString(), hash: top.hash } : undefined,
      },
    },
  };
}
