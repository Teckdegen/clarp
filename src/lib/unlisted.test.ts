import { describe, expect, it } from "vitest";
import { POST } from "../app/api/scan/token/route";
import { tokenPreview } from "./preview";
import { isUnlisted, UNLISTED_LINE } from "./unlisted";

const GAMP = "0x806414811e6d93DA3A0738088652FFeB14E4CCcc";

describe("tokens we don't scan", () => {
  it("matches the address in any case, and nothing else", () => {
    expect(isUnlisted(GAMP)).toBe(true);
    expect(isUnlisted("0x6a9b3f2c2b88b0417aedaa8c6a7f0363879ccccc")).toBe(false);
  });
  it("refuses the scan with the plain line, and shared links stay generic", async () => {
    const res = await POST(new Request("http://x/api/scan/token", { method: "POST", body: JSON.stringify({ address: GAMP }) }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: UNLISTED_LINE });
    expect(await tokenPreview(GAMP)).toBeUndefined();
  });
});
