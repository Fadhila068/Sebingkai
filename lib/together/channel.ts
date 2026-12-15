import type { FilterId } from "@/lib/filters/matrix";
import type { Role } from "./link";

/**
 * The room's realtime line between host and guest (API_CONTRACT.md §6, K28).
 * Live: Supabase Realtime channel `room:{code}` (wired in phase 8 when the backend
 * provides the project). Mock: a BroadcastChannel, so two tabs of the same browser
 * play host and guest (owner decision, 12 Dec 2026).
 *
 * Messages are small JSON events; video goes over WebRTC (phase 7b), not here.
 */

/** What each side says about itself, every couple of seconds. */
export interface PeerState {
  role: Role;
  name: string;
  /** Where this person is in the flow. */
  stage: "lobby" | "enter" | "capture" | "keep";
  checks: { camera: boolean; light: boolean; face: boolean };
  timeZone: string;
  /** Random per page load: a new value means they reloaded, so the video line restarts. */
  instance: string;
}

export type RoomEvent =
  | { type: "hello"; from: Role; state: PeerState; sentAt: number }
  | { type: "ping"; from: Role; id: number; sentAt: number }
  /** `at` = the answering side's clock, for the shared countdown (T5). */
  | { type: "pong"; from: Role; id: number; sentAt: number; at: number }
  /** WebRTC offer/answer/ICE for the video line (§6). */
  | { type: "signal"; from: Role; to: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit | null }
  /** Host starts a pose: both flash at `at` (host clock). `take` counts retakes of that pose. */
  | { type: "countdown"; from: Role; pose: number; take: number; at: number; seconds: number }
  /** Host retakes a pose: both clear it (N6). */
  | { type: "retake"; from: Role; pose: number }
  /** Host: all poses are in, go to Keep. */
  | { type: "done"; from: Role }
  /** Memory Wall: each side's yes/no (N5). */
  | { type: "consent"; from: Role; onWall: boolean }
  /** Host's choices the guest follows: countdown and the strip's one look. */
  | { type: "settings"; from: Role; countdown: 3 | 5 | 10; shutterSound: boolean; filter: FilterId; filterIntensity: number; glow: number }
  /** Host pressed START TOGETHER. */
  | { type: "go"; from: Role; startAt: number }
  | { type: "leave"; from: Role };

export interface RoomChannel {
  send(event: RoomEvent): void;
  /** Every event from the other side. Returns an unsubscribe function. */
  listen(handler: (event: RoomEvent) => void): () => void;
  close(): void;
}

/** Mock line: every tab of this browser on the same room hears each other. */
export function broadcastChannel(code: string, role: Role): RoomChannel {
  const bc = new BroadcastChannel(`photobooth.room.${code}`);
  const handlers = new Set<(e: RoomEvent) => void>();
  bc.onmessage = (m: MessageEvent<RoomEvent>) => {
    // Our own echoes never arrive on BroadcastChannel, but a third tab of the same role might.
    if (m.data && m.data.from !== role) handlers.forEach((h) => h(m.data));
  };
  return {
    send: (e) => bc.postMessage(e),
    listen(h) {
      handlers.add(h);
      return () => handlers.delete(h);
    },
    close() {
      handlers.clear();
      bc.close();
    },
  };
}

/** The line for this room. Mock until the backend's Supabase project exists (phase 8). */
export function openRoomChannel(code: string, role: Role): RoomChannel {
  return broadcastChannel(code, role);
}
