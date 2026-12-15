import { describe, expect, it } from "vitest";
import { cityOf, localTime } from "./place";

describe("place", () => {
  it("names the city of a time zone", () => {
    expect(cityOf("Asia/Jakarta")).toBe("Jakarta");
    expect(cityOf("Asia/Makassar")).toBe("Makassar");
    expect(cityOf("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(cityOf("UTC")).toBe("UTC");
  });

  it("tells the local time there", () => {
    const at = new Date(Date.UTC(2026, 11, 12, 12, 4));
    expect(localTime("Asia/Jakarta", at)).toBe("19:04");
    expect(localTime("Asia/Makassar", at)).toBe("20:04");
  });
});
