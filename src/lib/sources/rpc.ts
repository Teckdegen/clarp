// Minimal JSON-RPC client (no viem needed for the handful of calls we make).
import type { Chain } from "../chains";
import { rpcUrl } from "../chains";
import { fetchJson } from "../http";

async function rpc<T>(chain: Chain, method: string, params: unknown[], ttl = 300): Promise<T> {
  const url = rpcUrl(chain);
  if (!url) throw new Error(`no RPC for ${chain.name} (set RPC_${chain.id})`);
  const r = await fetchJson<{ result?: T; error?: { message: string } }>(url, {
    method: "POST",
    body: { jsonrpc: "2.0", id: 1, method, params },
    ttl,
  });
  if (r.error) throw new Error(`${method}: ${r.error.message}`);
  return r.result as T;
}

export function hasRpc(chain: Chain) {
  return Boolean(rpcUrl(chain));
}

export async function isContract(chain: Chain, address: string): Promise<boolean> {
  const code = await rpc<string>(chain, "eth_getCode", [address, "latest"], 86400);
  // EIP-7702: a normal wallet that delegates to a smart-account contract has code "0xef0100" + 20-byte address.
  // It is still a person's wallet, so it is not a contract for tracing purposes.
  if (code && /^0xef0100[0-9a-f]{40}$/i.test(code)) return false;
  return Boolean(code && code !== "0x");
}

export async function nonce(chain: Chain, address: string): Promise<number> {
  const n = await rpc<string>(chain, "eth_getTransactionCount", [address, "latest"], 600);
  return parseInt(n, 16);
}

/** ERC-20 balance in whole tokens (18 decimals, like every Clanker token). */
export async function tokenBalance(chain: Chain, token: string, wallet: string): Promise<number> {
  const data = `0x70a08231${wallet.slice(2).toLowerCase().padStart(64, "0")}`;
  const r = await rpc<string>(chain, "eth_call", [{ to: token, data }, "latest"], 60);
  if (!r || r === "0x") throw new Error("no balance returned");
  return Number(BigInt(r)) / 1e18;
}

export async function getTx(chain: Chain, hash: string): Promise<{ from: string; to: string | null; blockNumber: string } | null> {
  return rpc(chain, "eth_getTransactionByHash", [hash], 86400);
}

export interface Receipt {
  contractAddress: string | null;
  blockNumber: string;
  logs: { address: string; topics: string[]; data: string }[];
}

export async function getReceipt(chain: Chain, hash: string): Promise<Receipt | null> {
  return rpc(chain, "eth_getTransactionReceipt", [hash], 86400);
}

export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_TOPIC = "0x" + "0".repeat(64);

/** Tokens minted (Transfer from 0x0) inside a tx: how factory launches show up in receipts. */
export function mintedTokens(receipt: Receipt): string[] {
  const seen = new Set<string>();
  for (const log of receipt.logs) {
    if (log.topics[0] === TRANSFER_TOPIC && log.topics[1] === ZERO_TOPIC && log.topics.length === 3) {
      seen.add(log.address.toLowerCase());
    }
  }
  return [...seen];
}

/** Every move of one token inside a tx, in order. */
export function tokenMoves(receipt: Receipt, token: string): { from: string; to: string; value: string }[] {
  return receipt.logs
    .filter((l) => l.address.toLowerCase() === token.toLowerCase() && l.topics[0] === TRANSFER_TOPIC && l.topics.length === 3)
    .map((l) => ({ from: `0x${l.topics[1].slice(26)}`.toLowerCase(), to: `0x${l.topics[2].slice(26)}`.toLowerCase(), value: BigInt(l.data).toString() }));
}

export interface AssetTransfer {
  from: string;
  to: string;
  value: number | null;
  hash: string;
  category: string;
  metadata?: { blockTimestamp?: string };
}

/** Alchemy-only: earliest native/internal transfers into an address. */
export async function alchemyFirstInbound(chain: Chain, address: string): Promise<AssetTransfer[] | undefined> {
  if (!process.env.ALCHEMY_API_KEY || !chain.alchemy || process.env[`RPC_${chain.id}`]) return undefined;
  const r = await rpc<{ transfers: AssetTransfer[] }>(chain, "alchemy_getAssetTransfers", [
    {
      toAddress: address,
      category: chain.key === "ethereum" || chain.key === "base" || chain.key === "arbitrum" ? ["external", "internal"] : ["external"],
      order: "asc",
      maxCount: "0x5",
      withMetadata: true,
      excludeZeroValue: true,
    },
  ], 3600);
  return r.transfers;
}
