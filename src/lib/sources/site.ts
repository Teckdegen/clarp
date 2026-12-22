// Project website check, rule-based. Does it load, is it a template or a clone, is there a real app behind it,
// do its app/docs links work, how old is the domain, did it exist before the token.
//
// Token links are written by whoever launched the token, so every fetch here goes through `safeFetch`:
// http(s) only, no private/LAN/loopback hosts (checked after DNS too), redirects followed by hand and re-checked.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { SiteInfo, SiteLink } from "../types";
import { fetchJson, errMsg } from "../http";
import { firstArchived } from "./registry";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";

const TEMPLATE_HINTS: [RegExp, string][] = [
  [/lorem ipsum/i, "lorem ipsum placeholder text"],
  [/<title>\s*(vite \+ react|react app|create next app|my v0 project|vite app|my app|document|untitled)\s*<\/title>/i, "default framework title"],
  [/coming soon/i, "'coming soon' page"],
  [/under construction/i, "'under construction' page"],
  [/<body[^>]*>\s*<div id="(root|app)"><\/div>\s*(<script[^>]*><\/script>\s*)*<\/body>/i, "empty single-page shell"],
];

const BUILDERS: [RegExp, string][] = [
  [/generator" content="(carrd|webflow|wix|framer|squarespace|godaddy|hostinger|wordpress)/i, "$1"],
  [/carrd\.co|_carrd/i, "Carrd"],
  [/framerusercontent\.com|framer\.(website|app)/i, "Framer"],
  [/webflow\.(io|com)\/|data-wf-site/i, "Webflow"],
  [/gpt-engineer|lovable\.(app|dev)/i, "Lovable (AI site builder)"],
  [/v0\.dev|my v0 project/i, "v0 (AI site builder)"],
  [/bolt\.new|stackblitz/i, "Bolt (AI site builder)"],
];

const FREE_HOSTS = /\.(vercel\.app|netlify\.app|github\.io|pages\.dev|carrd\.co|webflow\.io|framer\.(website|app|ai)|wixsite\.com|replit\.app|repl\.co|glitch\.me|onrender\.com|herokuapp\.com|firebaseapp\.com|web\.app|lovable\.app|surge\.sh|fleek\.co|notion\.site|super\.site|linktr\.ee|bio\.link|beacons\.ai)$/i;

const WEB3_LIBS: [RegExp, string][] = [
  [/wagmi/i, "wagmi"],
  [/rainbowkit/i, "RainbowKit"],
  [/walletconnect/i, "WalletConnect"],
  [/web3modal|@reown|reown-appkit|appkit/i, "Reown AppKit"],
  [/\bviem\b/i, "viem"],
  [/ethers\.(js|providers)|ethersproject/i, "ethers"],
  [/privy\.io|@privy-io/i, "Privy"],
  [/dynamic-labs|dynamicauth/i, "Dynamic"],
  [/thirdweb/i, "thirdweb"],
  [/onchainkit/i, "OnchainKit"],
  [/miniapp-sdk|frame-sdk|@farcaster\/(frame|miniapp)/i, "Farcaster mini app"],
  [/eth_requestAccounts/, "wallet connect"],
];

const APP_TEXT = /^\s*((launch|open|enter|use|go to|try|start)\s+(the\s+)?(app|dapp|platform|terminal|dashboard|agent|bot|beta|demo)|app|dapp|dashboard|try it( now)?|get started)\s*[→>]?\s*$/i;

// ---------------------------------------------------------------------------
// Safe fetching

function isPrivateIp(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
}

function isPrivateHostname(host: string) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIP(h)) return isPrivateIp(h);
  return h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan") || !h.includes(".");
}

async function assertPublic(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error(`refused: ${url.protocol} link`);
  if (url.username || url.password) throw new Error("refused: credentials in link");
  if (isPrivateHostname(url.hostname)) throw new Error("refused: private or local host");
  if (!isIP(url.hostname.replace(/^\[|\]$/g, ""))) {
    const addrs = await lookup(url.hostname, { all: true }).catch(() => {
      throw new Error("domain does not resolve");
    });
    if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("refused: domain points at a private address");
  }
}

export interface SafePage {
  text: string;
  finalUrl: string;
  status: number;
}

const pageCache = new Map<string, { at: number; v: SafePage }>();

/** GET a page the token creator controls. Never reaches private/LAN hosts, follows redirects by hand. */
export async function safeFetch(input: string, opts: { maxBytes?: number; timeoutMs?: number } = {}): Promise<SafePage> {
  const hit = pageCache.get(input);
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.v;
  const { bytes, finalUrl, status } = await safeBytes(input, opts);
  const v = { text: new TextDecoder().decode(bytes), finalUrl, status };
  pageCache.set(input, { at: Date.now(), v });
  return v;
}

/** The same guarded GET, as raw bytes (token logos). `cut` is true when the file was bigger than maxBytes. */
export async function safeBytes(input: string, opts: { maxBytes?: number; timeoutMs?: number } = {}): Promise<{ bytes: Uint8Array; finalUrl: string; status: number; cut: boolean }> {
  let url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  for (let hop = 0; hop < 6; hop++) {
    await assertPublic(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 10_000);
    try {
      const res = await fetch(url, {
        redirect: "manual",
        signal: ctrl.signal,
        cache: "no-store",
        headers: { "user-agent": UA, accept: "text/html,application/javascript,*/*;q=0.8", "accept-language": "en" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = new URL(res.headers.get("location")!, url);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const max = opts.maxBytes ?? 1_500_000;
      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (reader && size < max) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.byteLength;
      }
      reader?.cancel().catch(() => undefined);
      const buf = new Uint8Array(Math.min(size, max));
      let o = 0;
      for (const c of chunks) {
        const take = Math.min(c.byteLength, buf.byteLength - o);
        buf.set(c.subarray(0, take), o);
        o += take;
        if (o >= buf.byteLength) break;
      }
      return { bytes: buf, finalUrl: url.toString(), status: res.status, cut: size >= max };
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new Error("timed out");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("too many redirects");
}

/** Does a link work? */
export async function checkLink(url: string, label: string): Promise<SiteLink> {
  try {
    const r = await safeFetch(url, { maxBytes: 400_000 });
    return { label, url, ok: true, finalUrl: r.finalUrl, title: titleOf(r.text) };
  } catch (e) {
    return { label, url, ok: false, error: errMsg(e) };
  }
}

// ---------------------------------------------------------------------------
// Page analysis

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return undefined;
  }
}

/** last two labels (three for co.uk-style), good enough to compare "same site" */
export function siteOf(host: string) {
  const p = host.split(".");
  return (p.length > 2 && p[p.length - 2].length <= 3 && p[p.length - 1].length === 2 ? p.slice(-3) : p.slice(-2)).join(".");
}

const titleOf = (html: string) => html.match(/<title[^>]*>([^<]{0,200})<\/title>/i)?.[1]?.trim();

function decode(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
}

function visibleText(html: string) {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function anchors(html: string, base: string) {
  const out: { href: string; text: string }[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]{0,400}?)<\/a>/gi)) {
    try {
      const href = new URL(decode(m[1]), base).toString();
      if (!/^https?:/i.test(href)) continue;
      out.push({ href, text: visibleText(m[2]).slice(0, 60) });
    } catch {
      /* bad href */
    }
  }
  return out;
}

function meta(html: string, key: string) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, "i");
  const m = html.match(re);
  return m ? decode(m[1] ?? m[2] ?? "") : undefined;
}

async function domainCreated(host: string): Promise<string | undefined> {
  try {
    const r = await fetchJson<{ events?: { eventAction: string; eventDate: string }[] }>(`https://rdap.org/domain/${siteOf(host)}`, { ttl: 86400, timeoutMs: 8000 });
    return r.events?.find((e) => e.eventAction === "registration")?.eventDate;
  } catch {
    return undefined;
  }
}

/** Scan the page and up to two of its own JS bundles for wallet/web3 libraries. */
async function web3In(html: string, base: string): Promise<{ libs: string[]; bundleKb: number; scripts: number }> {
  const srcs = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)]
    .map((m) => {
      try {
        return new URL(decode(m[1]), base).toString();
      } catch {
        return undefined;
      }
    })
    .filter((u): u is string => Boolean(u));
  const own = srcs.filter((u) => {
    const h = hostOf(u);
    const b = hostOf(base);
    return h && b && siteOf(h) === siteOf(b) && !/googletagmanager|analytics|gtag|hotjar|clarity|plausible|vercel-insights|_vercel\/(insights|speed)/i.test(u);
  });
  // biggest-looking bundles first: main/index/app/page chunks
  own.sort((a, b) => Number(/main|index|app|page|_app|entry/i.test(b)) - Number(/main|index|app|page|_app|entry/i.test(a)));
  let text = html;
  let bundleKb = 0;
  for (const u of own.slice(0, 3)) {
    try {
      const r = await safeFetch(u, { maxBytes: 3_000_000, timeoutMs: 12_000 });
      text += r.text;
      bundleKb += Math.round(r.text.length / 1024);
    } catch {
      /* skip */
    }
  }
  const libs = [...new Set(WEB3_LIBS.filter(([re]) => re.test(text)).map(([, n]) => n))];
  return { libs, bundleKb, scripts: srcs.length };
}

export async function checkSite(url: string, token: { contract: string; symbol?: string; name?: string }): Promise<SiteInfo> {
  const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  const host = hostOf(normalized);
  const base: SiteInfo = { url: normalized, ok: false, mentionsContract: false, templateHints: [], githubLinks: [] };
  if (!host) return { ...base, error: "invalid link" };
  if (isPrivateHostname(host)) return { ...base, error: "refused: private or local host" };
  const created = domainCreated(host);
  // only captures made after the current registration count (an expired domain's old owner isn't this project)
  const archived = created.then((d) => firstArchived(host, d));
  try {
    const r = await safeFetch(normalized);
    const html = r.text;
    const finalHost = hostOf(r.finalUrl) ?? host;
    const text = visibleText(html);
    const lower = html.toLowerCase();
    const links = anchors(html, r.finalUrl);

    // claims its real home is somewhere else
    const canon = [html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1], meta(html, "og:url")]
      .map((u) => (u ? hostOf(decode(u)) : undefined))
      .find((h) => h && siteOf(h) !== siteOf(finalHost) && !/localhost|example\.com|vercel\.app|netlify\.app/.test(h));

    // app + docs links
    const appA =
      links.find((a) => APP_TEXT.test(a.text) && a.href.replace(/\/$/, "") !== r.finalUrl.replace(/\/$/, "")) ??
      links.find((a) => /^app\.|^dapp\./i.test(hostOf(a.href) ?? "") && siteOf(hostOf(a.href)!) === siteOf(finalHost));
    const docsA = links.find((a) => /^docs?\.|gitbook\.io$|\.gitbook\.io$|mintlify|readme\.io$/i.test(hostOf(a.href) ?? "") || (/\/docs\/?$/i.test(new URL(a.href).pathname) && siteOf(hostOf(a.href)!) === siteOf(finalHost)));

    const [w3, app, docs] = await Promise.all([
      web3In(html, r.finalUrl),
      appA ? checkLink(appA.href, appA.text || "app") : Promise.resolve(undefined),
      docsA ? checkLink(docsA.href, docsA.text || "docs") : Promise.resolve(undefined),
    ]);
    // the "app" page: does it carry wallet code of its own?
    let appWeb3: string[] = [];
    if (app?.ok && app.finalUrl && hostOf(app.finalUrl) !== finalHost) {
      try {
        const ar = await safeFetch(app.finalUrl);
        appWeb3 = (await web3In(ar.text, ar.finalUrl)).libs;
      } catch {
        /* ignore */
      }
    }

    const builder = BUILDERS.map(([re, name]) => {
      const m = html.match(re);
      return m ? name.replace("$1", m[1] ?? "") : undefined;
    }).find(Boolean);

    const sym = token.symbol?.replace(/^\$/, "");
    return {
      url: r.finalUrl || normalized,
      ok: true,
      status: r.status,
      title: titleOf(html),
      description: meta(html, "description") ?? meta(html, "og:description"),
      mentionsContract: lower.includes(token.contract.toLowerCase()),
      mentionsToken: Boolean((sym && sym.length >= 2 && new RegExp(`\\$${escapeRe(sym)}\\b`, "i").test(text)) || (token.name && token.name.length >= 3 && text.toLowerCase().includes(token.name.toLowerCase()))),
      // a JS app shell is only a "template" if there's no real app code behind it
      templateHints: TEMPLATE_HINTS.filter(([re]) => re.test(html))
        .map(([, h]) => h)
        .filter((h) => h !== "empty single-page shell" || (!w3.libs.length && w3.bundleKb < 150)),
      builder: builder ? builder[0].toUpperCase() + builder.slice(1) : undefined,
      freeHost: FREE_HOSTS.test(finalHost) ? finalHost : undefined,
      canonicalElsewhere: canon,
      words: text ? text.split(" ").length : 0,
      scripts: w3.scripts,
      bundleKb: w3.bundleKb,
      web3: [...new Set([...w3.libs, ...appWeb3])],
      app: app ? { ...app, web3: appWeb3 } : undefined,
      docs,
      domainCreated: await created,
      archivedSince: await archived,
      auditLinks: links.filter((a) => AUDIT_HOSTS.test(a.href)).map((a) => a.href).slice(0, 3),
      githubLinks: [...new Set([...html.matchAll(/https?:\/\/github\.com\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?/gi)].map((m) => m[0].replace(/\.git$/, "")))].slice(0, 5),
    };
  } catch (e) {
    return { ...base, domainCreated: await created, archivedSince: await archived, error: errMsg(e) };
  }
}

const AUDIT_HOSTS = /certik|hacken|cyfrin|spearbit|code4rena|code-423n4|sherlock|zellic|trailofbits|openzeppelin\.com\/(security|audits)|consensys|pashov|halborn|quantstamp|peckshield|solidproof|cantina|blocksec|omniscia|veridise|chainsecurity|guardianaudits|audit.*\.pdf/i;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A t.me/<name> link: does that Telegram account/bot actually exist? */
export async function telegramExists(handle: string): Promise<{ exists: boolean; title?: string; isBot: boolean } | undefined> {
  try {
    const r = await safeFetch(`https://t.me/${encodeURIComponent(handle)}`, { maxBytes: 200_000 });
    const title = r.text.match(/<div class="tgme_page_title"[^>]*>\s*<span[^>]*>([^<]+)</i)?.[1]?.trim();
    const extra = r.text.match(/<div class="tgme_page_extra">([^<]+)</i)?.[1]?.trim() ?? "";
    return { exists: Boolean(title), title, isBot: /bot$/i.test(handle) || /bot/i.test(extra) };
  } catch {
    return undefined;
  }
}
