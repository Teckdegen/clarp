import { describe, expect, it } from "vitest";
import { shareUrl, telegramText, xText } from "./share";
import type { TokenReport } from "./types";

const long = "Split or airdrop dump: 0x836b…d13b sent tokens to 94 wallets that then sold $6.9K, and then a lot more happened after that too";
const r = {
  token: { name: "Celebration Hub", symbol: "CELEBRATE", chain: "base", address: "0x6a9b3f2c2b88b0417aedaa8c6a7f0363879ccccc" },
  scores: { total: 33, verdict: "SKETCHY" },
  findings: [
    { severity: "yellow", text: "Top 10 wallets hold 18% of supply" },
    { severity: "red", text: "Dev sent out 100% of the tokens it received" },
    { severity: "red", text: long },
    { severity: "red", text: long },
    { severity: "red", text: "fourth red" },
  ],
} as unknown as TokenReport;

const url = shareUrl(r, "https://example.com/");

describe("share text", () => {
  it("links to the token page on the current site", () => {
    expect(url).toBe("https://example.com/token/base/0x6a9b3f2c2b88b0417aedaa8c6a7f0363879ccccc");
  });

  it("telegram: score, top 3 red flags, link", () => {
    const t = telegramText(r, url);
    expect(t.split("\n")[0]).toBe("$CELEBRATE scored 33/100 on Clarp 🟠 sketchy");
    expect(t.match(/🚩/g)).toHaveLength(3);
    expect(t).not.toContain("Top 10 wallets");
    expect(t).not.toContain("fourth red");
    expect(t.trim().endsWith(url)).toBe(true);
  });

  it("x: always fits in 280 characters with the link counted as 23", () => {
    const t = xText(r, url);
    expect(t.length - url.length + 23).toBeLessThanOrEqual(280);
    expect(t).toContain("33/100");
    expect(t.trim().endsWith(url)).toBe(true);
  });

  it("falls back to warnings when there are no red flags", () => {
    const clean = { ...r, scores: { total: 82, verdict: "LOOKS LEGIT" }, findings: [{ severity: "yellow", text: "Thin dev record" }] } as unknown as TokenReport;
    const t = telegramText(clean, url);
    expect(t).toContain("🟢 looks legit");
    expect(t).toContain("⚠️ Thin dev record");
  });
});
