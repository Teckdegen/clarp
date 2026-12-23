// Full token scan. Streams progress through `emit` and returns the report.
import { chainById, chainByDexscreener, chainByKey, CHAIN_LIST, type Chain, type ChainKey } from "../chains";
import { clankerDevWallets, clankerLinks, clankerTokenByAddress, clankerVersion, isV5, type ClankerToken } from "../sources/clanker";
import { contractCreation, hasExplorer } from "../sources/explorer";
import { hasHistory } from "../sources/history";
import { goplusAddressFlags, goplusTokenSecurity } from "../sources/goplus";
import { bestPair, dexSearchToken, dexTokens, type DexPair } from "../sources/market";
import { getTx, hasRpc } from "../sources/rpc";
import type { CreatorInfo, LocalLists, TokenInfo, TokenReport, V5Info } from "../types";
import { devFlows } from "./dev";
import { analyzeHolders } from "./holders";
import { launchHistory } from "./launches";
import { fmt } from "./classify";
import { combine, scoreDev, scoreHolders, scoreTech } from "./score";
import { guarded, SCAN_BUDGET_MS, short, step, type Emit, type StepCtx } from "./step";
import { gatherTech } from "./tech";
import { traceAuto, traceChains } from "./trace";
import { scanStamp } from "../stamp";
import { applyCoverage, tokenCoverage } from "./coverage";
import { sameTicker, twinFindings } from "./copycats";
import { gatherFlow, scoreFlow } from "./flow";
import { gatherTraders, scoreTraders } from "./traders";
import { geckoTopPool } from "../sources/market";
import type { ExplorerTokenTx } from "../sources/explorer";
import { creatorProfile } from "../sources/farcaster";
import { warmIndex } from "../sources/deployers";
import { scoreSolana, solanaDetail, solanaHistory } from "./solana";
import { funderNetworks, scoreNetworks } from "./network";

const V5_SUPPLY = 1_000_000_000;
const WEI_TO_MICRO = BigInt("1000000000000");

/** wei string -> number of whole tokens/ETH (6 decimals kept). */
function fromWei(v?: string): number {
  if (!v) return 0;
  try {
    return Number(BigInt(v) / WEI_TO_MICRO) / 1e6;
  } catch {
    return 0;
  }
}

function v5Info(t: ClankerToken): V5Info | undefined {
  const tax = t.extensions?.tax;
  if (!tax) return undefined;
  const lb = tax.launchBuy;
  const tokens = fromWei(lb?.amountOut);
  const share = (n?: number) => (n ?? 0) / 1_000_000; // out of 100_000_000 -> percent
  const ctx = t.social_context;
  return {
    buyTax: (tax.fees?.buyTaxRate ?? 0) / 1_000_000,
    sellTax: (tax.fees?.sellTaxRate ?? 0) / 1_000_000,
    recipients: (tax.fees?.recipients ?? []).map((r) => ({ address: r.recipient.toLowerCase(), share: r.bps / 100, isCreator: Boolean(r.isCreator) })),
    split: {
      creator: share(tax.split?.creatorAllocationShare),
      dividends: share(tax.split?.dividendAllocationShare),
      burn: share(tax.split?.burnAllocationShare),
      integrator: share(tax.split?.integratorAllocationShare),
    },
    antiSnipe: Boolean(tax.antiSnipeEnabled),
    antiSnipeWindow: tax.admittedPolicy?.antiSnipeConfiguration?.windowSeconds,
    launchBuy: tokens > 0 ? { eth: fromWei(lb?.amountIn), tokens, percentSupply: (tokens / V5_SUPPLY) * 100, recipient: lb?.recipient?.toLowerCase() } : undefined,
    dividendsEnabled: Boolean(tax.dividendsEnabled),
    metadataEditable: Boolean(tax.metadataEditable),
    launchedVia: [ctx?.interface, ctx?.platform].filter(Boolean).join(" · ") || undefined,
  };
}

function creatorInfo(t: ClankerToken): CreatorInfo | undefined {
  const u = t.related?.user;
  if (!u && !t.requestor_fid) return undefined;
  const v = u?.verified_addresses;
  const addrs = (Array.isArray(v) ? v : v?.eth_addresses ?? []).filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a)).map((a) => a.toLowerCase());
  return { fid: u?.fid ?? t.requestor_fid, username: u?.username, displayName: u?.display_name, pfp: u?.pfp_url, verifiedAddresses: addrs };
}

function tokenFromClanker(t: ClankerToken, chain: Chain, pair?: DexPair): TokenInfo {
  const m = t.related?.market;
  const links = clankerLinks(t);
  for (const w of pair?.info?.websites ?? []) links.push({ type: "website", url: w.url });
  for (const s of pair?.info?.socials ?? []) links.push({ type: s.type, url: s.url });
  return {
    chain: chain.key,
    address: t.contract_address.toLowerCase(),
    name: t.name,
    symbol: t.symbol,
    image: t.img_url,
    description: t.metadata?.description || t.description,
    deployedAt: t.deployed_at ?? t.created_at,
    deployTx: t.tx_hash,
    launchpad: clankerVersion(t.type),
    isClanker: true,
    poolAddress: t.pool_address,
    pair: t.pair,
    warnings: t.warnings ?? [],
    clankerTags: t.tags,
    links: dedupeLinks(links),
    v5: v5Info(t),
    creator: creatorInfo(t),
    market: {
      priceUsd: m?.priceUsd ?? t.priceUsd ?? (pair?.priceUsd ? Number(pair.priceUsd) : undefined),
      marketCap: m?.marketCap ?? pair?.marketCap ?? pair?.fdv,
      liquidityUsd: m?.liquidityUsd ?? pair?.liquidity?.usd,
      volume24h: m?.volume24h ?? pair?.volume?.h24,
      change1h: m?.priceChangePercent1h ?? pair?.priceChange?.h1,
      change24h: m?.priceChangePercent24h ?? pair?.priceChange?.h24,
      holders: m?.holders,
      pairAddress: pair?.pairAddress ?? t.pool_address,
      dexUrl: pair?.url,
    },
  };
}

function tokenFromPair(p: DexPair, chain: Chain): TokenInfo {
  const links: { type: string; url: string }[] = [];
  for (const w of p.info?.websites ?? []) links.push({ type: "website", url: w.url });
  for (const s of p.info?.socials ?? []) links.push({ type: s.type, url: s.url });
  return {
    chain: chain.key,
    address: p.baseToken.address.toLowerCase(),
    name: p.baseToken.name,
    symbol: p.baseToken.symbol,
    image: p.info?.imageUrl,
    deployedAt: p.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString() : undefined,
    launchpad: p.dexId,
    isClanker: false,
    poolAddress: p.pairAddress,
    pair: p.quoteToken.symbol,
    warnings: [],
    links: dedupeLinks(links),
    market: {
      priceUsd: p.priceUsd ? Number(p.priceUsd) : undefined,
      marketCap: p.marketCap ?? p.fdv,
      liquidityUsd: p.liquidity?.usd,
      volume24h: p.volume?.h24,
      change1h: p.priceChange?.h1,
      change24h: p.priceChange?.h24,
      pairAddress: p.pairAddress,
      dexUrl: p.url,
    },
  };
}

function dedupeLinks(links: { type: string; url: string }[]) {
  const seen = new Set<string>();
  return links.filter((l) => {
    const k = l.url.trim().toLowerCase().replace(/\/$/, "");
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export type Resolved =
  | { ok: true; token: TokenInfo; clanker: ClankerToken }
  | { ok: false; reason: "not-v5" | "not-clanker" | "unknown-chain"; message: string };

/** Clarp only scans Clanker v5 tokens. Anything else is refused with a reason. */
export async function resolveToken(address: string): Promise<Resolved> {
  const clanker = await clankerTokenByAddress(address).catch(() => undefined);
  if (!clanker) {
    const pairs = await dexSearchToken(address).catch(() => []);
    const p = bestPair(pairs, address);
    return {
      ok: false,
      reason: "not-clanker",
      message: p ? `$${p.baseToken.symbol} isn't a Clanker token. Clarp only scans Clanker v5 launches.` : "Not a Clanker token.",
    };
  }
  if (!isV5(clanker)) {
    return { ok: false, reason: "not-v5", message: `$${clanker.symbol} is a ${clankerVersion(clanker.type)} token. Clarp only scans Clanker v5.` };
  }
  const chain = chainById(clanker.chain_id);
  if (!chain) return { ok: false, reason: "unknown-chain", message: `$${clanker.symbol} is on chain ${clanker.chain_id}, which Clarp doesn't know yet.` };
  const pairs = await dexTokens(chain, [address]).catch(() => []);
  return { ok: true, token: tokenFromClanker(clanker, chain, bestPair(pairs, address)), clanker };
}

export async function scanToken(address: string, lists: LocalLists, send: Emit): Promise<TokenReport | undefined> {
  const emit = guarded(send);
  warmIndex(); // background: keeps the Clanker launcher index fresh for the funder checks
  const ctx: StepCtx = { emit, errors: [], deadline: Date.now() + SCAN_BUDGET_MS };
  const resolved = await step(ctx, "resolve", "Reading the Clanker v5 launch", async (done) => {
    const r = await resolveToken(address);
    if (!r.ok) throw new Error(r.message);
    done(`${r.token.name} ($${r.token.symbol}) on ${chainByKey(r.token.chain)!.name}`);
    return r;
  });
  if (!resolved) {
    emit({ t: "error", message: ctx.errors[0]?.message ?? "Token not found" });
    return undefined;
  }
  const { token, clanker } = resolved;
  const chain = chainByKey(token.chain)!;

  // Creator: live Farcaster profile (audience, linked X, every wallet, casting about the token)
  if (token.creator?.fid) {
    await step(ctx, "creator", "Creator's Farcaster profile", async (done) => {
      const fid = token.creator!.fid!;
      const r = await creatorProfile(fid, { address: token.address, symbol: token.symbol });
      if (!r) {
        done("profile not available", "skip");
        return;
      }
      token.creator = {
        ...token.creator!,
        username: token.creator!.username ?? r.username,
        displayName: token.creator!.displayName ?? r.displayName,
        pfp: token.creator!.pfp ?? r.pfp,
        profile: r.profile,
      };
      const p = r.profile;
      done(
        `@${r.username ?? fid} · ${p.followers.toLocaleString()} followers · ${p.ethWallets.length} wallet${p.ethWallets.length === 1 ? "" : "s"}${p.x ? ` · X @${p.x}` : ""} · ${p.casts.aboutToken} cast${p.casts.aboutToken === 1 ? "" : "s"} about it`,
        p.spamLabel === 0 ? "warn" : "ok",
      );
    });
  }

  // Dev wallets
  const devWallets =
    (await step(ctx, "dev", "Identifying dev wallets", async (done) => {
      let wallets = clankerDevWallets(clanker);
      for (const a of token.creator?.verifiedAddresses ?? []) if (!wallets.some((w) => w.address === a)) wallets.push({ address: a, role: "creator's verified wallet" });
      for (const a of token.creator?.profile?.ethWallets ?? []) if (!wallets.some((w) => w.address === a)) wallets.push({ address: a, role: "creator's Farcaster wallet" });
      const lbr = token.v5?.launchBuy?.recipient;
      if (lbr && !wallets.some((w) => w.address === lbr)) wallets.push({ address: lbr, role: "launch buy" });
      if (!wallets.length) {
        if (!hasExplorer(chain)) throw new Error(`no explorer for ${chain.name} to find the deployer`);
        const c = await contractCreation(chain, token.address);
        if (!c) throw new Error("contract creator not found");
        wallets = [{ address: c.creator, role: "contract creator" }];
        token.deployTx ??= c.txHash;
        if (hasRpc(chain) && c.txHash) {
          const tx = await getTx(chain, c.txHash).catch(() => null);
          if (tx?.from && tx.from.toLowerCase() !== c.creator) wallets.unshift({ address: tx.from.toLowerCase(), role: "deployer (tx sender)" });
        }
      }
      done(wallets.map((w) => `${short(w.address)} (${w.role})`).join(", "));
      return wallets;
    })) ?? [];
  const devAddrs = devWallets.map((w) => w.address);

  // talks only to the project's site and GitHub, so it runs alongside everything below
  const techJob = step(ctx, "tech", "Website & GitHub", async (done) => {
    const t = await gatherTech(token, (m) => emit({ t: "step", id: "tech", label: "Website & GitHub", status: "run", detail: m }));
    const fails = t.checks?.filter((c) => c.status === "fail").length ?? 0;
    done(
      `${t.repos.length} repo${t.repos.length === 1 ? "" : "s"} · site ${t.site ? (t.site.ok ? "up" : "down") : "none"} · ${t.checks?.length ?? 0} checks${fails ? `, ${fails} failed` : ""}${t.githubLimited ? " · GitHub busy" : ""}`,
      fails ? "warn" : "ok",
    );
    return t;
  });

  const security = await step(ctx, "security", "Contract security (GoPlus)", async (done) => {
    const s = await goplusTokenSecurity(chain, token.address);
    if (!s) {
      done("not indexed by GoPlus", "skip");
      return undefined;
    }
    done(s.honeypot ? "HONEYPOT" : `buy tax ${((s.buyTax ?? 0) * 100).toFixed(1)}% · sell tax ${((s.sellTax ?? 0) * 100).toFixed(1)}%`, s.honeypot ? "warn" : "ok");
    return s;
  });

  const twins = await step(ctx, "twins", "Other tokens with this ticker", async (done) => {
    const s = await sameTicker({ address: token.address, symbol: token.symbol, name: token.name, marketCap: token.market.marketCap }, devAddrs);
    done(s.count ? `${s.count}${s.capped ? "+" : ""} others${s.sameDev ? ` · ${s.sameDev} by the same dev` : ""}${s.bigger ? " · one is much bigger" : ""}` : "none", s.sameDev || s.bigger ? "warn" : "ok");
    return s;
  });

  const history: { transfers?: ExplorerTokenTx[]; isInfra?: (a: string) => boolean } = {};
  const holders = await step(ctx, "holders", "Holders, snipers & linked wallets", async (done) => {
    const h = await analyzeHolders(chain, token, devAddrs, lists, (m) => emit({ t: "step", id: "holders", label: "Holders, snipers & linked wallets", status: "run", detail: m }), history);
    done(
      [
        `top10 ${h.top10ExInfra.toFixed(1)}%`,
        `${h.clusters.length} linked groups (${h.linkedPercent.toFixed(1)}%)`,
        h.bundle && `bundle: ${h.bundle.wallets} wallets, hold ${h.bundle.heldPercent.toFixed(1)}%`,
        h.fresh && `${h.fresh.count}/${h.fresh.sampled} fresh`,
        h.devDistribution && `dev sent to ${h.devDistribution.recipients}`,
        `${h.transfersRead ?? 0} transfers read`,
      ]
        .filter(Boolean)
        .join(" · "),
      h.linkedPercent > 10 || h.top10ExInfra > 35 || (h.bundle?.heldPercent ?? 0) >= 10 ? "warn" : "ok",
    );
    return h;
  });

  const flows = devAddrs.length
    ? await step(ctx, "devsells", "Dev buys & sells", async (done) => {
        if (!hasHistory(chain)) {
          done("no history for this chain", "skip");
          return undefined;
        }
        const r = await devFlows(chain, token.address, devAddrs);
        done(r.soldPercent === undefined ? "dev received no tokens" : `sent out ${r.soldPercent.toFixed(1)}% of received`, (r.soldPercent ?? 0) > 20 ? "warn" : "ok");
        return r;
      })
    : undefined;

  const launches = devAddrs.length
    ? await step(ctx, "launches", "Dev launch history (all chains)", async (done) => {
        const h = await launchHistory(devAddrs, {
          onProgress: (m) => emit({ t: "step", id: "launches", label: "Dev launch history (all chains)", status: "run", detail: m }),
        });
        done(`${h.total} launches · ${h.rugged} rugged · ${h.dead} dead · ${h.alive} alive`, h.rugged + h.dead > h.alive ? "warn" : "ok");
        return h;
      })
    : undefined;

  const solWallets = token.creator?.profile?.solanaWallets ?? [];
  const solana = devAddrs.length
    ? await step(ctx, "solana", "Solana & pump.fun launches", async (done) => {
        const s = await solanaHistory(devAddrs, solWallets, (m) => emit({ t: "step", id: "solana", label: "Solana & pump.fun launches", status: "run", detail: m }));
        done(solanaDetail(s), s.wallets.some((w) => w.isRugger) ? "warn" : s.wallets.length || !s.failed.length ? "ok" : "skip");
        return s;
      })
    : undefined;

  const trace = devAddrs.length
    ? await step(ctx, "trace", "Funding trace (3 hops, auto chain)", async (done) => {
        const r = await traceAuto(traceChains((launches?.launches ?? []).map((l) => l.chain), chain.key), devAddrs[0], lists, (m) =>
          emit({ t: "step", id: "trace", label: "Funding trace (3 hops, auto chain)", status: "run", detail: m }),
        );
        if (!r) {
          done("no readable history", "skip");
          return undefined;
        }
        const t = r.trace;
        done(`${r.chain.name}: ${t.ruggerHop ? `rugger found ${t.ruggerHop} hop(s) back` : `${t.nodes.length - 1} hops · ${t.stoppedReason ?? "clean"}`}`, t.ruggerHop ? "warn" : "ok");
        return t;
      })
    : undefined;

  const network = trace && trace.nodes.length > 1
    ? await step(ctx, "network", "Who else the funders paid", async (done) => {
        const nets = await funderNetworks(trace, { holders, devWallets: devAddrs, lists }, {
          onNetwork: (n) => emit({ t: "step", id: "network", label: "Who else the funders paid", status: "run", detail: `hop ${n.depth} ${short(n.funder)}: ${n.totalFunded} wallets · ${n.ruggers} ruggers · ${n.holders} holders · ${n.snipers} snipers` }),
        });
        const bad = nets.reduce((s, n) => s + n.ruggers + n.holders + n.snipers, 0);
        done(nets.length ? `${nets.reduce((s, n) => s + n.totalFunded, 0)} funded wallets · ${bad} linked to ruggers or this token` : "no regular wallet in the funding trail to expand", bad ? "warn" : "ok");
        return nets;
      }, 75_000)
    : undefined;

  const flow = await step(ctx, "flow", "Trading flow & wash check", async (done) => {
    const main = await geckoTopPool(chain, token.address);
    const f = await gatherFlow(chain, main?.address ?? token.market.pairAddress ?? token.poolAddress, { devWallets: devAddrs, holders, network });
    if (!f) {
      done("no trades found", "skip");
      return undefined;
    }
    done(
      `${f.sampled} recent trades · ${f.traders} wallets · ${Math.round(f.roundTripShare)}% round-trip volume${f.insiderSellUsd >= 1 ? ` · insiders sold $${Math.round(f.insiderSellUsd).toLocaleString()}` : ""}`,
      f.roundTripShare >= 50 || f.insiderSellUsd >= 100 ? "warn" : "ok",
    );
    return f;
  });

  const traders = history.transfers?.length
    ? await step(ctx, "traders", "Top traders & who profited", async (done) => {
        const t = await gatherTraders(
          chain,
          { address: token.address, deployedAt: token.deployedAt, priceUsd: token.market.priceUsd, poolAddress: token.poolAddress ?? token.market.pairAddress },
          history.transfers ?? [],
          Boolean(holders?.historyComplete),
          {
            isInfra: history.isInfra ?? (() => false),
            dev: devAddrs,
            holders,
            devFunders: (trace?.nodes ?? []).slice(1, 4).map((n) => n.address),
            launchBuy: token.v5?.launchBuy,
          },
          (m) => emit({ t: "step", id: "traders", label: "Top traders & who profited", status: "run", detail: m }),
        );
        if (!t) {
          done("no price history for this pool", "skip");
          return undefined;
        }
        done(
          `${t.swaps.toLocaleString()} swaps · ${t.wallets} traders · ${t.profitable} in profit · ${t.linkedWinners} top winners linked`,
          t.linkedWinners >= 3 || t.insiderProfit >= 1000 ? "warn" : "ok",
        );
        return t;
      })
    : undefined;

  const devGoplus = devAddrs.length
    ? ((await step(ctx, "devflags", "Dev wallet reputation (GoPlus)", async (done) => {
        const flags = await goplusAddressFlags(chain, devAddrs[0]);
        done(flags.length ? flags.join(", ") : "no flags", flags.length ? "warn" : "ok");
        return flags;
      })) ?? [])
    : [];

  const tech = await techJob;

  const flagged = devAddrs.some((d) => lists.flagged.some((f) => f.toLowerCase() === d));
  const dev = devAddrs.length
    ? {
        primary: devAddrs[0],
        wallets: devWallets,
        soldPercent: flows?.soldPercent,
        receivedTokens: flows?.received,
        sentTokens: flows?.sent,
        flagged,
        goplusFlags: devGoplus,
      }
    : undefined;

  const hs = scoreHolders(holders, security, token.warnings, token.v5);
  const ds = scoreDev(dev, launches, trace, token.address, token.creator);
  const ns = scoreNetworks(network);
  hs.score = clamp(hs.score + ns.holderDelta);
  ds.score = clamp(ds.score + ns.devDelta);
  for (const x of ns.findings) (x.area === "holders" ? hs : ds).findings.push(x);
  const ss = scoreSolana(solana);
  ds.score = clamp(ds.score + ss.devDelta);
  ds.findings.push(...ss.findings);
  const ts = scoreTraders(traders);
  hs.score = clamp(hs.score + ts.holderDelta);
  ds.score = clamp(ds.score + ts.devDelta);
  for (const x of ts.findings) (x.area === "dev" ? ds : hs).findings.push(x);
  const fs = scoreFlow(flow, holders?.holderCount, token.market.volume24h);
  hs.score = clamp(hs.score + fs.holderDelta);
  ds.score = clamp(ds.score + fs.devDelta);
  for (const x of fs.findings) (x.area === "dev" ? ds : hs).findings.push(x);
  hs.findings.push(...twinFindings(token.symbol, twins, (n) => `$${fmt(n)}`));
  const coverage = tokenCoverage({ chain: chain.key, holders, devSells: flows, launches, trace, traders, network });
  const { scores, findings } = combine(
    hs,
    ds,
    scoreTech(tech, token.deployedAt),
    token.market,
  );

  return {
    version: 1,
    stamp: scanStamp(),
    scannedAt: new Date().toISOString(),
    token,
    holders,
    flow,
    traders,
    dev,
    launches,
    solana,
    trace,
    network,
    tech,
    security,
    findings,
    scores: applyCoverage(scores, coverage),
    coverage,
    sameTicker: twins,
    errors: ctx.errors,
  };
}

export const SUPPORTED_CHAINS = CHAIN_LIST.map((c) => c.key);

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
