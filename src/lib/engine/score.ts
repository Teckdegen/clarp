// Rule-based scoring. Pure functions: no network, easy to test and tune.
import type {
  ContractSecurity,
  CreatorInfo,
  DevInfo,
  DevLabel,
  Finding,
  FundingTrace,
  HolderAnalysis,
  HoldersLabel,
  LaunchHistory,
  Scores,
  TechCheck,
  TechInfo,
  TechLabel,
  V5Info,
  Verdict,
} from "../types";
import { fmt, isSerialRugger } from "./classify";
import { ledger } from "./ledger";

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const pct = (n: number) => `${n.toFixed(n < 10 ? 1 : 0)}%`;
const shortA = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function holdersLabel(s: number): HoldersLabel {
  return s < 25 ? "RIGGED" : s < 45 ? "SKETCHY" : s < 65 ? "NEUTRAL" : "OK";
}
export function devLabel(s: number): DevLabel {
  return s < 25 ? "RUGGER" : s < 45 ? "RISKY" : s < 65 ? "MIXED" : "CLEAN";
}
export function techLabel(s: number | null): TechLabel {
  if (s === null) return "NO PRODUCT";
  return s < 25 ? "FAKE" : s < 45 ? "WEAK" : s < 65 ? "UNVERIFIED" : "REAL";
}
export function verdictOf(total: number): Verdict {
  return total >= 70 ? "LOOKS LEGIT" : total >= 50 ? "MIXED" : total >= 30 ? "SKETCHY" : "LIKELY RUG";
}

export function scoreHolders(h: HolderAnalysis | undefined, sec: ContractSecurity | undefined, warnings: string[], v5?: V5Info): { score: number; findings: Finding[] } {
  let s = 70;
  const f = ledger(() => s);
  if (h) {
    if (h.top10ExInfra < 0.5) (s -= 10), f.push({ severity: "yellow", area: "holders", text: "No real buyers yet: nearly all supply still sits in the pool" });
    else if (h.top10ExInfra > 50) (s -= 35), f.push({ severity: "red", area: "holders", text: `Top 10 wallets hold ${pct(h.top10ExInfra)} of supply` });
    else if (h.top10ExInfra > 35) (s -= 20), f.push({ severity: "red", area: "holders", text: `Top 10 wallets hold ${pct(h.top10ExInfra)} of supply` });
    else if (h.top10ExInfra > 20) (s -= 8), f.push({ severity: "yellow", area: "holders", text: `Top 10 wallets hold ${pct(h.top10ExInfra)} of supply` });
    else if (h.top10ExInfra < 12) (s += 10), f.push({ severity: "green", area: "holders", text: `Spread out: top 10 hold only ${pct(h.top10ExInfra)}` });

    if (h.devPercent > 10) (s -= 20), f.push({ severity: "red", area: "holders", text: `Dev wallets hold ${pct(h.devPercent)}` });
    else if (h.devPercent > 5) (s -= 10), f.push({ severity: "yellow", area: "holders", text: `Dev wallets hold ${pct(h.devPercent)}` });

    const biggest = h.clusters[0];
    if (h.linkedPercent > 20) (s -= 25);
    else if (h.linkedPercent > 10) (s -= 15);
    else if (h.linkedPercent > 5) (s -= 7);
    if (h.clusters.length) {
      const devFunded = h.clusters.filter((c) => c.funderLabel === "DEV");
      const why = biggest.reasons?.length ? biggest.reasons.slice(0, 2).join(", ") : `funded by ${biggest.funderLabel ?? shortA(biggest.funder)}`;
      f.push({
        // a group that already sold everything is history, not a warning
        severity: h.linkedPercent > 10 ? "red" : h.linkedPercent >= 0.1 ? "yellow" : "info",
        area: "holders",
        text: `${h.clusters.length} linked group${h.clusters.length > 1 ? "s" : ""} hold ${pct(h.linkedPercent)} (largest: ${biggest.members.length} wallet${biggest.members.length > 1 ? "s" : ""}, ${pct(biggest.percent)}: ${why})`,
      });
      if (devFunded.length) (s -= 10), f.push({ severity: "red", area: "holders", text: `Holders funded directly by the dev wallet (${pct(devFunded.reduce((a, c) => a + c.percent, 0))})` });
    }

    if (h.sniperHeldPercent !== undefined) {
      if (h.sniperHeldPercent > 15) (s -= 15), f.push({ severity: "red", area: "holders", text: `Launch-block buyers still hold ${pct(h.sniperHeldPercent)}` });
      else if (h.sniperHeldPercent > 5) (s -= 7), f.push({ severity: "yellow", area: "holders", text: `Launch-block buyers still hold ${pct(h.sniperHeldPercent)}` });
    }
    if (h.bundle) {
      const b = h.bundle;
      const first = b.blocks[0];
      const where = first.offset === 0 ? "the launch block" : `block +${first.offset}`;
      const bought = b.boughtPercent !== undefined ? `, bought ${pct(b.boughtPercent)}` : "";
      if (b.heldPercent >= 10) (s -= 20), f.push({ severity: "red", area: "holders", text: `Bundled launch: ${b.wallets} wallets bought together in ${where}${bought}, still hold ${pct(b.heldPercent)}` });
      else if (b.heldPercent >= 3) (s -= 10), f.push({ severity: "yellow", area: "holders", text: `Bundled launch: ${b.wallets} wallets bought together in ${where}${bought}, still hold ${pct(b.heldPercent)}` });
      else f.push({ severity: "info", area: "holders", text: `${b.wallets} wallets bought together in ${where}${bought}; they've sold almost all of it` });
    }
    if (h.fresh && h.fresh.sampled >= 5) {
      if (h.fresh.percent >= 20) (s -= 12), f.push({ severity: "red", area: "holders", text: `${h.fresh.count} of the top ${h.fresh.sampled} holders are fresh wallets holding ${pct(h.fresh.percent)}` });
      else if (h.fresh.percent >= 8) (s -= 6), f.push({ severity: "yellow", area: "holders", text: `${h.fresh.count} of the top ${h.fresh.sampled} holders are fresh wallets holding ${pct(h.fresh.percent)}` });
    }
    if (h.devDistribution) {
      const d = h.devDistribution;
      const sent = d.sentPercent !== undefined ? ` ${pct(d.sentPercent)}` : " tokens";
      if (d.heldPercent >= 5) (s -= 20), f.push({ severity: "red", area: "holders", text: `Dev sent${sent} to ${d.recipients} wallet${d.recipients > 1 ? "s" : ""} that still hold ${pct(d.heldPercent)}` });
      else if (d.recipients >= 3) (s -= 8), f.push({ severity: "yellow", area: "holders", text: `Dev sent${sent} to ${d.recipients} wallets` });
      else f.push({ severity: "info", area: "holders", text: `Dev sent${sent} to ${d.recipients} wallet${d.recipients > 1 ? "s" : ""}` });
    }
    if (h.sniperSoldShare !== undefined && h.earlyBuyers.length >= 2) {
      if (h.sniperSoldShare >= 80) f.push({ severity: "info", area: "holders", text: `Launch snipers have sold ${Math.round(h.sniperSoldShare)}% of what they bought` });
      else if (h.sniperSoldShare <= 20 && (h.sniperHeldPercent ?? 0) > 5) f.push({ severity: "yellow", area: "holders", text: `Launch snipers are still sitting on ${Math.round(100 - h.sniperSoldShare)}% of their bags` });
    }
    if (h.sniperCount && h.sniperCount > 20) f.push({ severity: "info", area: "holders", text: `${h.sniperCount} sniper swaps in the launch window` });
    if (h.holderCount !== undefined && h.holderCount < 30) (s -= 5), f.push({ severity: "yellow", area: "holders", text: `Only ${h.holderCount} holders` });
  } else {
    s = 50;
    f.push({ severity: "info", area: "holders", text: "Holder data unavailable" });
  }

  for (const w of warnings.slice(0, 3)) {
    const imp = /impersonat/i.test(w);
    s -= imp ? 25 : 10;
    f.push({ severity: "red", area: "contract", text: imp ? "Clanker flags this token as IMPERSONATION" : `Clanker warning: ${w}` });
  }
  if (v5) {
    const r = scoreV5(v5);
    s += r.delta;
    f.push(...r.findings);
  }
  if (sec) {
    if (sec.honeypot) (s = 0), f.push({ severity: "red", area: "contract", text: "GoPlus: honeypot (you may not be able to sell)" });
    if ((sec.sellTax ?? 0) > 0.1) (s -= 20), f.push({ severity: "red", area: "contract", text: `Sell tax ${pct((sec.sellTax ?? 0) * 100)}` });
    if (sec.hiddenOwner) (s -= 15), f.push({ severity: "red", area: "contract", text: "GoPlus: hidden owner" });
    if (sec.canTakeBackOwnership) (s -= 10), f.push({ severity: "yellow", area: "contract", text: "GoPlus: ownership can be taken back" });
    if (sec.transferPausable) (s -= 10), f.push({ severity: "yellow", area: "contract", text: "GoPlus: transfers can be paused" });
    if (sec.mintable) (s -= 10), f.push({ severity: "yellow", area: "contract", text: "GoPlus: supply is mintable" });
  }
  return { score: clamp(s), findings: f };
}

export function scoreDev(
  dev: DevInfo | undefined,
  launches: LaunchHistory | undefined,
  trace: FundingTrace | undefined,
  current?: string,
  creator?: CreatorInfo,
): { score: number; findings: Finding[] } {
  let s = 70;
  const f = ledger(() => s);
  if (creator?.username) f.push({ severity: "green", area: "dev", text: `Launched by @${creator.username} on Farcaster${creator.verifiedAddresses.length ? ` (${creator.verifiedAddresses.length} verified wallet${creator.verifiedAddresses.length > 1 ? "s" : ""})` : ""}`, href: `https://farcaster.xyz/${creator.username}` });
  else if (creator === undefined && current) (s -= 5), f.push({ severity: "yellow", area: "dev", text: "Anonymous launch: no Farcaster identity attached" });
  const p = creator?.profile;
  if (p) {
    const at = creator?.username ? `@${creator.username}` : "The creator";
    const fc = creator?.username ? `https://farcaster.xyz/${creator.username}` : undefined;
    if (p.spamLabel === 0) (s -= 15), f.push({ severity: "red", area: "dev", text: `Farcaster's spam filter rates ${at} as likely spammy`, href: fc });
    if (p.followers < 50) (s -= 5), f.push({ severity: "yellow", area: "dev", text: `${at} has only ${p.followers} followers: no audience behind this launch`, href: fc });
    else if (p.followers >= 5000) (s += 5), f.push({ severity: "green", area: "dev", text: `${at} has ${p.followers.toLocaleString()} followers`, href: fc });
    // follow-farming: follows lots of people, almost nobody follows back
    if (p.following >= 1000 && p.followers / Math.max(1, p.following) < 0.1) (s -= 5), f.push({ severity: "yellow", area: "dev", text: `${at} follows ${p.following.toLocaleString()} but only ${p.followers.toLocaleString()} follow back: follow-farming pattern`, href: fc });
    // bought engagement: big follower count, nobody interacting
    if (p.followers >= 2000 && p.casts.sampled >= 10 && p.casts.avgLikes < 1) (s -= 5), f.push({ severity: "yellow", area: "dev", text: `${at} has ${p.followers.toLocaleString()} followers but averages ${p.casts.avgLikes} likes per cast: followers may be bought`, href: fc });
    if (p.x) f.push({ severity: "green", area: "dev", text: `Verified X account linked: @${p.x}`, href: `https://x.com/${p.x}` });
    if (p.casts.sampled && p.casts.aboutToken === 0) f.push({ severity: "info", area: "dev", text: `${at} hasn't cast about this token in their last ${p.casts.sampled} casts`, href: fc });
    else if (p.casts.aboutToken > 0) f.push({ severity: "info", area: "dev", text: `${at} cast about this token ${p.casts.aboutToken} time${p.casts.aboutToken === 1 ? "" : "s"}`, href: fc });
    if (p.casts.sampled && p.casts.last && Date.now() - Date.parse(p.casts.last) > 90 * 86400_000) f.push({ severity: "info", area: "dev", text: `${at} hasn't cast in ${Math.round((Date.now() - Date.parse(p.casts.last)) / 86400_000)} days` });
  }
  if (dev?.flagged) (s -= 50), f.push({ severity: "red", area: "dev", text: "Dev wallet is in your flagged list" });
  if (dev?.goplusFlags.length) (s -= 40), f.push({ severity: "red", area: "dev", text: `GoPlus flags the dev: ${dev.goplusFlags.join(", ")}` });

  if (dev?.soldPercent !== undefined && (dev.receivedTokens ?? 0) > 0) {
    if (dev.soldPercent > 50) (s -= 20), f.push({ severity: "red", area: "dev", text: `Dev sent out ${pct(dev.soldPercent)} of the tokens it received` });
    else if (dev.soldPercent > 20) (s -= 10), f.push({ severity: "yellow", area: "dev", text: `Dev sent out ${pct(dev.soldPercent)} of the tokens it received` });
    else if (dev.soldPercent < 1) f.push({ severity: "green", area: "dev", text: "Dev hasn't sold" });
  }

  if (launches) {
    const others = launches.launches.filter((l) => l.address !== current?.toLowerCase());
    const bad = others.filter((l) => l.status === "RUGGED" || l.status === "DEAD").length;
    const analysed = others.filter((l) => l.status === "RUGGED" || l.status === "DEAD" || l.status === "ALIVE").length;
    const rugged = others.filter((l) => l.status === "RUGGED").length;
    if (isSerialRugger({ analysed, rugged, dead: bad - rugged })) {
      s -= analysed >= 5 && bad / analysed >= 0.8 ? 45 : 30;
      f.push({ severity: "red", area: "dev", text: `Serial launcher: ${bad} of ${analysed} past launches rugged or died (${rugged} hard rugs)` });
    } else if (bad > 0) {
      s -= Math.min(15, bad * 5);
      f.push({ severity: "yellow", area: "dev", text: `${bad} of ${analysed} past launches rugged or died` });
    } else if (analysed > 0) {
      s += 10;
      f.push({ severity: "green", area: "dev", text: `${analysed} past launch${analysed > 1 ? "es" : ""}, none rugged` });
    } else {
      f.push({ severity: "info", area: "dev", text: "No earlier launches from this wallet on the chains Clanker runs on" });
    }
    if (launches.total >= 20) (s -= 10), f.push({ severity: "yellow", area: "dev", text: `Bulk launcher: ${launches.total} tokens deployed` });
    const chains = new Set(launches.launches.map((l) => l.chain));
    if (chains.size > 1) f.push({ severity: "info", area: "dev", text: `Launched on ${chains.size} chains: ${[...chains].join(", ")}` });
  }

  if (trace) {
    if (trace.ruggerHop !== undefined) {
      const node = trace.nodes.find((n) => n.depth === trace.ruggerHop && n.isRugger)!;
      const hit = trace.ruggerHop === 1 ? 35 : trace.ruggerHop === 2 ? 20 : 10;
      s -= hit;
      f.push({
        severity: trace.ruggerHop <= 2 ? "red" : "yellow",
        area: "dev",
        text: `Funding trace hits a rugger ${trace.ruggerHop} hop${trace.ruggerHop > 1 ? "s" : ""} back (${shortA(node.address)}: ${node.flags[0]})`,
        href: `/address/${node.chain}/${node.address}`,
      });
    }
    const mix = trace.mixer ?? [];
    const high = mix.find((m) => m.level === "high");
    const possible = mix.filter((m) => m.level === "possible");
    if (high) {
      const hit = high.depth <= 1 ? 30 : high.depth === 2 ? 22 : 15;
      s -= hit;
      f.push({ severity: "red", area: "dev", text: `${high.text}: money was mixed to hide where it came from`, href: `/address/${trace.chain}/${high.address}` });
    } else if (possible.length) {
      s -= possible.length >= 2 ? 15 : 10;
      f.push({ severity: "yellow", area: "dev", text: `Might be mixer money: ${possible[0].text}`, href: `/address/${trace.chain}/${possible[0].address}` });
    }
    for (const m of mix.filter((x) => x.level === "info")) f.push({ severity: "info", area: "dev", text: m.text });
    const first = trace.nodes[1];
    if (first?.kind === "hub") f.push({ severity: "info", area: "dev", text: `Dev was funded from ${first.label ?? "an exchange"}` });
    const root = trace.nodes[0];
    if (root?.fundAt && Date.now() - new Date(root.fundAt).getTime() < 2 * 86400_000) {
      s -= 5;
      f.push({ severity: "yellow", area: "dev", text: "Dev wallet was funded less than 2 days ago (fresh wallet)" });
    }
  }
  return { score: clamp(s), findings: f };
}

/** Sum of check deltas from a base of 50 (null when there was nothing to check). */
export function scoreChecks(checks: TechCheck[]): number | null {
  if (!checks.some((c) => c.status !== "info")) return null;
  return Math.max(0, Math.min(100, Math.round(50 + checks.reduce((a, c) => a + c.delta, 0))));
}

export function scoreTech(tech: TechInfo | undefined, deployedAt?: string): { score: number | null; findings: Finding[] } {
  if (tech?.checks) {
    const score = scoreChecks(tech.checks);
    if (score === null) return { score: null, findings: [{ severity: "info", area: "tech", text: "No website, GitHub or product claims: nothing to verify (meme only)" }] };
    const sev = { fail: "red", warn: "yellow", pass: "green", info: "info" } as const;
    const findings: Finding[] = tech.checks
      .filter((c) => c.status !== "info" || c.group === "claims")
      .map((c) => ({ severity: sev[c.status], area: "tech" as const, text: c.title, href: c.href, points: c.delta }));
    if (tech.githubLimited) findings.push({ severity: "info", area: "tech", text: "GitHub was busy, so their code was only partly checked" });
    return { score, findings };
  }
  const f: Finding[] = [];
  if (!tech || (!tech.site && !tech.repos.length)) return { score: null, findings: [{ severity: "info", area: "tech", text: "No website or GitHub: nothing to verify (meme only)" }] };
  let s = 50;
  const launch = deployedAt ? new Date(deployedAt).getTime() : undefined;
  const repo = [...tech.repos].sort((a, b) => b.commits - a.commits)[0];
  if (repo) {
    s += 15;
    const spanDays = repo.firstCommit && repo.lastCommit ? (new Date(repo.lastCommit).getTime() - new Date(repo.firstCommit).getTime()) / 86400_000 : 0;
    if (repo.fork) (s -= 20), f.push({ severity: "red", area: "tech", text: `GitHub repo is a fork${repo.parent ? ` of ${repo.parent}` : ""}`, href: repo.url });
    if (repo.commits <= 3) (s -= 15), f.push({ severity: "red", area: "tech", text: `Repo has only ${repo.commits} commit${repo.commits === 1 ? "" : "s"}`, href: repo.url });
    else if (repo.commits >= 20 && spanDays >= 7) (s += 20), f.push({ severity: "green", area: "tech", text: `Active repo: ${repo.commitsCapped ? "100+" : repo.commits} commits over ${Math.round(spanDays)} days by ${repo.authors} author${repo.authors > 1 ? "s" : ""}`, href: repo.url });
    else f.push({ severity: "info", area: "tech", text: `Repo: ${repo.commits} commits over ${Math.round(spanDays)} days`, href: repo.url });
    if (launch) {
      const before = (launch - new Date(repo.createdAt).getTime()) / 3600_000;
      if (before < 48) (s -= 10), f.push({ severity: "yellow", area: "tech", text: `Repo created ${before < 0 ? "after" : `${Math.round(before)}h before`} the token launch`, href: repo.url });
    }
    if (repo.ownerCreatedAt && Date.now() - new Date(repo.ownerCreatedAt).getTime() < 30 * 86400_000) (s -= 10), f.push({ severity: "yellow", area: "tech", text: "GitHub account is less than 30 days old", href: repo.url });
    if (repo.stars > 20) s += 5;
    if (repo.sizeKb < 20) (s -= 10), f.push({ severity: "yellow", area: "tech", text: `Repo is tiny (${repo.sizeKb} KB)`, href: repo.url });
  }
  const site = tech.site;
  if (site) {
    if (!site.ok) (s -= 15), f.push({ severity: "red", area: "tech", text: `Website doesn't load (${site.error})`, href: site.url });
    else {
      if (site.templateHints.length) (s -= 15), f.push({ severity: "red", area: "tech", text: `Website looks like a template: ${site.templateHints.join(", ")}`, href: site.url });
      if (site.mentionsContract) (s += 10), f.push({ severity: "green", area: "tech", text: "Website shows this exact contract address", href: site.url });
      else f.push({ severity: "yellow", area: "tech", text: "Website doesn't show this contract address", href: site.url });
    }
    if (site.domainCreated) {
      const days = (Date.now() - new Date(site.domainCreated).getTime()) / 86400_000;
      if (days < 7) (s -= 10), f.push({ severity: "red", area: "tech", text: `Domain registered ${Math.max(0, Math.round(days))} days ago` });
      else if (days > 365) (s += 5), f.push({ severity: "green", area: "tech", text: `Domain is ${Math.round(days / 365)}+ years old` });
    }
  }
  return { score: clamp(s), findings: f };
}

export function combine(
  holders: { score: number; findings: Finding[] },
  dev: { score: number; findings: Finding[] },
  tech: { score: number | null; findings: Finding[] },
  market?: { marketCap?: number; change24h?: number },
): { scores: Scores; findings: Finding[] } {
  const parts: [number, number][] = [
    [holders.score, 0.4],
    [dev.score, 0.4],
  ];
  if (tech.score !== null) parts.push([tech.score, 0.2]);
  const w = parts.reduce((a, [, x]) => a + x, 0);
  let total = parts.reduce((a, [v, x]) => a + v * x, 0) / w;
  // A rigged distribution or a rugger dev should dominate, not be averaged away.
  total = Math.min(total, Math.min(holders.score, dev.score) + 30);
  total = clamp(total);

  const tag = (list: Finding[], part: Finding["part"]) => list.map((x) => ({ ...x, part }));
  const findings: Finding[] = [...tag(holders.findings, "holders"), ...tag(dev.findings, "dev"), ...tag(tech.findings, "tech")];
  if (market?.change24h !== undefined && market.change24h < -70) findings.push({ severity: "red", area: "market", text: `Down ${pct(-market.change24h)} in 24h` });
  if (market?.marketCap !== undefined) findings.push({ severity: "info", area: "market", text: `Market cap $${fmt(market.marketCap)}` });

  const order = { red: 0, yellow: 1, green: 2, info: 3 } as const;
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  const reds = findings.filter((x) => x.severity === "red").slice(0, 2).map((x) => x.text);
  const greens = findings.filter((x) => x.severity === "green").slice(0, 1).map((x) => x.text);
  const summary = reds.length ? [...reds, ...(greens.length ? [`but ${greens[0].charAt(0).toLowerCase()}${greens[0].slice(1)}`] : [])].join("; ") : greens.length ? greens.join("; ") : "No major red flags found";

  return {
    scores: {
      holders: holders.score,
      holdersLabel: holdersLabel(holders.score),
      dev: dev.score,
      devLabel: devLabel(dev.score),
      tech: tech.score,
      techLabel: techLabel(tech.score),
      total,
      verdict: verdictOf(total),
      summary: summary + ".",
    },
    findings,
  };
}

/** Clanker v5 launch-config rules (tax, launch buy, anti-snipe, where the tax goes). */
export function scoreV5(v: V5Info): { delta: number; findings: Finding[] } {
  let d = 0;
  const f = ledger(() => d);
  f.push({ severity: "green", area: "contract", text: "Liquidity is locked forever (v5): a rug here can only mean insiders dumping" });
  f.push({ severity: v.sellTax >= 8 ? "yellow" : "info", area: "contract", text: `Tax: ${v.buyTax.toFixed(1)}% buy / ${v.sellTax.toFixed(1)}% sell` });
  if (v.sellTax >= 8) d -= 5;

  if (v.launchBuy) {
    const p = v.launchBuy.percentSupply;
    const txt = `Dev bought ${p.toFixed(p < 1 ? 2 : 1)}% of supply at launch (${v.launchBuy.eth.toFixed(3)} ETH)`;
    if (p >= 10) (d -= 20), f.push({ severity: "red", area: "holders", text: txt });
    else if (p >= 5) (d -= 12), f.push({ severity: "red", area: "holders", text: txt });
    else if (p >= 2) (d -= 5), f.push({ severity: "yellow", area: "holders", text: txt });
    else f.push({ severity: "info", area: "holders", text: txt });
  } else f.push({ severity: "green", area: "holders", text: "No dev buy at launch" });

  if (!v.antiSnipe) (d -= 8), f.push({ severity: "yellow", area: "contract", text: "Anti-snipe was OFF: insiders could buy the first seconds at normal tax" });
  else f.push({ severity: "green", area: "contract", text: `Anti-snipe on: first ${v.antiSnipeWindow ?? 20}s cost snipers up to 99%` });

  const outside = v.recipients.filter((r) => !r.isCreator && r.share >= 50);
  for (const r of outside) f.push({ severity: "yellow", area: "contract", text: `${r.share}% of the creator tax goes to ${shortA(r.address)}, not the creator`, href: `/address/base/${r.address}` });
  if (v.split.dividends > 0) (d += 3), f.push({ severity: "green", area: "contract", text: `${v.split.dividends}% of the tax is paid to holders as dividends` });
  if (v.split.burn > 0) (d += 3), f.push({ severity: "green", area: "contract", text: `${v.split.burn}% of the tax buys and burns the token` });
  if (v.metadataEditable) f.push({ severity: "info", area: "contract", text: "Creator can still edit the token's metadata and socials" });
  return { delta: d, findings: f };
}
