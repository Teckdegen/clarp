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
  // Pons (Robinhood): both factories checked on-chain, launch event names the creator
  "0xa5aab3f0c6eeadf30ef1d3eb997108e976351feb": "Pons",
  "0x0c37a24f5d23a486fa692d1500881d698b1f77a4": "Pons",
  // From each launchpad's docs (Robinhood ones other than NOXA and Flap: Mobula's integration guides)
  "0xd861cb5dc71a0171e8f0f6586cadb069f3a35e4d": "RobinFun",
  "0xa3a71925be892c609ac4be4efe918dc9c35fc5e8": "RealFun",
  "0xc70e510e14710ea535cab7b2414860af63feab79": "Bow.fun",
  "0xd9ec2db5f3d1b236843925949fe5bd8a3836fccb": "NOXA", // Robinhood
  "0x7f03effbd7ceb22a3f80dd468f67ef27826acd85": "NOXA", // Monad
  "0xe7d4e64079fe467a21801b36ccc6d9b3f66bd372": "NOXA", // Arc
  "0x26605f322f7ff986f381bb9a6e3f5dab0beaeb09": "Flap", // Robinhood
  "0xe2ce6ab80874fa9fa2aae65d277dd6b8e65c9de0": "Flap", // BNB
  "0x000042108465206185a077edc3f3fd2b49060000": "Flap", // BNB pool launches
  "0xb30d8c4216e1f21f27444d2ffaee3ad577808678": "Flap", // X Layer
  "0x0000bc1c4fd15dd79029af8f5d77d68ae4490000": "Flap", // Base
  "0x30e8ee7b5881bf2e158a0514f2150aabe2c68b23": "Flap", // Monad
  "0x777777751622c0d3258f214f9df38e35bf45baf3": "Zora",
  "0x6f6b8f1a20703309951a5127c45b49b1cd981a22": "nad.fun", // Monad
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
