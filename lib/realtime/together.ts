"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

export type ParticipantRole = "host" | "guest";

export interface TogetherPresenceState {
  role: ParticipantRole;
  name: string;
  ready: boolean;
}

export type TogetherBroadcastEvent =
  | { event: "signal"; payload: { to: ParticipantRole; from: ParticipantRole; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } }
  | { event: "ready"; payload: { role: ParticipantRole; checks: { camera: boolean; light: boolean; face: boolean } } }
  | { event: "countdown:start"; payload: { pose: number; startAt: number } }
  | { event: "retake"; payload: { pose: number } }
  | { event: "shot"; payload: { pose: number } }
  | { event: "done"; payload: { sessionId: string } }
  | { event: "leave"; payload: { role: ParticipantRole } };

let browserClient: SupabaseClient | null = null;

export function isRealtimeConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
  );
}

export function getSupabaseBrowserClient(): SupabaseClient {
  if (browserClient) return browserClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error(
      "Supabase Realtime is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }
  browserClient = createClient(url, anonKey);
  return browserClient;
}

export interface RoomChannelHandle {
  channel: RealtimeChannel;
  send: (msg: TogetherBroadcastEvent) => Promise<void>;
  trackPresence: (state: TogetherPresenceState) => Promise<void>;
  disconnect: () => Promise<void>;
}

export function subscribeToTogetherRoom(params: {
  code: string;
  role: ParticipantRole;
  name: string;
  onPresenceSync: (peers: TogetherPresenceState[]) => void;
  onBroadcast: (msg: TogetherBroadcastEvent) => void;
}): RoomChannelHandle {
  const supabase = getSupabaseBrowserClient();
  const channel = supabase.channel(`room:${params.code}`, {
    config: {
      presence: { key: params.role },
      broadcast: { self: false },
    },
  });

  channel.on("presence", { event: "sync" }, () => {
    const raw = channel.presenceState<TogetherPresenceState>();
    const peers: TogetherPresenceState[] = [];
    for (const entries of Object.values(raw)) {
      for (const entry of entries) {
        peers.push({ role: entry.role, name: entry.name, ready: entry.ready });
      }
    }
    params.onPresenceSync(peers);
  });

  const events: TogetherBroadcastEvent["event"][] = [
    "signal",
    "ready",
    "countdown:start",
    "retake",
    "shot",
    "done",
    "leave",
  ];
  for (const eventName of events) {
    channel.on("broadcast", { event: eventName }, ({ payload }) => {
      params.onBroadcast({ event: eventName, payload } as TogetherBroadcastEvent);
    });
  }

  channel.subscribe(async (status) => {
    if (status === "SUBSCRIBED") {
      await channel.track({ role: params.role, name: params.name, ready: false });
    }
  });

  return {
    channel,
    send: async (msg) => {
      await channel.send({
        type: "broadcast",
        event: msg.event,
        payload: msg.payload,
      });
    },
    trackPresence: async (state) => {
      await channel.track(state);
    },
    disconnect: async () => {
      await channel.untrack();
      await supabase.removeChannel(channel);
    },
  };
}
