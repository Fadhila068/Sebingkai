"use client";

import { api } from "@/lib/api";
import type { ParticipantRole, RoomChannelHandle } from "./together";

export interface TogetherPeerHandle {
  pc: RTCPeerConnection;
  sendShotOverDataChannel: (pose: number, dataUrl: string) => void;
  close: () => void;
}

export async function createTogetherPeer(params: {
  code: string;
  token: string;
  role: ParticipantRole;
  localStream: MediaStream | null;
  channel: RoomChannelHandle;
  onRemoteStream: (stream: MediaStream) => void;
  onRemoteShot: (pose: number, dataUrl: string) => void;
  onConnectionState: (state: RTCPeerConnectionState) => void;
}): Promise<TogetherPeerHandle> {
  const { iceServers } = await api.getRoomTurn(params.code, params.token).catch(() => ({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  }));

  const pc = new RTCPeerConnection({ iceServers });
  const peerRole: ParticipantRole = params.role === "host" ? "guest" : "host";
  let shotChannel: RTCDataChannel | null = null;

  function wireDataChannel(dc: RTCDataChannel) {
    shotChannel = dc;
    dc.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as { pose?: number; dataUrl?: string };
        if (typeof msg.pose === "number" && typeof msg.dataUrl === "string") {
          params.onRemoteShot(msg.pose, msg.dataUrl);
        }
      } catch {
        // Ignore malformed data channel messages.
      }
    };
  }

  if (params.role === "host") {
    wireDataChannel(pc.createDataChannel("shots"));
  } else {
    pc.ondatachannel = (e) => wireDataChannel(e.channel);
  }

  if (params.localStream) {
    for (const track of params.localStream.getTracks()) {
      pc.addTrack(track, params.localStream);
    }
  }

  pc.ontrack = (event) => {
    const stream = event.streams[0];
    if (stream) params.onRemoteStream(stream);
  };

  pc.onicecandidate = (event) => {
    if (!event.candidate) return;
    void params.channel.send({
      event: "signal",
      payload: {
        to: peerRole,
        from: params.role,
        candidate: event.candidate.toJSON(),
      },
    });
  };

  pc.onconnectionstatechange = () => {
    params.onConnectionState(pc.connectionState);
  };

  if (params.role === "host") {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await params.channel.send({
      event: "signal",
      payload: {
        to: "guest",
        from: "host",
        description: offer,
      },
    });
  }

  return {
    pc,
    sendShotOverDataChannel: (pose, dataUrl) => {
      if (shotChannel && shotChannel.readyState === "open") {
        shotChannel.send(JSON.stringify({ pose, dataUrl }));
      }
    },
    close: () => {
      shotChannel?.close();
      pc.close();
    },
  };
}
