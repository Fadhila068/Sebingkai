"use client";

import { type RefObject, useEffect, useState } from "react";
import { facePlacement, type FacePlacement } from "./face";
import { detectFaces, loadFaceDetector } from "./faceDetector";

/** "loading" until the detector is up, "unavailable" if it never comes (the oval stays a guide). */
export type FaceCheck = FacePlacement | "loading" | "unavailable";

/** Checks ~3 times a second where the face sits against the oval. Never blocks the shoot. */
export function useFaceCheck(videoRef: RefObject<HTMLVideoElement | null>, active: boolean): FaceCheck {
  const [state, setState] = useState<FaceCheck>("loading");

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer = 0;
    let last = -1;
    void loadFaceDetector().then((detector) => {
      if (stopped) return;
      if (!detector) {
        setState("unavailable");
        return;
      }
      timer = window.setInterval(() => {
        const v = videoRef.current;
        if (!v || v.readyState < 2 || !v.videoWidth) return;
        // detectForVideo wants strictly increasing timestamps.
        const now = Math.max(performance.now(), last + 1);
        last = now;
        try {
          const faces = detectFaces(detector, v, now);
          setState(facePlacement(faces, { width: v.videoWidth, height: v.videoHeight }, { width: v.clientWidth, height: v.clientHeight }));
        } catch {
          setState("unavailable");
          window.clearInterval(timer);
        }
      }, 320);
    });
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [videoRef, active]);

  return active ? state : "loading";
}
