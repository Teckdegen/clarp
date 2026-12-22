import { describe, expect, it } from "vitest";
import { imageType, logoData } from "./preview";

describe("token link preview", () => {
  it("only accepts real image bytes, not SVG or HTML", () => {
    expect(imageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
    expect(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(imageType(new TextEncoder().encode("<svg xmlns"))).toBeUndefined();
  });
  it("never fetches a logo from a private or local address", async () => {
    for (const u of ["http://127.0.0.1:3000/icon.svg", "http://192.168.1.1/a.png", "http://169.254.169.254/latest", "file:///etc/passwd"]) expect(await logoData(u)).toBeUndefined();
  });
});
