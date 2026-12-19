// A local index of who launched recent Clanker tokens: deployer address -> their tokens.
//
// Why: to answer "which other token creators did this funder pay?" for a funder of ANY size.
// We can't ask Clanker "tokens launched by any of these 10,000 addresses", but we can keep a list of
// recent launchers and intersect it with the funder's payments, which is instant.
//
// The index is crawled in the background from the public Clanker API (20 tokens per page), newest first,
// back INDEX_DAYS days (default 14), and refreshed with new launches every few minutes. It's a cache, not a
// database: it lives in .cache/clanker-index.json so restarts don't start over, and can be deleted any time.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchJson } from "../http";

const BASE = "https://www.clanker.world/api";
const FILE = path.join(process.cwd(), ".cache", "clanker-index.json");
const DAYS = Math.max(1, Math.min(90, Number(process.env.INDEX_DAYS) || 14));
const PAGE_GAP_MS = 650;
const REFRESH_MS = 5 * 60_000;
/** A sender that launched this many tokens in the window is an interface/bot (Bankr, launch UIs), not a person. */
const BOT_LAUNCHES = 25;

export interface IndexedToken {
  /** token contract */
  a: string;
  s: string;
  /** deployed at, epoch seconds */
  t: number;
  c: number;
  /** admin (creator) */
  ad?: string;
  /** tx sender */
  ms?: string;
}

interface IndexFile {
  version: 1;
  newestId: number;
  oldestAt: number;
  /** cursor to resume the backfill from */
  backCursor?: string;
  done: boolean;
  tokens: IndexedToken[];
}

interface ApiToken {
  id: number;
  contract_address: string;
  symbol: string;
  deployed_at: string;
  chain_id: number;
  admin?: string;
  msg_sender?: string;
}

let state: IndexFile | undefined;
let byLauncher = new Map<string, IndexedToken[]>();
let loading: Promise<void> | undefined;
let crawling = false;
let lastRefresh = 0;

function rebuild() {
  const m = new Map<string, IndexedToken[]>();
  const add = (k: string | undefined, tk: IndexedToken) => {
    if (!k) return;
    const l = m.get(k);
    if (l) {
      if (l[l.length - 1] !== tk) l.push(tk);
    } else m.set(k, [tk]);
  };
  for (const tk of state!.tokens) {
    add(tk.ad, tk);
    if (tk.ms !== tk.ad) add(tk.ms, tk);
  }
  for (const [k, l] of m) if (l.length >= BOT_LAUNCHES) m.delete(k);
  byLauncher = m;
}

async function load() {
  try {
    state = JSON.parse(await readFile(FILE, "utf8")) as IndexFile;
    if (state.version !== 1) throw new Error("old");
  } catch {
    state = { version: 1, newestId: 0, oldestAt: Math.floor(Date.now() / 1000), done: false, tokens: [] };
  }
  rebuild();
}

let saving: Promise<void> | undefined;
async function save() {
  await saving;
  saving = (async () => {
    await mkdir(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.tmp`;
    await writeFile(tmp, JSON.stringify(state));
    await rename(tmp, FILE);
  })().catch(() => undefined);
  await saving;
}

const slim = (t: ApiToken): IndexedToken => ({
  a: t.contract_address.toLowerCase(),
  s: t.symbol,
  t: Math.floor(Date.parse(t.deployed_at) / 1000),
  c: t.chain_id,
  ad: t.admin?.toLowerCase(),
  ms: t.msg_sender?.toLowerCase(),
});

async function page(cursor?: string) {
  return fetchJson<{ data: ApiToken[]; cursor?: string }>(`${BASE}/tokens?sort=desc&limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 0, timeoutMs: 20_000, retries: 2 });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** New launches since the last crawl (stops at the first token we already have). */
async function refreshNewest() {
  const s = state!;
  const fresh: IndexedToken[] = [];
  let cursor: string | undefined;
  let newestId = s.newestId;
  for (let i = 0; i < 200; i++) {
    const r = await page(cursor);
    let hit = false;
    for (const t of r.data) {
      if (t.id <= s.newestId) {
        hit = true;
        break;
      }
      newestId = Math.max(newestId, t.id);
      fresh.push(slim(t));
    }
    if (hit || !r.cursor || !r.data.length) break;
    if (!s.tokens.length && i === 0) {
      // first ever run: the backfill takes it from here
      s.backCursor = r.cursor;
      break;
    }
    cursor = r.cursor;
    await sleep(PAGE_GAP_MS);
  }
  if (fresh.length) {
    s.tokens = [...fresh, ...s.tokens];
    s.newestId = newestId;
    if (!s.oldestAt || s.tokens.length === fresh.length) s.oldestAt = fresh[fresh.length - 1].t;
    rebuild();
    await save();
  }
}

/** Walk back in time until the window is covered. Saves as it goes. */
async function backfill() {
  const s = state!;
  const stopAt = Math.floor(Date.now() / 1000) - DAYS * 86400;
  let n = 0;
  while (!s.done && s.backCursor) {
    const r = await page(s.backCursor);
    const known = new Set(s.tokens.slice(-60).map((t) => t.a));
    const add = r.data.filter((t) => !known.has(t.contract_address.toLowerCase())).map(slim);
    s.tokens.push(...add);
    if (add.length) s.oldestAt = Math.min(s.oldestAt, add[add.length - 1].t);
    s.backCursor = r.cursor;
    if (!r.cursor || !r.data.length || s.oldestAt <= stopAt) s.done = true;
    if (++n % 15 === 0 || s.done) {
      rebuild();
      await save();
    }
    await sleep(PAGE_GAP_MS);
  }
  // drop what fell out of the window
  const before = s.tokens.length;
  s.tokens = s.tokens.filter((t) => t.t >= stopAt - 86400);
  if (s.tokens.length !== before) {
    s.oldestAt = s.tokens[s.tokens.length - 1]?.t ?? s.oldestAt;
    rebuild();
    await save();
  }
}

/** Start (or nudge) the background crawl. Never throws, never blocks a scan. */
export function warmIndex() {
  loading ??= load();
  void loading.then(async () => {
    if (crawling || Date.now() - lastRefresh < REFRESH_MS) return;
    crawling = true;
    lastRefresh = Date.now();
    try {
      await refreshNewest();
      if (!state!.done) {
        if (!state!.backCursor && state!.tokens.length) {
          // resume a backfill that lost its cursor: start again from the newest page
          state!.backCursor = (await page()).cursor;
        }
        await backfill();
      }
    } catch {
      /* try again on the next scan */
    } finally {
      crawling = false;
    }
  });
}

export interface IndexStatus {
  tokens: number;
  launchers: number;
  /** ISO of the oldest launch covered */
  since?: string;
  days: number;
  complete: boolean;
  crawling: boolean;
}

export async function indexStatus(): Promise<IndexStatus> {
  loading ??= load();
  await loading;
  const s = state!;
  return {
    tokens: s.tokens.length,
    launchers: byLauncher.size,
    since: s.tokens.length ? new Date(s.oldestAt * 1000).toISOString() : undefined,
    days: DAYS,
    complete: s.done,
    crawling,
  };
}

/** Tokens launched by this address within the indexed window (bots/interfaces excluded). */
export async function launchesOf(address: string): Promise<IndexedToken[] | undefined> {
  loading ??= load();
  await loading;
  return byLauncher.get(address.toLowerCase());
}
