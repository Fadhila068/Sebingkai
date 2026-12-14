import type { WallItem } from "@/lib/api/types";

/**
 * Memory Wall rotation (IMPLEMENTATION_PLAN.md K7, K14, K22).
 *
 * The wall has a fixed number of slots. The Homepage booth "prints" the next
 * queued strip, which replaces the strip that has been on the wall longest.
 * The replaced strip goes to the back of the queue, so the wall keeps rotating
 * even with only static samples.
 *
 * Every item reaching this module must already be approved by its owner and an
 * admin: `GET /wall` only returns approved strips, and samples are our own.
 */

export interface WallSlot {
  item: WallItem;
  /** When this item was placed on the wall (ms). Lower = older. */
  placedAt: number;
}

export interface WallState {
  slots: WallSlot[];
  queue: WallItem[];
}

/** Approved strips first (newest first, as the API returns them), samples fill the gap. */
export function composeWall(approved: WallItem[], samples: WallItem[], count: number): WallItem[] {
  return [...approved, ...samples].slice(0, count);
}

/** The first `slotCount` items go on the wall, the rest wait in the queue. */
export function initWall(items: WallItem[], slotCount: number): WallState {
  return {
    slots: items.slice(0, slotCount).map((item) => ({ item, placedAt: Date.parse(item.approvedAt) })),
    queue: items.slice(slotCount),
  };
}

export function oldestSlotIndex(slots: WallSlot[]): number {
  return slots.reduce((oldest, slot, i) => (slot.placedAt < slots[oldest].placedAt ? i : oldest), 0);
}

export interface WallStep {
  printed: WallItem;
  slotIndex: number;
  state: WallState;
}

export function advanceWall(state: WallState, now: number): WallStep | null {
  const [printed, ...rest] = state.queue;
  if (!printed || state.slots.length === 0) return null;

  const slotIndex = oldestSlotIndex(state.slots);
  const replaced = state.slots[slotIndex].item;
  const slots = state.slots.map((slot, i) => (i === slotIndex ? { item: printed, placedAt: now } : slot));

  return { printed, slotIndex, state: { slots, queue: [...rest, replaced] } };
}

/**
 * Brings approved strips from `GET /wall` into a running wall (phase 5): strips the
 * wall doesn't have yet go to the front of the queue, so the booth prints them next
 * (newest first). Real strips that are no longer approved (the owner turned the wall
 * off, or an admin removed them) leave the queue. Samples are untouched.
 */
export function mergeApproved(state: WallState, approved: WallItem[], isSample: (item: WallItem) => boolean): WallState {
  const ids = new Set(approved.map((a) => a.id));
  const known = new Set([...state.slots, ...state.queue.map((item) => ({ item }))].map((s) => s.item.id));
  const fresh = approved.filter((a) => !known.has(a.id));
  const queue = state.queue.filter((item) => isSample(item) || ids.has(item.id));
  return fresh.length === 0 && queue.length === state.queue.length ? state : { slots: state.slots, queue: [...fresh, ...queue] };
}
