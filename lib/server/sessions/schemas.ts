import { z } from "zod";
import { CAPTION_MAX, COUNTDOWNS, FRAME_COLORS, LAYOUTS } from "@/lib/booth/options";
import { FILTER_IDS } from "@/lib/filters/matrix";

const frameColorIds = FRAME_COLORS.map((c) => c.id) as [
  (typeof FRAME_COLORS)[number]["id"],
  ...(typeof FRAME_COLORS)[number]["id"][],
];
const freeLayoutIds = LAYOUTS.map((l) => l.id) as [
  (typeof LAYOUTS)[number]["id"],
  ...(typeof LAYOUTS)[number]["id"][],
];

export const uuidSchema = z.uuid("Invalid UUID format.");

export const sessionBoothSchema = z.enum(["free", "premium", "together"]);
export const tierSchema = z.enum(["free", "premium"]);
export const modeSchema = z.enum(["single", "together"]);
export const filterIdSchema = z.enum(FILTER_IDS);
export const frameColorSchema = z.enum(frameColorIds);
export const freeLayoutSchema = z.enum(freeLayoutIds);
export const countdownSchema = z.union([
  z.literal(COUNTDOWNS[0]),
  z.literal(COUNTDOWNS[1]),
  z.literal(COUNTDOWNS[2]),
]);

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .max(254, "Email is too long.")
  .pipe(z.email("Please enter a valid email address."));

export const sessionSettingsSchema = z.object({
  // The frontend's kebab-case frame id ("retro-film"); a frame UUID is accepted too.
  frameId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/i, "Invalid frameId.")
    .optional(),
  frameColor: frameColorSchema.optional(),
  filter: filterIdSchema,
  filterIntensity: z.number().int().min(0).max(100),
  glow: z.number().int().min(0).max(100).optional(),
  layout: z.string().regex(/^\d+x\d+$/, "Invalid layout format."),
  caption: z.string().max(CAPTION_MAX, `Caption must be at most ${CAPTION_MAX} characters.`).optional(),
  countdown: countdownSchema,
  shutterSound: z.boolean().default(true),
});

export const createSessionSchema = z
  .object({
    booth: sessionBoothSchema,
    tier: tierSchema,
    mode: modeSchema,
    settings: sessionSettingsSchema,
    email: emailSchema,
    privacyConsent: z.literal(true, {
      error: "Privacy consent must be accepted.",
    }),
  })
  .superRefine((data, ctx) => {
    if (data.booth === "free" && data.tier !== "free") {
      ctx.addIssue({
        code: "custom",
        path: ["tier"],
        message: "Free booth requires free tier.",
      });
    }
    if (data.booth === "premium" && data.tier !== "premium") {
      ctx.addIssue({
        code: "custom",
        path: ["tier"],
        message: "Premium booth requires premium tier.",
      });
    }
    if (data.booth === "together" && data.mode !== "together") {
      ctx.addIssue({
        code: "custom",
        path: ["mode"],
        message: "Together booth requires together mode.",
      });
    }
    // Together can be Free or Premium (the booth's "NEXT: FREE OR PREMIUM" step).
    if (data.booth !== "together" && data.mode !== "single") {
      ctx.addIssue({
        code: "custom",
        path: ["mode"],
        message: "Solo booths require single mode.",
      });
    }
    if (data.tier === "free" && !freeLayoutIds.includes(data.settings.layout as (typeof freeLayoutIds)[number])) {
      ctx.addIssue({
        code: "custom",
        path: ["settings", "layout"],
        message: "Free sessions only support 1x4, 2x2, or 1x3 layouts.",
      });
    }
    if (data.tier === "premium" && !data.settings.frameId) {
      ctx.addIssue({
        code: "custom",
        path: ["settings", "frameId"],
        message: "Premium sessions require a published frameId.",
      });
    }
  });

export const patchSessionSchema = z
  .object({
    settings: sessionSettingsSchema.partial().optional(),
    email: emailSchema.optional(),
    retakePose: z.number().int().min(0).max(11).optional(),
  })
  .refine(
    (data) => data.settings !== undefined || data.email !== undefined || data.retakePose !== undefined,
    { message: "At least one updatable field (settings, email, or retakePose) must be provided." },
  );

export const FORBIDDEN_SESSION_PATCH_KEYS = new Set([
  "id",
  "tier",
  "mode",
  "booth",
  "status",
  "transactionId",
  "transaction_id",
  "amount",
  "paid",
  "privacyConsent",
  "privacyConsentAt",
  "privacy_consent_at",
  "sessionToken",
  "sessionTokenHash",
  "session_token_hash",
  "retakes",
]);
