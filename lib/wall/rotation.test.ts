import { describe, expect, it } from "vitest";
import type { WallItem } from "@/lib/api/types";
import { advanceWall, composeWall, initWall, mergeApproved } from "./rotation";

const item = (id: string, approvedAt: string): WallItem => ({
  id,
  imageUrl: `/wall/${id}.svg`,
  caption: id,
  approvedAt,
});

const samples = Array.from({ length: 12 }, (_, i) =>
  item(`sample-${i + 1}`, `2026-11-${String(26 - i).padStart(2, "0")}T10:00:00Z`),
);

describe("composeWall", () => {
  it("uses only static samples when nothing is approved yet", () => {
    expect(composeWall([], samples, 4).map((i) => i.id)).toEqual([
      "sample-1",
      "sample-2",
      "sample-3",
      "sample-4",
    ]);
  });

  it("puts approved strips first and fills the rest with samples (K7)", () => {
    const approved = [item("real-1", "2026-11-30T09:00:00Z"), item("real-2", "2026-11-29T09:00:00Z")];
    expect(composeWall(approved, samples, 4).map((i) => i.id)).toEqual([
      "real-1",
      "real-2",
      "sample-1",
      "sample-2",
    ]);
  });

  it("drops samples entirely once there are enough approved strips", () => {
    const approved = Array.from({ length: 5 }, (_, i) => item(`real-${i}`, "2026-11-30T09:00:00Z"));
    expect(composeWall(approved, samples, 4).every((i) => i.id.startsWith("real-"))).toBe(true);
  });
});

describe("advanceWall", () => {
  it("prints the next queued strip into the slot of the oldest strip on the wall", () => {
    const state = initWall(samples.slice(0, 4), 3);
    // Slots hold sample-1..3; sample-3 is the oldest (approved 24 Nov).
    const step = advanceWall(state, Date.parse("2026-12-01T00:00:00Z"));

    expect(step).not.toBeNull();
    expect(step!.printed.id).toBe("sample-4");
    expect(step!.slotIndex).toBe(2);
    expect(step!.state.slots.map((s) => s.item.id)).toEqual(["sample-1", "sample-2", "sample-4"]);
  });

  it("sends the replaced strip to the back of the queue so the wall keeps rotating", () => {
    const state = initWall(samples.slice(0, 4), 3);
    const now = Date.parse("2026-12-01T00:00:00Z");
    const first = advanceWall(state, now)!;
    expect(first.state.queue.map((i) => i.id)).toEqual(["sample-3"]);

    // The strip just placed is now the newest, so the next print replaces sample-2.
    const second = advanceWall(first.state, now + 1)!;
    expect(second.printed.id).toBe("sample-3");
    expect(second.slotIndex).toBe(1);
  });

  it("returns null when there is nothing left to print", () => {
    expect(advanceWall(initWall(samples.slice(0, 3), 3), Date.now())).toBeNull();
  });
});

describe("mergeApproved", () => {
  const item = (id: string): WallItem => ({ id, imageUrl: `/${id}.png`, caption: id, approvedAt: "2026-12-10T00:00:00Z" });
  const isSample = (i: WallItem) => i.id.startsWith("sample");
  const state = initWall([item("sample-1"), item("sample-2"), item("sample-3")], 2);

  it("queues new approved strips first, newest first", () => {
    const next = mergeApproved(state, [item("wall_b"), item("wall_a")], isSample);
    expect(next.queue.map((i) => i.id)).toEqual(["wall_b", "wall_a", "sample-3"]);
    expect(next.slots).toBe(state.slots);
  });

  it("ignores strips already on the wall or queued, and returns the same state when nothing changes", () => {
    const once = mergeApproved(state, [item("wall_a")], isSample);
    expect(mergeApproved(once, [item("wall_a")], isSample)).toBe(once);
    expect(mergeApproved(state, [item("sample-1")], isSample)).toBe(state);
  });

  it("drops real strips that are no longer approved from the queue", () => {
    const once = mergeApproved(state, [item("wall_a"), item("wall_b")], isSample);
    expect(mergeApproved(once, [item("wall_b")], isSample).queue.map((i) => i.id)).toEqual(["wall_b", "sample-3"]);
  });
});
