"use client";

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { type CameraErrorKind, classifyCameraError } from "./errors";

export type CameraStatus = "starting" | "ready" | "error";

export interface CameraState {
  status: CameraStatus;
  error: CameraErrorKind | null;
  /** e.g. "1080P" from the real track size. */
  resolution: string | null;
  retry: () => void;
}

/*
 * One camera stream shared by the booth pages. Moving Enter → Capture hands the same stream
 * over instead of asking the device twice (a second request while the first is still open
 * fails on some webcams). When no page uses it any more, it stops after a short grace period.
 */
const RELEASE_AFTER_MS = 1500;
let shared: { stream: MediaStream; users: number; timer?: number } | null = null;
let pending: Promise<MediaStream> | null = null;

async function acquire(): Promise<MediaStream> {
  if (shared?.stream.active) {
    window.clearTimeout(shared.timer);
    shared.users++;
    return shared.stream;
  }
  pending ??= navigator.mediaDevices
    .getUserMedia({ video: { facingMode: "user", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
    .finally(() => {
      pending = null;
    });
  const stream = await pending;
  if (shared?.stream === stream) shared.users++;
  else shared = { stream, users: 1 };
  return stream;
}

function release(stream: MediaStream) {
  if (shared?.stream !== stream) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  shared.users--;
  if (shared.users > 0) return;
  window.clearTimeout(shared.timer);
  shared.timer = window.setTimeout(() => {
    if (shared && shared.users <= 0) {
      shared.stream.getTracks().forEach((t) => t.stop());
      shared = null;
    }
  }, RELEASE_AFTER_MS);
}

/** The live camera stream, if a booth page has it open (Together sends it over WebRTC). */
export function cameraStream(): MediaStream | null {
  return shared?.stream.active ? shared.stream : null;
}

/**
 * Starts the front camera into `videoRef` while mounted and releases it on cleanup.
 * Next.js keeps hidden pages mounted (Activity) but runs effect cleanup when a page is hidden,
 * so the camera light goes off shortly after the person leaves the booth.
 */
export function useCamera(videoRef: RefObject<HTMLVideoElement | null>): CameraState {
  const [status, setStatus] = useState<CameraStatus>("starting");
  const [error, setError] = useState<CameraErrorKind | null>(null);
  const [resolution, setResolution] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let cancelled = false;
    const video = videoRef.current;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(window.isSecureContext ? "unsupported" : "insecure");
        setStatus("error");
        return;
      }
      setStatus("starting");
      setError(null);
      try {
        const stream = await acquire();
        if (cancelled) {
          release(stream);
          return;
        }
        streamRef.current = stream;
        if (video) {
          video.srcObject = stream;
          video.muted = true;
          video.playsInline = true;
          // Not awaited: play() can stay pending (hidden tab, iOS) although the stream is live.
          void video.play().catch(() => undefined);
        }
        const { width, height } = stream.getVideoTracks()[0]?.getSettings() ?? {};
        const lines = width && height ? Math.min(width, height) : height;
        setResolution(lines ? `${lines}P` : null);
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        setError(classifyCameraError(err));
        setStatus("error");
      }
    }

    start();
    return () => {
      cancelled = true;
      if (streamRef.current) release(streamRef.current);
      streamRef.current = null;
      if (video) video.srcObject = null;
    };
  }, [videoRef, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { status, error, resolution, retry };
}

/** Grab the current video frame, mirrored like the preview, at most `maxWidth` wide. */
export function grabFrame(video: HTMLVideoElement, maxWidth = 1280): HTMLCanvasElement {
  const scale = Math.min(1, maxWidth / (video.videoWidth || maxWidth));
  const w = Math.round((video.videoWidth || 1280) * scale);
  const h = Math.round((video.videoHeight || 720) * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, w, h);
  return canvas;
}
