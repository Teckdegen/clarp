import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { failedMessage, notifyOwner, tokenMessage } from "./notify";
import type { TokenReport } from "./types";

const report = {
  token: { name: "Evil <b>Coin</b> & co", symbol: "EVIL", chain: "base", address: "0x6a9b3f2c2b88b0417aedaa8c6a7f0363879ccccc" },
  scores: { total: 21, verdict: "LIKELY RUG" },
  findings: [{ severity: "red" }, { severity: "red" }, { severity: "yellow" }],
} as unknown as TokenReport;

describe("owner telegram ping", () => {
  const fetchMock = vi.fn(async () => new Response("{}"));
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("does nothing when the bot isn't configured", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    vi.stubEnv("TELEGRAM_USER_ID", "");
    await notifyOwner("hi");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends to the owner's chat with the bot token", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:abc");
    vi.stubEnv("TELEGRAM_USER_ID", "42");
    vi.stubEnv("SITE_URL", "https://example.com/");
    await notifyOwner(tokenMessage(report));
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bot123:abc/sendMessage");
    const body = JSON.parse(String(init.body));
    expect(body.chat_id).toBe("42");
    expect(body.parse_mode).toBe("HTML");
    expect(body.text).toContain("21/100");
    expect(body.text).toContain("2 red flags");
    expect(body.text).toContain("https://example.com/token/base/0x6a9b3f2c2b88b0417aedaa8c6a7f0363879ccccc");
  });

  it("escapes token names so they can't break the message", () => {
    const text = tokenMessage(report);
    expect(text).toContain("Evil &lt;b&gt;Coin&lt;/b&gt; &amp; co");
    expect(text).not.toContain("<b>Coin</b>");
  });

  it("never throws when Telegram is down", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:abc");
    vi.stubEnv("TELEGRAM_USER_ID", "42");
    fetchMock.mockRejectedValueOnce(new Error("network"));
    await expect(notifyOwner(failedMessage("token", "0x6a9b3f2c2b88b0417aedaa8c6a7f0363879ccccc"))).resolves.toBeUndefined();
  });
});
