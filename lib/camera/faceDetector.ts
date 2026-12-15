/**
 * MediaPipe Face Detector (owner decision 13 Dec 2026): runs on the device, nothing is
 * sent anywhere. The library, its WASM and the BlazeFace model load only when the Enter
 * page asks for them (after the camera is on), once per tab.
 */
import type { FaceDetector } from "@mediapipe/tasks-vision";
import type { FaceBox } from "./face";

/** Must match the exact version in package.json (the JS and the WASM come as a pair). */
const VERSION = "1.4.0";
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

let loading: Promise<FaceDetector | null> | null = null;

/** The shared detector, or null if it can't load (offline, blocked, old browser). */
export function loadFaceDetector(): Promise<FaceDetector | null> {
  loading ??= (async () => {
    try {
      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks(WASM_URL);
      const make = (delegate: "GPU" | "CPU") =>
        FaceDetector.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5,
        });
      // GPU is faster; some phones and headless browsers only manage CPU.
      return await make("GPU").catch(() => make("CPU"));
    } catch {
      loading = null; // let a later visit try again
      return null;
    }
  })();
  return loading;
}

/** Faces in the current video frame, in video pixels. */
export function detectFaces(detector: FaceDetector, video: HTMLVideoElement, now: number): FaceBox[] {
  const res = detector.detectForVideo(video, now);
  return res.detections.flatMap((d) => (d.boundingBox ? [{ x: d.boundingBox.originX, y: d.boundingBox.originY, width: d.boundingBox.width, height: d.boundingBox.height }] : []));
}
