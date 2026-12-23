import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TokenInfo, TokenReport } from "../types";
import { OFFICIAL } from "../official";
import { fromTelegram, hasBot, webhookSecret } from "./api";
import { allow, handleUpdate, readMessage, track } from "./bot";
import { WELCOME, welcomeButtons } from "./welcome";
import { age, buttons, CAPTION_MAX, card, compact, visibleLength } from "./card";

const CA = "0x6a9b3f2c2b88b0417aedaa8c6a7f0363879ccccc";
const token = (over: Partial<TokenInfo> = {}): TokenInfo => ({
  chain: "base", address: CA, name: "Rattle", symbol: "RATTLE", isClanker: true, warnings: [], links: [],
  deployedAt: "2026-12-23T10:00:00Z", market: { marketCap: 7300, liquidityUsd: 5000, volume24h: 2400 }, ...over,
});
const report = (findings: string[]) =>
  ({
    holders: { holders: [], holderCount: 13, top10ExInfra: 26, devPercent: 1.4, linkedPercent: 5.9, transfersRead: 90, fresh: { count: 2, sampled: 12, percent: 4 } },
    dev: { soldPercent: 0 }, launches: { total: 3, rugged: 1, dead: 1 }, traders: { insiderProfit: 1800 },
    coverage: { checked: 9, total: 10 }, scores: { total: 45, verdict: "SKETCHY" },
    findings: findings.map((text) => ({ severity: "red", area: "dev", text })),
  }) as unknown as TokenReport;

describe("what the bot answers to", () => {
  it("answers a pasted CA or link anywhere", () => {
    expect(readMessage(`look at ${CA} guys`, false)).toMatchObject({ kind: "token", address: CA, loud: false });
    expect(readMessage(`https://www.clanker.world/clanker/${CA}`, false)).toMatchObject({ kind: "token", address: CA });
  });
  it("stays quiet on normal group chat, prices and other bots' commands", () => {
    for (const t of ["gm everyone", "clarp", "$100", "$5k", "i bought $RATTLE today", "/price rattle"]) expect(readMessage(t, false)).toBeUndefined();
  });
  it("answers a lone cashtag in a group and any ticker in private", () => {
    expect(readMessage("$RATTLE", false)).toMatchObject({ kind: "ticker", text: "RATTLE", loud: false });
    expect(readMessage("rattle", true)).toMatchObject({ kind: "ticker", text: "rattle", loud: true });
  });
  it("reads commands, with or without the bot's name", () => {
    expect(readMessage(`/scan@clarpbot ${CA}`, false)).toMatchObject({ kind: "token", address: CA, loud: true });
    expect(readMessage("/start", true)).toEqual({ kind: "help" });
    expect(readMessage("/scan", false)).toEqual({ kind: "help" });
  });
});

describe("the card", () => {
  it("shows the numbers and the scan", () => {
    const c = card({ token: token(), report: report(["Dev rugged before"]), state: "done", now: Date.parse("2026-12-23T10:01:00Z") });
    for (const s of ["$RATTLE", "7.3K", "2.4K", ">1m<", ">13<", "5.9%", "launches <code>3</code>", "dead or rugged <code>2</code>", "45/100", "9/10 checks", "Dev rugged before", CA]) expect(c).toContain(s);
  });
  it("escapes what launchers write", () => {
    const c = card({ token: token({ name: '<a href="https://evil.xyz">x</a>', symbol: "A&B<b>", links: [{ type: "website", url: "javascript:alert(1)" }] }), report: report(["<i>hi"]), state: "done" });
    expect(c).not.toContain('<a href="https://evil');
    expect(c).not.toContain("javascript:");
    expect(c).toContain("A&amp;B&lt;b&gt;");
    expect(c).toContain("&lt;i&gt;hi");
  });
  it("always fits under a photo", () => {
    const c = card({ token: token({ name: "W".repeat(300), symbol: "Z".repeat(100) }), report: report(Array(9).fill("long finding ".repeat(30))), state: "done" });
    expect(visibleLength(c)).toBeLessThanOrEqual(CAPTION_MAX);
  });
  it("marks the official token without a score, and warns on copies", () => {
    const own = card({ token: token({ address: OFFICIAL.address.toLowerCase(), symbol: "CLARP", name: "Clarp" }), state: "own" });
    expect(own).toContain("Clarp official token");
    expect(own).not.toContain("/100");
    expect(card({ token: token({ symbol: "CLARP", name: "Clarp" }), state: "scanning" })).toContain("Not the official $CLARP");
  });
  it("keeps button data under Telegram's 64 bytes", () => {
    for (const b of buttons(token(), 9_999_999_999).inline_keyboard[0]) if ("callback_data" in b) expect(Buffer.byteLength(b.callback_data!)).toBeLessThanOrEqual(64);
  });
  it("formats numbers and ages", () => {
    expect([compact(7300), compact(1_250_000), compact(undefined)]).toEqual(["7.3K", "1.3M", "—"]);
    expect(age("2026-12-20T00:00:00Z", Date.parse("2026-12-23T00:00:00Z"))).toBe("3d");
    expect(age(undefined)).toBe("—");
  });
});

describe("safety", () => {
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  beforeEach(() => {
    calls.length = 0;
    vi.stubEnv("TELEGRAM_SCAN_BOT_TOKEN", "123:abc");
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ method: String(url).split("/").pop()!, body: JSON.parse(String(init.body)) });
      return new Response('{"ok":true,"result":{"message_id":2}}');
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("only accepts updates that carry the secret", () => {
    expect(fromTelegram(webhookSecret())).toBe(true);
    expect(fromTelegram("nope")).toBe(false);
    expect(fromTelegram(null)).toBe(false);
    const secret = webhookSecret();
    vi.stubEnv("TELEGRAM_SCAN_BOT_TOKEN", "");
    expect(fromTelegram(secret)).toBe(false);
  });
  it("never falls back to the notification bot", () => {
    vi.stubEnv("TELEGRAM_SCAN_BOT_TOKEN", "");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "9:owner");
    expect(hasBot()).toBe(false);
  });
  it("limits how often one chat can ask", () => {
    expect([1, 2, 3].map(() => allow("t", 2, 1000, 5))).toEqual([true, true, false]);
    expect(allow("t", 2, 1000, 2000)).toBe(true);
  });
  it("only lets the person who asked delete a card", async () => {
    const press = (id: number) => handleUpdate({ update_id: 1, callback_query: { id: "q", from: { id }, data: "x:7", message: { message_id: 5, chat: { id: 1, type: "group" } } } });
    await press(8);
    expect(calls.map((c) => c.method)).toEqual(["answerCallbackQuery"]);
    await press(7);
    expect(calls.map((c) => c.method)).toContain("deleteMessage");
  });
  it("ignores other bots", async () => {
    await handleUpdate({ update_id: 1, message: { message_id: 1, chat: { id: 1, type: "group" }, from: { id: 1, is_bot: true }, text: CA } });
    expect(calls).toEqual([]);
  });
});

describe("scanning progress", () => {
  it("says it's scanning and where it is, until the result is in", () => {
    const c = card({ token: token(), state: "scanning", progress: { done: 4, total: 15, doing: "who funded the dev" } });
    expect(c).toContain("Scanning…</b> 4 of 15 · who funded the dev");
    expect(card({ token: token(), report: report([]), state: "done" })).not.toContain("Scanning");
  });
  it("tracks the steps still running", () => {
    const p = { done: new Set<string>(), open: [] as string[] };
    const ev = (id: string, status: "run" | "ok" | "fail") => track(p, { t: "step", id, label: id, status });
    ev("tech", "run"); ev("holders", "run"); ev("holders", "run"); ev("tech", "ok"); ev("holders", "fail"); ev("trace", "run");
    expect([...p.done]).toEqual(["tech", "holders"]);
    expect(p.open).toEqual(["trace"]);
  });
});

describe("the welcome", () => {
  it("fits under the picture and links to us", () => {
    expect(visibleLength(WELCOME)).toBeLessThanOrEqual(CAPTION_MAX);
    const urls = welcomeButtons("clarpscanbot").inline_keyboard.flat().map((b) => b.url);
    for (const u of ["https://t.me/clarpscanbot?startgroup=true", "https://x.com/clarpdotfun", "https://clarp.fun"]) expect(urls).toContain(u);
  });
});
