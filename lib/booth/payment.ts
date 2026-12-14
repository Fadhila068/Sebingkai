import { type Api, ApiError } from "@/lib/api";
import type { Order } from "@/lib/api/types";
import type { SessionLink } from "./link";

/**
 * Premium QRIS (API_CONTRACT.md §3). The frontend only asks for a QR and asks
 * whether it is paid; "paid" comes from the backend's validated webhook.
 * The current order survives closing the pop-up and a refresh (sessionStorage),
 * so reopening shows the same QR until it expires.
 */

export const POLL_ORDER_MS = 3000;
const KEY = "photobooth.order.v1";

export function savedOrder(sessionId: string): Order | null {
  try {
    const o = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Order | null;
    return o && o.sessionId === sessionId ? o : null;
  } catch {
    return null;
  }
}

export function saveOrder(order: Order) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(order));
  } catch {
    // ignore: worst case a new QR is made after a refresh
  }
}

export function clearOrder() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/** Seconds left before the QR expires (never negative). */
export const secondsLeft = (order: Pick<Order, "expiresAt">, now = Date.now()) =>
  Math.max(0, Math.floor((Date.parse(order.expiresAt) - now) / 1000));

/** 292 → "04:52" (the pop-up's EXPIRES timer). */
export const mmss = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

/** "Rp15.000" */
export const rupiah = (amount: number) => `Rp${amount.toLocaleString("id-ID")}`;

/**
 * The order the pop-up should show: the saved one if it can still be paid
 * (refreshed from the backend), otherwise a new QR. `fresh` forces a new QR
 * ("Get a new QR" after expired/failed).
 */
export async function currentOrder(api: Api, link: SessionLink, fresh = false): Promise<Order> {
  const saved = fresh ? null : savedOrder(link.id);
  if (saved) {
    try {
      const { order } = await api.getOrder(saved.orderId, link.token);
      if (order.status === "pending" || order.status === "paid") {
        saveOrder(order);
        return order;
      }
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      // Unknown order: make a new one below.
    }
  }
  const { order } = await api.createOrder(link.id, link.token);
  saveOrder(order);
  return order;
}

export async function refreshOrder(api: Api, link: SessionLink, order: Order): Promise<Order> {
  const { order: next } = await api.getOrder(order.orderId, link.token);
  saveOrder(next);
  return next;
}
