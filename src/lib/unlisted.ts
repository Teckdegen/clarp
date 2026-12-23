/** Tokens Clarp chooses not to scan. The site and the bot say so plainly: no scan, no score, no reason. */
const UNLISTED = new Set(["0x806414811e6d93da3a0738088652ffeb14e4cccc"]);

export const isUnlisted = (address: string) => UNLISTED.has(address.trim().toLowerCase());

export const UNLISTED_LINE = "This token isn't available on Clarp.";
