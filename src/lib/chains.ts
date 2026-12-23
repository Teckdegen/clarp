// Chain registry. Every external source keys off this table.
// Anything marked "unverified" was not confirmed against a live endpoint:
// override it with env vars (see .env.example) if a call fails.

export type ChainKey =
  | "base"
  | "ethereum"
  | "bsc"
  | "arbitrum"
  | "monad"
  | "robinhood"
  | "unichain"
  | "xlayer"
  | "arc"
  | "elysium";

export interface Chain {
  key: ChainKey;
  id: number;
  name: string;
  short: string;
  nativeSymbol: string;
  /** Public JSON-RPC used when no Alchemy key / env override. */
  rpc?: string;
  /** Alchemy network slug, used when ALCHEMY_API_KEY is set. */
  alchemy?: string;
  /** Blockscout instance (Etherscan-compatible /api + /api/v2). Free, keyless. */
  blockscout?: string;
  /** Etherscan v2 supports this chainid (needs ETHERSCAN_API_KEY; free tier may exclude some chains). */
  etherscan?: boolean;
  /** DexScreener chain slug. */
  dexscreener?: string;
  /** GeckoTerminal network slug. */
  gecko?: string;
  /** GoPlus chain id (string). */
  goplus?: string;
  /** Block explorer for links shown in the UI. */
  explorer: string;
  color: string;
}

export const CHAINS: Record<ChainKey, Chain> = {
  base: {
    key: "base",
    id: 8453,
    name: "Base",
    short: "BASE",
    nativeSymbol: "ETH",
    rpc: "https://mainnet.base.org",
    alchemy: "base-mainnet",
    blockscout: "https://base.blockscout.com",
    etherscan: true,
    dexscreener: "base",
    gecko: "base",
    goplus: "8453",
    explorer: "https://basescan.org",
    color: "#0052ff",
  },
  ethereum: {
    key: "ethereum",
    id: 1,
    name: "Ethereum",
    short: "ETH",
    nativeSymbol: "ETH",
    rpc: "https://ethereum-rpc.publicnode.com",
    alchemy: "eth-mainnet",
    blockscout: "https://eth.blockscout.com",
    etherscan: true,
    dexscreener: "ethereum",
    gecko: "eth",
    goplus: "1",
    explorer: "https://etherscan.io",
    color: "#8a92b2",
  },
  bsc: {
    key: "bsc",
    id: 56,
    name: "BNB Chain",
    short: "BNB",
    nativeSymbol: "BNB",
    rpc: "https://bsc-dataseed.bnbchain.org",
    alchemy: "bnb-mainnet",
    etherscan: true,
    dexscreener: "bsc",
    gecko: "bsc",
    goplus: "56",
    explorer: "https://bscscan.com",
    color: "#f0b90b",
  },
  arbitrum: {
    key: "arbitrum",
    id: 42161,
    name: "Arbitrum",
    short: "ARB",
    nativeSymbol: "ETH",
    rpc: "https://arb1.arbitrum.io/rpc",
    alchemy: "arb-mainnet",
    blockscout: "https://arbitrum.blockscout.com",
    etherscan: true,
    dexscreener: "arbitrum",
    gecko: "arbitrum",
    goplus: "42161",
    explorer: "https://arbiscan.io",
    color: "#28a0f0",
  },
  monad: {
    key: "monad",
    id: 143,
    name: "Monad",
    short: "MON",
    nativeSymbol: "MON",
    rpc: "https://rpc.monad.xyz", // unverified
    alchemy: "monad-mainnet",
    etherscan: true, // unverified
    dexscreener: "monad", // unverified
    gecko: "monad", // unverified
    explorer: "https://monadscan.com", // unverified
    color: "#836ef9",
  },
  robinhood: {
    key: "robinhood",
    id: 4663,
    name: "Robinhood Chain",
    short: "HOOD",
    nativeSymbol: "ETH",
    alchemy: "robinhood-mainnet", // chain id 4663 confirmed via Alchemy
    dexscreener: "robinhood",
    gecko: "robinhood",
    explorer: "https://explorer.chain.robinhood.com", // unverified
    color: "#ccff00",
  },
  unichain: {
    key: "unichain",
    id: 130,
    name: "Unichain",
    short: "UNI",
    nativeSymbol: "ETH",
    rpc: "https://mainnet.unichain.org",
    alchemy: "unichain-mainnet",
    blockscout: "https://unichain.blockscout.com", // unverified
    etherscan: true,
    dexscreener: "unichain",
    gecko: "unichain",
    goplus: "130",
    explorer: "https://uniscan.xyz",
    color: "#f50db4",
  },
  xlayer: {
    key: "xlayer",
    id: 196,
    name: "X Layer",
    short: "XLY",
    nativeSymbol: "OKB",
    rpc: "https://rpc.xlayer.tech", // unverified
    dexscreener: "xlayer", // unverified
    gecko: "x-layer", // unverified
    goplus: "196",
    explorer: "https://www.oklink.com/xlayer",
    color: "#a3a3a3",
  },
  arc: {
    key: "arc",
    id: 5042,
    name: "Arc",
    short: "ARC",
    nativeSymbol: "USDC",
    // No confirmed public RPC/explorer: set RPC_5042 / BLOCKSCOUT_5042.
    explorer: "https://explorer.arc.network", // unverified
    color: "#e5e5e5",
  },
  elysium: {
    key: "elysium",
    id: 99901,
    name: "Elysium",
    short: "ELY",
    nativeSymbol: "ETH",
    // Clanker docs: no public RPC. Set RPC_99901 if you have one.
    explorer: "https://elysium.kinetiq.xyz",
    color: "#7dd3fc",
  },
};

export const CHAIN_LIST: Chain[] = Object.values(CHAINS);

export function chainById(id: number): Chain | undefined {
  return CHAIN_LIST.find((c) => c.id === id);
}

export function chainByKey(key: string): Chain | undefined {
  return (CHAINS as Record<string, Chain>)[key];
}

export function chainByDexscreener(slug: string): Chain | undefined {
  return CHAIN_LIST.find((c) => c.dexscreener === slug);
}

/** Resolved RPC endpoint: env override > Alchemy > public. */
export function rpcUrl(chain: Chain): string | undefined {
  const override = process.env[`RPC_${chain.id}`];
  if (override) return override;
  const alchemyKey = process.env.ALCHEMY_API_KEY;
  if (alchemyKey && chain.alchemy) return `https://${chain.alchemy}.g.alchemy.com/v2/${alchemyKey}`;
  return chain.rpc;
}

export function blockscoutUrl(chain: Chain): string | undefined {
  return process.env[`BLOCKSCOUT_${chain.id}`] || chain.blockscout;
}

export function explorerAddress(chain: Chain, address: string) {
  return `${chain.explorer}/address/${address}`;
}

export function explorerTx(chain: Chain, hash: string) {
  return `${chain.explorer}/tx/${hash}`;
}

export function explorerToken(chain: Chain, address: string) {
  return `${chain.explorer}/token/${address}`;
}
