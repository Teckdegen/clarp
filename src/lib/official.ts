/** Clarp's own token. Paste the contract address here at launch; while it is empty nothing about it shows. */
export const OFFICIAL = { chain: "base", symbol: "CLARP", address: "0x1e837de840958548f53eeaeEF4a75902e27cccCC" };

type Official = typeof OFFICIAL;

export const isLive = (o: Official = OFFICIAL) => /^0x[0-9a-f]{40}$/i.test(o.address);

export const isOfficial = (chain: string, address: string, o: Official = OFFICIAL) =>
  isLive(o) && chain === o.chain && address.toLowerCase() === o.address.toLowerCase();

/** What our own token shows in place of a scan. */
export const OFFICIAL_LINE = "Clarp official token";

const plain = (s?: string) => (s ?? "").normalize("NFKC").toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Uses our ticker or name but isn't our contract. Says nothing until our own address is known. */
export const isCopycat = (t: { chain: string; address: string; symbol?: string; name?: string }, o: Official = OFFICIAL) =>
  isLive(o) && !isOfficial(t.chain, t.address, o) && (plain(t.symbol) === o.symbol || plain(t.name) === o.symbol);
