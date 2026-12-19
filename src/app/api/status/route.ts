import { CHAIN_LIST, blockscoutUrl, rpcUrl } from "@/lib/chains";
import { scanStamp } from "@/lib/stamp";
import { indexStatus, warmIndex } from "@/lib/sources/deployers";

export const dynamic = "force-dynamic";

/** Which keys are configured (booleans only, never the keys). */
export async function GET() {
  warmIndex();
  return Response.json({
    stamp: scanStamp(),
    launchIndex: await indexStatus(),
    keys: {
      ALCHEMY_API_KEY: Boolean(process.env.ALCHEMY_API_KEY),
      ETHERSCAN_API_KEY: Boolean(process.env.ETHERSCAN_API_KEY),
      GITHUB_TOKEN: Boolean(process.env.GITHUB_TOKEN),
    },
    chains: CHAIN_LIST.map((c) => ({
      key: c.key,
      name: c.name,
      rpc: Boolean(rpcUrl(c)),
      blockscout: Boolean(blockscoutUrl(c)),
      etherscan: Boolean(process.env.ETHERSCAN_API_KEY && c.etherscan),
    })),
  });
}
