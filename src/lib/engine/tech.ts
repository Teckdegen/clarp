// "Is the tech real", without AI. Every answer comes from something that can be checked:
// what's in the repo, how its history was made, whether it's even theirs, whether anything shipped
// (packages, releases, a working app with wallet code), what the website really is, and whether the
// token's own claims (AI agent, app, bot, open source, audited) are backed by any of it.
import { HttpError, pool } from "../http";
import { scoreChecks } from "./score";
import { deepRepo, parseGithub, repoInfo, topRepoOf } from "../sources/github";
import { cratePackage, npmPackage, pypiPackage } from "../sources/registry";
import { checkLink, checkSite, siteOf, telegramExists } from "../sources/site";
import type { PublishedPackage, RepoInfo, SiteLink, TechCheck, TechInfo, TokenInfo } from "../types";

const SOCIAL = /(^|\.)(x\.com|twitter\.com|t\.me|telegram\.(me|org)|discord\.(gg|com)|warpcast\.com|farcaster\.xyz|github\.com|youtube\.com|youtu\.be|tiktok\.com|instagram\.com|dexscreener\.com|dextools\.io|clanker\.world|basescan\.org|etherscan\.io|zora\.co|geckoterminal\.com|coingecko\.com|coinmarketcap\.com|uniswap\.org|linktr\.ee|medium\.com|reddit\.com)$/i;

export const AUDITORS = /certik|hacken|cyfrin|spearbit|code4rena|code-423n4|sherlock|zellic|trailofbits|trail of bits|openzeppelin\.com\/(security|audits)|consensys\.(net|io)\/diligence|pashov|halborn|quantstamp|peckshield|solidproof|interfi|cantina|blocksec|omniscia|veridise|chainsecurity|guardian/i;

const CLAIMS: [RegExp, string][] = [
  [/\b(ai|a\.i\.|agentic|ai[- ]agents?|llm|gpt|autonomous|machine learning|neural|inference)\b/i, "AI"],
  [/\b(agent|agents)\b/i, "an agent"],
  [/\b(d?app|platform|protocol|terminal|dashboard|saas|marketplace|exchange|dex|wallet)\b/i, "an app"],
  [/\b(tele(gram)? ?bot|(trading|sniper|tg|discord) bot|\bbot\b)/i, "a bot"],
  [/\b(sdk|api|framework|library|infra(structure)?|plugin|tooling|oracle)\b/i, "dev tooling"],
  [/\b(game|gaming|play[- ]to[- ]earn|p2e)\b/i, "a game"],
  [/open[- ]?source/i, "open source"],
  [/\baudit(ed|s)?\b/i, "an audit"],
];

export function pickWebsite(links: { type: string; url: string }[]): string | undefined {
  const explicit = links.find((l) => /web|site/i.test(l.type) && l.url && !SOCIAL.test(hostname(l.url)));
  if (explicit) return explicit.url;
  return links.find((l) => l.url && /^https?:\/\//i.test(l.url) && !SOCIAL.test(hostname(l.url)))?.url;
}

function hostname(url: string) {
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function claimsIn(text: string): string[] {
  return CLAIMS.filter(([re]) => re.test(text)).map(([, c]) => c);
}

const DAY = 86400_000;
const days = (ms: number) => Math.round(ms / DAY);
const ago = (iso?: string) => (iso ? Date.now() - Date.parse(iso) : NaN);
const kb = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const span = (d: number) => (d >= 60 ? `${Math.round(d / 30)} months` : `${d} day${d === 1 ? "" : "s"}`);

export async function gatherTech(token: Pick<TokenInfo, "address" | "name" | "symbol" | "description" | "links" | "deployedAt" | "creator">, progress: (m: string) => void): Promise<TechInfo> {
  const notes: string[] = [];
  const links = token.links ?? [];
  const website = pickWebsite(links);
  progress(website ? `opening ${hostname(website)}` : "no website linked");
  const site = website ? await checkSite(website, { contract: token.address, symbol: token.symbol, name: token.name }) : undefined;
  if (site) progress(site.ok ? `site loaded: ${site.title ?? site.url}` : `site failed: ${site.error}`);

  // GitHub: links from the token itself first, then from its website
  const ghFrom = new Map<string, "token" | "website">();
  for (const l of links) if (/github\.com/i.test(l.url)) ghFrom.set(l.url, "token");
  for (const u of site?.githubLinks ?? []) if (!ghFrom.has(u)) ghFrom.set(u, "website");
  const targets: { owner: string; repo: string; source: "token" | "website" }[] = [];
  let githubLimited = false;
  for (const [u, source] of ghFrom) {
    const p = parseGithub(u);
    if (!p) continue;
    if (p.repo) targets.push({ owner: p.owner, repo: p.repo, source });
    else {
      const top = await topRepoOf(p.owner).catch((e) => {
        if (e instanceof HttpError && (e.status === 403 || e.status === 429)) githubLimited = true;
        return undefined;
      });
      if (top) targets.push({ ...top, source });
      else if (!githubLimited) notes.push(`GitHub ${p.owner}: no public repos`);
    }
  }
  const unique = [...new Map(targets.map((t) => [`${t.owner}/${t.repo}`.toLowerCase(), t])).values()].slice(0, 3);
  if (unique.length) progress(`reading ${unique.length} GitHub repo${unique.length > 1 ? "s" : ""}`);
  const repos = (
    await pool(unique, 2, async (t) => {
      try {
        return { ...(await repoInfo(t.owner, t.repo)), source: t.source } as RepoInfo;
      } catch (e) {
        if (e instanceof HttpError && (e.status === 403 || e.status === 429)) githubLimited = true;
        throw e;
      }
    })
  ).filter(Boolean) as RepoInfo[];

  // deep-read the most substantial repo
  const primary = [...repos].sort((a, b) => b.commits - a.commits || b.stars - a.stars)[0];
  if (primary) {
    progress(`deep-reading ${primary.fullName}`);
    try {
      primary.deep = await deepRepo(...(primary.fullName.split("/") as [string, string]));
      const d = primary.deep;
      const pk = await Promise.all([
        d.packageName ? npmPackage(d.packageName, primary.fullName) : undefined,
        d.pyName ? pypiPackage(d.pyName, primary.fullName) : undefined,
        d.crateName ? cratePackage(d.crateName, primary.fullName) : undefined,
      ]);
      primary.packages = pk.filter(Boolean) as PublishedPackage[];
    } catch (e) {
      if (e instanceof HttpError && (e.status === 403 || e.status === 429)) githubLimited = true;
    }
  }
  if (unique.length && !repos.length) notes.push(githubLimited ? "GitHub rate limit hit: add a free GITHUB_TOKEN to read repos." : "GitHub links found but repos could not be read (private or deleted).");
  if (githubLimited) progress("GitHub rate limit hit");

  // other links: dead or alive, and Telegram bots
  const others = links
    .map((l) => l.url)
    .filter((u) => u && /^https?:\/\//i.test(u) && u !== website && !SOCIAL.test(hostname(u)))
    .slice(0, 4);
  const linkChecks = (await pool(others, 3, (u) => checkLink(u, hostname(u)))).filter(Boolean) as SiteLink[];
  const tgHandles = [
    ...new Set(
      links
        .map((l) => l.url.match(/t(?:elegram)?\.me\/([A-Za-z0-9_]{4,32})(?:[/?]|$)/i)?.[1])
        .filter((h): h is string => Boolean(h) && !/^(joinchat|addlist|share|s)$/i.test(h!)),
    ),
  ].slice(0, 2);
  const telegram = (
    await Promise.all(
      tgHandles.map(async (h) => {
        const r = await telegramExists(h);
        return r ? { handle: h, ...r } : undefined;
      }),
    )
  ).filter(Boolean) as TechInfo["telegram"];

  const claims = claimsIn([token.description, site?.description, site?.title].filter(Boolean).join(" \n "));
  const tech: TechInfo = { repos, site, hasProduct: false, notes, claims, links: linkChecks, telegram, githubLimited };
  tech.checks = buildChecks(tech, token);
  const sum = scoreChecks(tech.checks);
  tech.hasProduct = tech.checks.some((c) => c.status === "pass" && (c.group === "product" || c.group === "code"));
  tech.verdict = verdictLine(tech.checks, sum);
  return tech;
}


function verdictLine(checks: TechCheck[], score: number | null) {
  if (score === null) return "Nothing to verify: no website, repo or product claims.";
  const fails = checks.filter((c) => c.status === "fail").sort((a, b) => a.delta - b.delta);
  const passes = checks.filter((c) => c.status === "pass").sort((a, b) => b.delta - a.delta);
  const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  if (fails.length && (score < 45 || fails[0].delta <= -20)) return `Doesn't hold up: ${fails.slice(0, 2).map((c) => lc(c.title)).join("; ")}.`;
  if (score >= 70 && passes.length >= 2) return `Looks real: ${passes.slice(0, 3).map((c) => lc(c.title)).join("; ")}.`;
  if (passes.length) return `Partly checks out: ${lc(passes[0].title)}${fails[0] ? `, but ${lc(fails[0].title)}` : ""}.`;
  return `Can't confirm any real tech${fails[0] ? `: ${lc(fails[0].title)}` : ""}.`;
}

/** Turn everything gathered into a checklist. Pure, so it's testable. */
export function buildChecks(tech: TechInfo, token: Pick<TokenInfo, "address" | "symbol" | "name" | "deployedAt" | "creator" | "links">): TechCheck[] {
  const c: TechCheck[] = [];
  const add = (x: TechCheck) => c.push(x);
  const launch = token.deployedAt ? Date.parse(token.deployedAt) : undefined;
  const sym = token.symbol?.replace(/^\$/, "");
  const repo = [...tech.repos].sort((a, b) => Number(Boolean(b.deep)) - Number(Boolean(a.deep)) || b.commits - a.commits)[0];
  const d = repo?.deep;
  const site = tech.site;

  // ---------------- code
  if (repo) {
    if (repo.fork) add({ group: "code", status: "fail", delta: -20, title: `Repo is a fork${repo.parent ? ` of ${repo.parent}` : ""}`, detail: "Someone else's code with a new name on it.", href: repo.url });
    if (d) {
      if (d.codeFiles === 0 && !d.treeTruncated) add({ group: "code", status: "fail", delta: -30, title: "No source code in the repo", detail: `${d.totalFiles} file${d.totalFiles === 1 ? "" : "s"}, none of them code: README, images or config only.`, href: repo.url });
      else if (d.codeBytes < 8 * 1024 && !d.treeTruncated) add({ group: "code", status: "warn", delta: -12, title: `Barely any code (${kb(d.codeBytes)})`, detail: `${d.codeFiles} code file${d.codeFiles === 1 ? "" : "s"}. Not enough to be a working product.`, href: repo.url });
      else
        add({
          group: "code",
          status: "pass",
          delta: d.codeBytes > 200 * 1024 ? 15 : 10,
          title: `Real source code: ${d.codeFiles.toLocaleString()} files, ${kb(d.codeBytes)}`,
          detail: d.languages.length ? `Mostly ${d.languages.map((l) => `.${l.ext} (${l.files})`).join(", ")}` : undefined,
          href: repo.url,
        });
      if (d.templateReadme) add({ group: "code", status: "fail", delta: -12, title: `README is the untouched ${d.templateReadme} template`, detail: "Nobody even wrote a README: the project was generated and pushed.", href: repo.url });
      if (d.hasTests || d.hasCI) add({ group: "code", status: "pass", delta: d.hasTests && d.hasCI ? 6 : 3, title: [d.hasTests && "Has tests", d.hasCI && "CI runs on every push"].filter(Boolean).join(" and "), href: repo.url });
      if (d.archived) add({ group: "code", status: "warn", delta: -5, title: "Repo is archived (read-only, abandoned)", href: repo.url });
    }
  }

  // ---------------- history
  if (repo) {
    const n = repo.commits;
    const pushedDays = d?.commitDates.length ? days(Date.parse(d.commitDates[0]) - Date.parse(d.commitDates[d.commitDates.length - 1])) : undefined;
    if (d && d.backdated >= 3 && d.backdated / Math.max(1, n) >= 0.3)
      add({ group: "history", status: "fail", delta: -25, title: `Fake history: ${d.backdated} of ${n} commits backdated`, detail: "Their dates claim they're days or months older than when they were actually pushed. That's `git commit --date`, used to make a repo look like it has been around.", href: `${repo.url}/commits` });
    if (d?.firstCommitAdditions !== undefined && d.firstCommitAdditions >= 3000 && n <= 5)
      add({ group: "history", status: "fail", delta: -18, title: "Whole codebase dropped in at once", detail: `The first commit added ${d.firstCommitAdditions.toLocaleString()} lines and there are only ${n} commits. Copied in, not built here.`, href: `${repo.url}/commits` });
    else if (n <= 3) add({ group: "history", status: "fail", delta: -12, title: `Only ${n} commit${n === 1 ? "" : "s"}`, href: `${repo.url}/commits` });
    if (d && n >= 2 && d.uploadCommits / n >= 0.6)
      add({ group: "history", status: "warn", delta: -10, title: "Uploaded through the GitHub website", detail: `${d.uploadCommits} of ${n} commits are "Add files via upload" / "Update file" clicks. No real development workflow.`, href: `${repo.url}/commits` });
    if (d?.pushSpanHours !== undefined && n >= 8 && d.pushSpanHours < 24)
      add({ group: "history", status: "warn", delta: -10, title: `All ${n} commits pushed within ${Math.max(1, Math.round(d.pushSpanHours))} hours`, detail: "Built in a single sitting, usually right before launch.", href: `${repo.url}/commits` });
    if (n >= 20 && (pushedDays ?? 0) >= 14 && !(d && d.backdated / n >= 0.3))
      add({ group: "history", status: "pass", delta: 15, title: `Built over time: ${repo.commitsCapped ? "100+" : n} commits across ${span(pushedDays!)}`, detail: `${repo.authors} author${repo.authors === 1 ? "" : "s"}.`, href: `${repo.url}/commits` });
    if (launch) {
      const before = (launch - Date.parse(repo.createdAt)) / 3600_000;
      if (before > 30 * 24) add({ group: "history", status: "pass", delta: 8, title: `Repo existed ${span(days(before * 3600_000))} before the token`, href: repo.url });
      else if (before < 48) add({ group: "history", status: "warn", delta: -10, title: `Repo created ${before < 0 ? "after" : `${Math.max(0, Math.round(before))}h before`} the token launch`, href: repo.url });
      if (d) {
        const after = d.commitDates.filter((x) => Date.parse(x) > launch).length;
        if (after >= 3) add({ group: "history", status: "pass", delta: 6, title: `Still shipping: ${after}${after >= 100 ? "+" : ""} commits since launch`, href: `${repo.url}/commits` });
        else if (after === 0 && Date.now() - launch > 14 * DAY) add({ group: "history", status: "warn", delta: -5, title: "No commits since the token launched", href: `${repo.url}/commits` });
      }
    }
  }

  // ---------------- ownership
  if (repo) {
    const readme = d?.readme?.toLowerCase() ?? "";
    const ev: string[] = [];
    if (readme.includes(token.address.toLowerCase())) {
      ev.push("ca");
      add({ group: "ownership", status: "pass", delta: 10, title: "Repo README shows this contract address", href: repo.url });
    } else if (sym && sym.length >= 2 && new RegExp(`\\$${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(d?.readme ?? "")) {
      ev.push("ticker");
      add({ group: "ownership", status: "pass", delta: 4, title: `Repo README mentions $${sym}`, href: repo.url });
    }
    if (d?.homepage && site?.url && siteOf(hostname(d.homepage)) === siteOf(hostname(site.url))) {
      ev.push("homepage");
      add({ group: "ownership", status: "pass", delta: 5, title: "Repo's homepage is the token's website", href: repo.url });
    }
    const handles = [
      token.creator?.username,
      ...token.links.map((l) => l.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]+)/i)?.[1]).filter(Boolean),
    ]
      .filter(Boolean)
      .map((h) => h!.toLowerCase().replace(/\.eth$/, ""));
    const owner = (d?.ownerLogin ?? repo.fullName.split("/")[0]).toLowerCase();
    if (handles.some((h) => h.length >= 3 && (owner === h || owner.includes(h) || h.includes(owner)))) {
      ev.push("owner");
      add({ group: "ownership", status: "pass", delta: 5, title: `Repo owner matches the creator (${owner})`, href: repo.url });
    }
    if (repo.source === "website") ev.push("site");
    const famous = repo.stars >= 200 && (!launch || launch - Date.parse(repo.createdAt) > 60 * DAY);
    if (!ev.length && famous)
      add({ group: "ownership", status: "fail", delta: -30, title: `Borrowed repo: ${repo.fullName} isn't theirs`, detail: `A popular project (${repo.stars.toLocaleString()} stars) with nothing tying it to this token: no contract, no ticker, different owner. Linking someone else's famous repo is a classic larp.`, href: repo.url });
    else if (!ev.length) add({ group: "ownership", status: "warn", delta: -4, title: "Nothing in the repo ties it to this token", detail: "No contract address, ticker or matching owner. Just a link.", href: repo.url });
    if (repo.ownerCreatedAt && ago(repo.ownerCreatedAt) < 30 * DAY) add({ group: "ownership", status: "warn", delta: -10, title: `GitHub account is ${days(ago(repo.ownerCreatedAt))} days old`, href: repo.url });
    else if (d && (d.ownerRepos ?? 99) <= 2 && (d.ownerFollowers ?? 99) <= 2 && ago(repo.ownerCreatedAt) < 180 * DAY)
      add({ group: "ownership", status: "warn", delta: -6, title: "Throwaway GitHub account", detail: `${d.ownerRepos} public repo${d.ownerRepos === 1 ? "" : "s"}, ${d.ownerFollowers} follower${d.ownerFollowers === 1 ? "" : "s"}.`, href: `https://github.com/${d.ownerLogin}` });
    if (d?.starBurst && repo.stars >= 20 && d.starBurst >= 15 && d.starBurst >= 0.6 * Math.min(repo.stars, 100))
      add({ group: "ownership", status: "warn", delta: -12, title: `Star burst: ${d.starBurst} stars within 48 hours`, detail: "Bought or farmed stars arrive like this, all at once.", href: `${repo.url}/stargazers` });
  }

  // ---------------- product
  for (const p of repo?.packages ?? []) {
    if (p.linksBack)
      add({
        group: "product",
        status: "pass",
        delta: 12,
        title: `Published on ${p.registry} as ${p.name}`,
        detail: [p.downloads !== undefined && `${p.downloads.toLocaleString()} downloads ${p.registry === "npm" ? "last week" : "recently"}`, p.versions && `${p.versions} versions`].filter(Boolean).join(" · ") || undefined,
        href: p.url,
      });
    else add({ group: "product", status: "warn", delta: -6, title: `"${p.name}" on ${p.registry} belongs to a different project`, detail: "The repo's package name is taken by someone else's package: nothing of theirs is published.", href: p.url });
  }
  if (d && d.releases >= 1) add({ group: "product", status: "pass", delta: 5, title: `${d.releases} release${d.releases === 1 ? "" : "s"}${d.latestRelease ? `, latest ${new Date(d.latestRelease).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""}`, href: `${repo!.url}/releases` });
  if (site?.ok) {
    if (site.app) {
      if (!site.app.ok) add({ group: "product", status: "fail", delta: -12, title: `"${site.app.label}" link is broken`, detail: site.app.error, href: site.app.url });
      else if (site.app.web3?.length) add({ group: "product", status: "pass", delta: 12, title: `Working app at ${hostname(site.app.finalUrl ?? site.app.url)}`, detail: `Wallet code inside: ${site.app.web3.join(", ")}.`, href: site.app.url });
      else add({ group: "product", status: "pass", delta: 4, title: `"${site.app.label}" link works`, detail: "No wallet code found on it, so it may just be another page.", href: site.app.url });
    }
    if (site.web3?.length && !site.app?.web3?.length) add({ group: "product", status: "pass", delta: 8, title: "Site has real wallet-connect code", detail: site.web3.join(", "), href: site.url });
    if (site.docs) {
      if (site.docs.ok) add({ group: "product", status: "pass", delta: 4, title: "Docs exist and load", detail: site.docs.title, href: site.docs.url });
      else add({ group: "product", status: "warn", delta: -6, title: "Docs link is broken", detail: site.docs.error, href: site.docs.url });
    }
  }

  // ---------------- website
  if (site) {
    if (!site.ok) add({ group: "website", status: "fail", delta: -15, title: "Website doesn't load", detail: site.error, href: site.url });
    else {
      if (site.templateHints.length) add({ group: "website", status: "fail", delta: -15, title: "Website is a template", detail: site.templateHints.join(", "), href: site.url });
      if (site.canonicalElsewhere) add({ group: "website", status: "warn", delta: -12, title: `Page says it really lives at ${site.canonicalElsewhere}`, detail: "Its canonical / og:url tags point at another site, which is what a copied page looks like.", href: site.url });
      if (site.builder) add({ group: "website", status: /AI site builder/.test(site.builder) ? "warn" : "info", delta: /AI site builder/.test(site.builder) ? -3 : 0, title: `Made with ${site.builder}`, href: site.url });
      if (site.freeHost) add({ group: "website", status: "warn", delta: -4, title: `Hosted on a free subdomain (${site.freeHost})`, href: site.url });
      if ((site.words ?? 0) < 60 && !site.web3?.length && (site.bundleKb ?? 0) < 150) add({ group: "website", status: "warn", delta: -8, title: `Almost no content (${site.words ?? 0} words)`, detail: "A one-screen landing page.", href: site.url });
      if (site.mentionsContract) add({ group: "website", status: "pass", delta: 8, title: "Website shows this exact contract address", href: site.url });
      else if (!site.mentionsToken) add({ group: "website", status: "warn", delta: -4, title: "Website doesn't mention this token at all", href: site.url });
    }
    if (site.domainCreated) {
      const age = days(ago(site.domainCreated));
      if (age < 7) add({ group: "website", status: "fail", delta: -10, title: `Domain registered ${Math.max(0, age)} day${age === 1 ? "" : "s"} ago` });
      else if (age > 365) add({ group: "website", status: "pass", delta: 5, title: `Domain is ${Math.floor(age / 365)}+ year${age >= 730 ? "s" : ""} old` });
    }
    if (site.archivedSince && launch) {
      const lead = days(launch - Date.parse(site.archivedSince));
      if (lead > 30) add({ group: "website", status: "pass", delta: 8, title: `Site was online ${span(lead)} before the token`, detail: `First Wayback Machine capture: ${site.archivedSince.slice(0, 10)}.`, href: `https://web.archive.org/web/*/${hostname(site.url)}` });
    }
  }
  for (const l of tech.links ?? []) if (!l.ok) add({ group: "website", status: "warn", delta: -4, title: `Dead link: ${l.label}`, detail: l.error, href: l.url });

  // ---------------- claims
  const claims = tech.claims ?? [];
  const backed = c.some((x) => x.status === "pass" && (x.group === "product" || x.group === "code"));
  const product = claims.filter((x) => !["open source", "an audit"].includes(x));
  if (product.length) {
    if (backed) add({ group: "claims", status: "info", delta: 0, title: `Claims ${list(product)}: there is real work behind it` });
    else add({ group: "claims", status: "fail", delta: -15, title: `Claims ${list(product)}, nothing real found`, detail: "No working code, app, package or docs back it up." });
  }
  if (claims.includes("open source") && !tech.repos.length) add({ group: "claims", status: "warn", delta: -8, title: "Says open source, but no code is public" });
  if (claims.includes("an audit")) {
    const audit = [...token.links.map((l) => l.url), ...(site?.auditLinks ?? [])].find((u) => AUDITORS.test(u));
    if (audit) add({ group: "claims", status: "pass", delta: 5, title: "Audit report is linked", href: audit });
    else add({ group: "claims", status: "warn", delta: -8, title: "Claims an audit, no report linked" });
  }
  for (const t of tech.telegram ?? []) {
    if (!t.exists) add({ group: "claims", status: "fail", delta: -10, title: `Telegram @${t.handle} doesn't exist`, href: `https://t.me/${t.handle}` });
    else if (t.isBot && claims.includes("a bot")) add({ group: "claims", status: "pass", delta: 5, title: `Telegram bot @${t.handle} exists`, detail: t.title, href: `https://t.me/${t.handle}` });
  }
  return c;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
