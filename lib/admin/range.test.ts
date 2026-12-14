import { describe, expect, it } from "vitest";
import type { Transaction } from "@/lib/api/types";
import { exportName, presetRange, summarize } from "./range";

const today = new Date(2026, 11, 11, 15, 0);

describe("transaction ranges", () => {
  it("quick ranges on the local calendar", () => {
    expect(presetRange("today", today)).toEqual({ from: "2026-12-11", to: "2026-12-11" });
    expect(presetRange("7d", today)).toEqual({ from: "2026-12-05", to: "2026-12-11" });
    expect(presetRange("month", today)).toEqual({ from: "2026-12-01", to: "2026-12-11" });
    expect(presetRange("all", today)).toEqual({});
  });

  it("names the export after the range", () => {
    expect(exportName({ from: "2026-12-01", to: "2026-12-11" }, "csv")).toBe("photobooth-transactions-2026-12-01_2026-12-11.csv");
    expect(exportName({}, "xlsx")).toBe("photobooth-transactions-all.xlsx");
  });

  it("sums paid revenue and counts what needs a look", () => {
    const row = (status: Transaction["status"]): Transaction => ({
      orderId: status,
      sessionId: "s",
      amount: 15000,
      status,
      itemLabel: "x",
      email: "a@b.co",
      createdAt: "2026-12-01T00:00:00Z",
    });
    expect(summarize(["paid", "paid", "flagged", "expired", "failed", "pending"].map((s) => row(s as Transaction["status"])))).toEqual({
      paid: 2,
      revenue: 30000,
      flagged: 1,
      unpaid: 3,
    });
  });
});
