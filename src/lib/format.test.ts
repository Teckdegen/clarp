import { describe, expect, it } from "vitest";
import { usd } from "./format";

describe("usd", () => {
  it("compacts tiny prices", () => {
    expect(usd(0.00000401398)).toBe("$0.0₅401");
    expect(usd(0.0123)).toBe("$0.0123");
    expect(usd(4013.98)).toBe("$4.0K");
  });
});
