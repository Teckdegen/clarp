// Server-side fingerprint of the scan engine + which data keys are set.
// Saved reports carry it; when it changes (new key added, engine upgraded) the page rescans by itself.
export const ENGINE_VERSION = 19;

export function scanStamp(): string {
  const k = (v?: string) => (v ? "1" : "0");
  return `v${ENGINE_VERSION}:${k(process.env.ALCHEMY_API_KEY)}${k(process.env.ETHERSCAN_API_KEY)}${k(process.env.RELAY_API_KEY)}${k(process.env.GITHUB_TOKEN)}`;
}
