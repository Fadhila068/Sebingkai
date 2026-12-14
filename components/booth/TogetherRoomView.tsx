"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Eyebrow, primaryButton, secondaryButton } from "@/components/ui/Button";
import { api, ApiClientError, type PublicRoomInfo } from "@/lib/api";
import { grabFrame, useCamera } from "@/lib/camera/useCamera";
import {
  isRealtimeConfigured,
  subscribeToTogetherRoom,
  type ParticipantRole,
  type RoomChannelHandle,
  type TogetherPresenceState,
} from "@/lib/realtime/together";
import { createTogetherPeer, type TogetherPeerHandle } from "@/lib/realtime/webrtc";

interface Props {
  role: ParticipantRole;
  name: string;
  room: PublicRoomInfo;
  token: string;
  sessionId?: string;
}

export function TogetherRoomView({ role, name, room, token, sessionId }: Props) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const camera = useCamera(localVideoRef);
  const [peers, setPeers] = useState<TogetherPresenceState[]>([]);
  const [ready, setReady] = useState(false);
  const [connState, setConnState] = useState<RTCPeerConnectionState>("new");
  const [countdown, setCountdown] = useState<number | null>(null);
  const [poseIndex, setPoseIndex] = useState(0);
  const [shots, setShots] = useState<(string | null)[]>([null, null, null, null]);
  const [wallConsent, setWallConsent] = useState(false);
  const [wallBusy, setWallBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const realtimeReady = isRealtimeConfigured();
  const displayedError = errorMsg ?? (!realtimeReady ? "Supabase Realtime is not configured yet." : null);

  const channelRef = useRef<RoomChannelHandle | null>(null);
  const peerRef = useRef<TogetherPeerHandle | null>(null);

  useEffect(() => {
    if (!realtimeReady) return;

    let cancelled = false;
    const handle = subscribeToTogetherRoom({
      code: room.code,
      role,
      name,
      onPresenceSync: (list) => {
        if (!cancelled) setPeers(list);
      },
      onBroadcast: async (msg) => {
        if (cancelled) return;
        if (msg.event === "signal" && msg.payload.to === role) {
          const pc = peerRef.current?.pc;
          if (!pc) return;
          if (msg.payload.description) {
            await pc.setRemoteDescription(msg.payload.description);
            if (msg.payload.description.type === "offer") {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await handle.send({
                event: "signal",
                payload: { to: msg.payload.from, from: role, description: answer },
              });
            }
          } else if (msg.payload.candidate) {
            await pc.addIceCandidate(msg.payload.candidate).catch(() => undefined);
          }
        } else if (msg.event === "countdown:start") {
          setPoseIndex(msg.payload.pose);
          setCountdown(room.settings.countdown);
        } else if (msg.event === "retake") {
          setShots((prev) => {
            const next = [...prev];
            next[msg.payload.pose] = null;
            return next;
          });
          setPoseIndex(msg.payload.pose);
        }
      },
    });
    channelRef.current = handle;

    return () => {
      cancelled = true;
      peerRef.current?.close();
      void handle.disconnect();
    };
  }, [realtimeReady, room.code, room.settings.countdown, role, name]);

  useEffect(() => {
    if (camera.status !== "ready" || !channelRef.current || peerRef.current) return;
    const stream = (localVideoRef.current?.srcObject as MediaStream | null) ?? null;

    createTogetherPeer({
      code: room.code,
      token,
      role,
      localStream: stream,
      channel: channelRef.current,
      onRemoteStream: (remoteStream) => {
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
      },
      onRemoteShot: (pose, dataUrl) => {
        setShots((prev) => {
          const next = [...prev];
          next[pose] = dataUrl;
          return next;
        });
      },
      onConnectionState: setConnState,
    })
      .then((p) => {
        peerRef.current = p;
      })
      .catch(() => {
        setErrorMsg("Unable to initialize WebRTC connection.");
      });
  }, [camera.status, room.code, token, role]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown > 0) {
      const t = window.setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => window.clearTimeout(t);
    }
    if (localVideoRef.current) {
      const canvas = grabFrame(localVideoRef.current);
      const url = canvas.toDataURL("image/jpeg", 0.9);
      setShots((prev) => {
        const next = [...prev];
        next[poseIndex] = url;
        return next;
      });
      peerRef.current?.sendShotOverDataChannel(poseIndex, url);
    }
    setCountdown(null);
  }, [countdown, poseIndex]);

  async function toggleReady() {
    const next = !ready;
    setReady(next);
    await channelRef.current?.trackPresence({ role, name, ready: next });
    await channelRef.current?.send({
      event: "ready",
      payload: { role, checks: { camera: camera.status === "ready", light: true, face: true } },
    });
  }

  async function startPose(pose: number) {
    if (role !== "host") return;
    setPoseIndex(pose);
    setCountdown(room.settings.countdown);
    await channelRef.current?.send({
      event: "countdown:start",
      payload: { pose, startAt: Date.now() },
    });
  }

  async function hostRetake(pose: number) {
    if (role !== "host" || !sessionId) return;
    setErrorMsg(null);
    try {
      await api.updateSession(sessionId, token, { retakePose: pose });
      setShots((prev) => {
        const next = [...prev];
        next[pose] = null;
        return next;
      });
      await channelRef.current?.send({ event: "retake", payload: { pose } });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Retake failed.");
    }
  }

  async function toggleWallConsent() {
    if (!sessionId || wallBusy) return;
    setWallBusy(true);
    setErrorMsg(null);
    try {
      const next = !wallConsent;
      const res = await api.updateWallConsent(sessionId, token, next);
      setWallConsent(role === "host" ? res.hostConsent : res.guestConsent);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not update consent.");
    } finally {
      setWallBusy(false);
    }
  }

  const bothReady = peers.filter((p) => p.ready).length >= 2;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Eyebrow>TOGETHER ROOM · {room.code}</Eyebrow>
          <h1 className="font-display text-[clamp(30px,4vw,48px)] leading-tight italic">
            Two Cities, One Strip.
          </h1>
          <p className="font-mono text-xs text-muted">
            ROLE: {role.toUpperCase()} · PARTICIPANTS: {Math.min(2, peers.length)} / 2 · WEBRTC:{" "}
            {connState.toUpperCase()}
          </p>
        </div>
        <Link href="/booth" className={`${secondaryButton} px-4 py-2 text-xs`}>
          LEAVE ROOM
        </Link>
      </header>

      {displayedError && (
        <p className="rounded-md border border-curtain-red bg-cream px-4 py-3 text-sm text-curtain-red">
          {displayedError}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-ink">
          <video ref={localVideoRef} autoPlay playsInline muted className="size-full scale-x-[-1] object-cover" />
          <span className="absolute top-3 left-3 rounded-full bg-ink/80 px-3 py-1 font-mono text-[10px] text-cream">
            YOU ({name})
          </span>
          {countdown !== null && (
            <span className="absolute inset-0 grid place-items-center font-display text-7xl text-cream italic">
              {countdown}
            </span>
          )}
        </div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-ink">
          <video ref={remoteVideoRef} autoPlay playsInline className="size-full scale-x-[-1] object-cover" />
          <span className="absolute top-3 left-3 rounded-full bg-ink/80 px-3 py-1 font-mono text-[10px] text-cream">
            PARTNER
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-md border-[1.5px] border-(--color-dashed) bg-cream p-4">
        <button type="button" onClick={toggleReady} className={`${secondaryButton} px-4 py-2.5 text-xs`}>
          {ready ? "READY ✓" : "MARK READY"}
        </button>
        {role === "host" && (
          <>
            <button
              type="button"
              disabled={!bothReady || countdown !== null}
              onClick={() => startPose(shots.findIndex((s) => !s) === -1 ? 0 : shots.findIndex((s) => !s))}
              className={`${primaryButton} px-5 py-2.5 text-xs disabled:opacity-45`}
            >
              START POSE {poseIndex + 1}
            </button>
            <button
              type="button"
              onClick={() => hostRetake(poseIndex)}
              className={`${secondaryButton} px-4 py-2.5 text-xs`}
            >
              RETAKE POSE {poseIndex + 1} (HOST ONLY)
            </button>
          </>
        )}
        {sessionId && (
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={wallConsent}
              disabled={wallBusy}
              onChange={toggleWallConsent}
              className="size-4 accent-curtain-red"
            />
            <span>Memory Wall consent</span>
          </label>
        )}
      </div>
    </div>
  );
}
