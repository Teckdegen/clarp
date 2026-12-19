// GoPlus Security: free public endpoints (rate limited).
import type { Chain } from "../chains";
import type { ContractSecurity } from "../types";
import { fetchJson } from "../http";

const BAD_ADDRESS_KEYS: Record<string, string> = {
  cybercrime: "cybercrime",
  money_laundering: "money laundering",
  financial_crime: "financial crime",
  darkweb_transactions: "darkweb",
  phishing_activities: "phishing",
  stealing_attack: "stealing attack",
  blackmail_activities: "blackmail",
  sanctioned: "sanctioned",
  mixer: "mixer use",
  fake_token: "fake token",
  honeypot_related_address: "honeypot related",
  blacklist_doubt: "blacklist doubt",
  fake_kyc: "fake KYC",
  malicious_mining_activities: "malicious mining",
};

/** Returns human-readable flags for a wallet (empty = clean or unknown). */
/** GoPlus flags too fuzzy to call a wallet a rugger on their own. */
export const WEAK_GOPLUS = new Set(["blacklist doubt"]);

export async function goplusAddressFlags(chain: Chain, address: string): Promise<string[]> {
  const q = chain.goplus ? `?chain_id=${chain.goplus}` : "";
  const r = await fetchJson<{ code: number; result?: Record<string, string> }>(
    `https://api.gopluslabs.io/api/v1/address_security/${address}${q}`,
    { ttl: 86400 },
  );
  const res = r.result ?? {};
  const flags = Object.entries(BAD_ADDRESS_KEYS)
    .filter(([k]) => res[k] && res[k] !== "0")
    .map(([, v]) => v);
  const created = Number(res.number_of_malicious_contracts_created ?? 0);
  if (created > 0) flags.push(`${created} malicious contracts created`);
  return flags;
}

const num = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : Number(v));
const bool = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : String(v) === "1");

export async function goplusTokenSecurity(chain: Chain, token: string): Promise<ContractSecurity | undefined> {
  if (!chain.goplus) return undefined;
  const r = await fetchJson<{ code: number; result?: Record<string, Record<string, unknown>> }>(
    `https://api.gopluslabs.io/api/v1/token_security/${chain.goplus}?contract_addresses=${token}`,
    { ttl: 1800 },
  );
  const row = r.result?.[token.toLowerCase()];
  if (!row) return undefined;
  return {
    honeypot: bool(row.is_honeypot),
    buyTax: num(row.buy_tax),
    sellTax: num(row.sell_tax),
    mintable: bool(row.is_mintable),
    hiddenOwner: bool(row.hidden_owner),
    canTakeBackOwnership: bool(row.can_take_back_ownership),
    transferPausable: bool(row.transfer_pausable),
    blacklist: bool(row.is_blacklisted),
  };
}
