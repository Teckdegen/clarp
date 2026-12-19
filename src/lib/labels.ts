// Static labels. Add more launchpads / hubs here (or add hubs from the Settings page, stored in your browser).

/** Launchpad factory contracts (lowercase) -> label. Clanker addresses from clanker.gitbook.io deployed-contracts. */
export const LAUNCHPAD_FACTORIES: Record<string, string> = {
  // Base
  "0x572e88d3cd7f23e4241eb6cedd96667271bf09a0": "Clanker v5",
  "0xe85a59c628f7d27878aceb4bf3b35733630083a9": "Clanker v4",
  "0x2a787b2362021cc3eea3c24c4748a6cd5b687382": "Clanker v3.1",
  "0x375c15db32d28cecdcab5c03ab889bf15cbd2c5e": "Clanker v3",
  "0x732560fa1d1a76350b1a500155ba978031b53833": "Clanker v2",
  "0x9b84fce5dcd9a38d2d01d5d72373f6b6b067c3e1": "Clanker v1",
  "0x250c9fb2b411b48273f69879007803790a6aea47": "Clanker v0",
  // BNB / Monad / Robinhood / X Layer / Arc / Elysium share the v5 factory address
  "0xca111dcdd2ce924c3378d6514fdcbc46217bca16": "Clanker v5",
  "0xea30438e0b5f99096cb05a8da63be55a6a298f6a": "Clanker v4", // BNB
  "0xf9a0c289eab6b571c6247094a853810987e5b26d": "Clanker v4.1", // Monad
  "0xd3f2cc1731b7fd17f28798835c2e02f0a1839a94": "Clanker v4.1", // Robinhood
  "0x6c8599779b03b00aaae63c6378830919abb75473": "Clanker v4", // Ethereum
  "0xeb9d2a726edffc887a574dc7f46b3a3638e8e44f": "Clanker v4", // Arbitrum
};

export const BRIDGES: Record<string, string> = {
  "0xf70da97812cb96acdf810712aa562db8dfa3dbef": "Relay solver",
};

/**
 * Known exchange / service hot wallets. Tracing stops here: being funded from Binance
 * says nothing about who you are. High-nonce wallets are also treated as hubs automatically.
 */
export const HUBS: Record<string, string> = {
  "0x28c6c06298d514db089934071355e5743bf21d60": "Binance 14",
  "0x21a31ee1afc51d94c2efccaa2092ad1028285549": "Binance 15",
  "0xdfd5293d8e347dfe59e90efd55b2956a1343963d": "Binance 16",
  "0x71660c4005ba85c37ccec55d0c4493e66fe775d3": "Coinbase 1",
  "0x503828976d22510aad0201ac7ec88293211d23da": "Coinbase 2",
  "0x6cc5f688a315f3dc28a7781717a9a798a59fda7b": "OKX",
  "0xf89d7b9c864f589bbf53a82105107622b35eaa40": "Bybit",
  ...BRIDGES,
};

/** Addresses that are never "holders" in a meaningful sense. */
export const INFRA = new Set([
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dead",
  "0x498581ff718922c3f8e6a244956af099b2652b2b", // Uniswap v4 PoolManager (Base)
  "0x000000000004444c5dc75cb358380d2e3de08a90", // Uniswap v4 PoolManager (Ethereum)
  "0x6ff5693b99212da76ad316178a184ab56d299b43", // Uniswap v4 Universal Router (Base)
  // Clanker v5 system contracts (seen in extensions.tax of live v5 tokens)
  "0x5e320ea6278107968c119942e57d876c5f922acc", // v5 tax hook
  "0x5dd237d1f716c65426ccd2fae82b95109825fa61", // v5 fee escrow
  "0xb1c24bf5dd08f8eeb948f6911ab253b482ede544", // v5 launch-buy adapter
  "0x7a2e54e3aa9c4d02f6c9b950dcd33054d2043829", // Clanker protocol fee recipient
]);

/** Wallets with more outgoing txs than this are treated as exchange/service hubs. */
export const HUB_NONCE = 5000;
