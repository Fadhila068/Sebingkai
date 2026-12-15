"use client";

import { useEffect, useRef } from "react";

/**
 * The partner's camera over WebRTC. Mirrored like everyone's own preview (and like the
 * photos, which are taken mirrored), with the strip's look on top.
 */
export function RemoteVideo({ stream, filterCss = "none", className = "" }: { stream: MediaStream | null; filterCss?: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    if (stream) void v.play().catch(() => undefined);
  }, [stream]);
  return (
    <video
      ref={ref}
      muted
      playsInline
      autoPlay
      aria-hidden
      className={`absolute inset-0 size-full -scale-x-100 object-cover transition-opacity duration-500 ${stream ? "opacity-100" : "opacity-0"} ${className}`}
      style={{ filter: filterCss }}
    />
  );
}
