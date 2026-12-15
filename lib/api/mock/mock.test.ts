import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../api";
import type { AdminFrameBody, CreateSessionBody } from "../types";
import { createMockApi, EMAIL_DELAY_MS, PAY_AFTER_MS, ROOM_TTL_MS, SHARE_TTL_MS, WALL_APPROVE_MS, WALL_REJECT_MS } from ".";
import { MOCK_ADMIN } from "./admin";
import { frameBody } from "@/lib/admin/frames";
import { memoryBlobs } from "./blobs";
import type { Scenario } from "./scenario";

const body: CreateSessionBody = {
  booth: "free",
  tier: "free",
  mode: "single",
  settings: { frameColor: "curtain-red", filter: "warm", filterIntensity: 100, layout: "1x4", caption: "dua kota", countdown: 3, shutterSound: true },
  email: "nadia@example.com",
  privacyConsent: true,
};

function setup() {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  let time = Date.UTC(2026, 11, 2);
  let scenario: Scenario | null = null;
  const blobs = memoryBlobs();
  const make = () =>
    createMockApi({ storage, blobs, origin: "https://photobooth.test", latency: 0, now: () => time, scenario: () => scenario });
  return {
    api: make(),
    /** A second instance on the same storage = the page after a refresh. */
    reload: make,
    tick: (ms: number) => (time += ms),
    setScenario: (s: Scenario | null) => (scenario = s),
  };
}

const strip = new Blob([new Uint8Array(10)], { type: "image/png" });

async function uploadStrip(api: ReturnType<typeof createMockApi>, id: string, token: string) {
  const { uploadUrl, photoId } = await api.createUploadUrl(id, token, { kind: "strip_png", contentType: "image/png", size: strip.size });
  await api.uploadFile(uploadUrl, strip);
  await api.completeUpload(id, token, photoId);
}

const code = (p: Promise<unknown>) => p.then(() => null, (e: ApiError) => e.code);

describe("mock API · sessions", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));

  it("creates a draft session and returns a token", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    expect(session).toMatchObject({ status: "draft", booth: "free", tier: "free", email: "nadia@example.com" });
    expect(sessionToken).toMatch(/^tok_/);
  });

  it("validates email, consent and caption like the contract", async () => {
    expect(await code(t.api.createSession({ ...body, email: "nadia@" }))).toBe("VALIDATION_ERROR");
    expect(await code(t.api.createSession({ ...body, privacyConsent: false as true }))).toBe("VALIDATION_ERROR");
    expect(await code(t.api.createSession({ ...body, settings: { ...body.settings, caption: "x".repeat(31) } }))).toBe("VALIDATION_ERROR");
  });

  it("keeps the session across a refresh", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    const { session: again } = await t.reload().getSession(session.id, sessionToken);
    expect(again).toEqual(session);
  });

  it("rejects an unknown session or the wrong token", async () => {
    const { session } = await t.api.createSession(body);
    expect(await code(t.api.getSession("ses_nope", "tok"))).toBe("SESSION_NOT_FOUND");
    expect(await code(t.api.getSession(session.id, "tok_wrong"))).toBe("UNAUTHORIZED");
  });

  it("updates settings while draft, refuses once the strip is saved", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    const { session: updated } = await t.api.updateSession(session.id, sessionToken, {
      settings: { ...body.settings, layout: "2x2" },
      email: "dio@example.com",
    });
    expect(updated.settings.layout).toBe("2x2");
    expect(updated.email).toBe("dio@example.com");

    await uploadStrip(t.api, session.id, sessionToken);
    expect((await t.api.getSession(session.id, sessionToken)).session.status).toBe("completed");
    expect(await code(t.api.updateSession(session.id, sessionToken, { email: "x@example.com" }))).toBe("SESSION_NOT_DRAFT");
  });
});

describe("mock API · upload and email", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));

  it("refuses to email before a strip is saved", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    expect(await code(t.api.sendEmail(session.id, sessionToken))).toBe("NO_STRIP");
  });

  it("queues the email, then reports it sent", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    await uploadStrip(t.api, session.id, sessionToken);
    expect(await t.api.sendEmail(session.id, sessionToken)).toEqual({ status: "queued" });
    expect((await t.api.getEmailStatus(session.id, sessionToken)).status).toBe("queued");
    t.tick(EMAIL_DELAY_MS);
    const sent = await t.api.getEmailStatus(session.id, sessionToken);
    expect(sent.status).toBe("sent");
    expect(sent.sentAt).toBeTruthy();
  });

  it("email-fail: queued, then failed; a resend can succeed", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    await uploadStrip(t.api, session.id, sessionToken);
    t.setScenario("email-fail");
    await t.api.sendEmail(session.id, sessionToken);
    t.tick(EMAIL_DELAY_MS);
    expect((await t.api.getEmailStatus(session.id, sessionToken)).status).toBe("failed");

    t.setScenario(null);
    await t.api.sendEmail(session.id, sessionToken);
    t.tick(EMAIL_DELAY_MS);
    expect((await t.api.getEmailStatus(session.id, sessionToken)).status).toBe("sent");
  });

  it("upload-fail: the PUT fails", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    const { uploadUrl } = await t.api.createUploadUrl(session.id, sessionToken, { kind: "strip_png", contentType: "image/png", size: 10 });
    t.setScenario("upload-fail");
    expect(await code(t.api.uploadFile(uploadUrl, strip))).toBe("UPLOAD_FAILED");
  });
});

describe("mock API · scenarios", () => {
  it("rate-limit, expired and offline", async () => {
    const t = setup();
    const { session, sessionToken } = await t.api.createSession(body);
    t.setScenario("rate-limit");
    const err = await t.api.createSession(body).catch((e: ApiError) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(429);
    t.setScenario("expired");
    const gone = await t.api.getSession(session.id, sessionToken).catch((e: ApiError) => e);
    expect((gone as ApiError).sessionGone).toBe(true);
    t.setScenario("offline");
    expect(await code(t.api.getSession(session.id, sessionToken))).toBe("NETWORK_ERROR");
  });
});

describe("mock API · share and Memory Wall", () => {
  let t: ReturnType<typeof setup>;
  // These tests play the reviewer with ?mock=wall-auto; the admin panel tests do it by hand.
  beforeEach(() => {
    t = setup();
    t.setScenario("wall-auto");
  });

  async function saved() {
    const { session, sessionToken } = await t.api.createSession(body);
    await uploadStrip(t.api, session.id, sessionToken);
    return { id: session.id, token: sessionToken };
  }

  it("needs a saved strip, then gives one link per session", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    expect(await code(t.api.createShare(session.id, sessionToken))).toBe("NO_STRIP");
    await uploadStrip(t.api, session.id, sessionToken);
    const a = await t.api.createShare(session.id, sessionToken);
    expect(a).toMatchObject({ onWall: false, wallStatus: "off" });
    expect(a.url).toBe(`https://photobooth.test/s/${a.slug}`);
    expect((await t.reload().createShare(session.id, sessionToken)).slug).toBe(a.slug);
  });

  it("shows the shared strip publicly, with its caption, for 30 days", async () => {
    const { id, token } = await saved();
    const { slug } = await t.api.createShare(id, token);
    const { share } = await t.api.getShare(slug);
    expect(share).toMatchObject({ slug, caption: "dua kota" });
    expect(share.imageUrl).toMatch(/^blob:/);
    expect(await code(t.api.getShare("nope"))).toBe("SHARE_NOT_FOUND");
    t.tick(SHARE_TTL_MS + 1);
    expect(await code(t.api.getShare(slug))).toBe("SHARE_EXPIRED");
  });

  it("keeps the wall empty until the strip is approved, then lists it with its name", async () => {
    const { id, token } = await saved();
    await t.api.createShare(id, token);
    const on = await t.api.updateShare(id, token, { onWall: true, displayName: "  Raka  " });
    expect(on).toMatchObject({ onWall: true, wallStatus: "pending", displayName: "Raka" });
    expect((await t.api.getWall(12)).items).toEqual([]);
    t.tick(WALL_APPROVE_MS);
    expect((await t.api.getShareState(id, token)).wallStatus).toBe("approved");
    const { items } = await t.api.getWall(12);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ caption: "dua kota", handle: "Raka" });
  });

  it("turning it off takes the strip off the wall; a new name goes back to review", async () => {
    const { id, token } = await saved();
    await t.api.createShare(id, token);
    await t.api.updateShare(id, token, { onWall: true });
    t.tick(WALL_APPROVE_MS);
    expect((await t.api.updateShare(id, token, { onWall: false })).wallStatus).toBe("off");
    expect((await t.api.getWall(12)).items).toEqual([]);
    await t.api.updateShare(id, token, { onWall: true });
    t.tick(WALL_APPROVE_MS);
    expect((await t.api.updateShare(id, token, { onWall: true, displayName: "Ayu" })).wallStatus).toBe("pending");
  });

  it("a retake after approval sends the new strip back to review", async () => {
    const { id, token } = await saved();
    await t.api.createShare(id, token);
    await t.api.updateShare(id, token, { onWall: true });
    t.tick(WALL_APPROVE_MS);
    await uploadStrip(t.api, id, token);
    expect((await t.api.getShareState(id, token)).wallStatus).toBe("pending");
    t.tick(WALL_APPROVE_MS);
    expect((await t.api.getShareState(id, token)).wallStatus).toBe("approved");
  });

  it("validates the name and the session's token", async () => {
    const { id, token } = await saved();
    await t.api.createShare(id, token);
    expect(await code(t.api.updateShare(id, token, { onWall: true, displayName: "x".repeat(21) }))).toBe("VALIDATION_ERROR");
    expect(await code(t.api.updateShare(id, "tok_wrong", { onWall: true }))).toBe("UNAUTHORIZED");
  });

  it("without wall-auto a strip waits for an admin; wall-reject rejects it", async () => {
    const { id, token } = await saved();
    await t.api.createShare(id, token);
    t.setScenario(null);
    await t.api.updateShare(id, token, { onWall: true });
    t.tick(WALL_APPROVE_MS * 10);
    expect((await t.api.getShareState(id, token)).wallStatus).toBe("pending");
    t.setScenario("wall-reject");
    await t.api.updateShare(id, token, { onWall: false });
    await t.api.updateShare(id, token, { onWall: true });
    t.tick(WALL_REJECT_MS);
    expect((await t.api.getShareState(id, token)).wallStatus).toBe("rejected");
    expect((await t.api.getWall(12)).items).toEqual([]);
  });
});

describe("mock API · admin", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(async () => {
    t = setup();
    await t.api.adminLogin(MOCK_ADMIN.email, MOCK_ADMIN.password);
  });

  const art = new Blob([new Uint8Array(20)], { type: "image/png" });
  const newFrame: AdminFrameBody = {
    id: "sakura-spring",
    name: "Sakura Spring",
    category: "seasonal",
    tag: "new",
    tier: "premium",
    layout: "1x4",
    slots: [0, 1, 2, 3].map((i) => ({ x: 40, y: 40 + i * 380, w: 520, h: 350 })),
    caption: { font: "Fraunces Italic", color: "#b5372d", y: 1660 },
    published: false,
  };

  it("signs in with the demo account only, and guards every admin call", async () => {
    expect(await t.api.adminMe()).toEqual({ email: MOCK_ADMIN.email });
    await t.api.adminLogout();
    expect(await code(t.api.adminMe())).toBe("UNAUTHORIZED");
    expect(await code(t.api.adminListFrames())).toBe("UNAUTHORIZED");
    expect(await code(t.api.adminLogin(MOCK_ADMIN.email, "wrong"))).toBe("INVALID_LOGIN");
  });

  it("starts with the six launch frames, all published", async () => {
    const { frames } = await t.api.adminListFrames();
    expect(frames.map((f) => f.id)).toContain("retro-film");
    expect(frames).toHaveLength(6);
    expect(frames.every((f) => f.published && f.thumbnailUrl === "")).toBe(true);
  });

  it("a new frame stays hidden from the booth until published, then shows with its art", async () => {
    await t.api.adminCreateFrame(newFrame);
    expect((await t.api.getFrames({ tier: "premium" })).frames.map((f) => f.id)).not.toContain("sakura-spring");
    const { frame } = await t.api.adminUploadOverlay("sakura-spring", art);
    expect(frame.thumbnailUrl).toMatch(/^blob:/);
    await t.api.adminUpdateFrame("sakura-spring", { ...newFrame, published: true });
    const shown = (await t.api.getFrames({ tier: "premium" })).frames.find((f) => f.id === "sakura-spring");
    expect(shown).toMatchObject({ name: "Sakura Spring", thumbnailUrl: frame.thumbnailUrl });
  });

  it("validates frames like frame.json and keeps ids unique", async () => {
    expect(await code(t.api.adminCreateFrame({ ...newFrame, layout: "2x2", slots: newFrame.slots.slice(0, 3) }))).toBe("VALIDATION_ERROR");
    expect(await code(t.api.adminCreateFrame({ ...newFrame, slots: [{ x: 500, y: 0, w: 200, h: 100 }], layout: "1x1" }))).toBe("VALIDATION_ERROR");
    expect(await code(t.api.adminCreateFrame({ ...newFrame, id: "retro-film" }))).toBe("FRAME_EXISTS");
    expect(await code(t.api.adminUploadOverlay("retro-film", new Blob(["x"], { type: "image/jpeg" })))).toBe("VALIDATION_ERROR");
  });

  it("unpublishing or deleting a frame takes it out of the booth", async () => {
    const retro = (await t.api.adminListFrames()).frames.find((f) => f.id === "retro-film")!;
    await t.api.adminUpdateFrame("retro-film", { ...frameBody(retro), published: false });
    expect((await t.api.getFrames()).frames.map((f) => f.id)).not.toContain("retro-film");
    await t.api.adminDeleteFrame("prom-night");
    expect((await t.api.adminListFrames()).frames.map((f) => f.id)).not.toContain("prom-night");
  });

  it("moderates the wall: pending queue → approve shows it, take down hides it", async () => {
    const { session, sessionToken } = await t.api.createSession(body);
    await uploadStrip(t.api, session.id, sessionToken);
    await t.api.createShare(session.id, sessionToken);
    await t.api.updateShare(session.id, sessionToken, { onWall: true, displayName: "Raka" });
    const [item] = (await t.api.adminListWall("pending")).items;
    expect(item).toMatchObject({ status: "pending", displayName: "Raka", caption: "dua kota" });
    await t.api.adminSetWallStatus(item.id, "approved");
    expect((await t.api.getShareState(session.id, sessionToken)).wallStatus).toBe("approved");
    expect((await t.api.getWall(12)).items).toHaveLength(1);
    expect((await t.api.adminListWall("pending")).items).toEqual([]);
    await t.api.adminSetWallStatus(item.id, "rejected");
    expect((await t.api.getWall(12)).items).toEqual([]);
  });

  it("lists transactions by day, including orders made here, and exports CSV only", async () => {
    const all = (await t.api.adminListTransactions({})).transactions;
    expect(all.length).toBeGreaterThanOrEqual(36);
    expect(all.some((x) => x.status === "flagged")).toBe(true);
    const one = (await t.api.adminListTransactions({ from: "2026-11-20", to: "2026-11-25" })).transactions;
    expect(one.length).toBeGreaterThan(0);
    expect(one.length).toBeLessThan(all.length);
    const csv = await (await t.api.adminExportTransactions({}, "csv")).text();
    expect(csv.split("\n")[0]).toBe("order_id,session_id,created_at,paid_at,status,amount_idr,item,email");
    expect(await code(t.api.adminExportTransactions({}, "xlsx"))).toBe("EXPORT_UNAVAILABLE");
  });

  it("gives the full frame art only to a paid Premium session", async () => {
    await t.api.adminCreateFrame({ ...newFrame, published: true });
    await t.api.adminUploadOverlay("sakura-spring", art);
    const { session, sessionToken } = await t.api.createSession({
      ...body,
      booth: "premium",
      tier: "premium",
      settings: { ...body.settings, frameId: "sakura-spring" },
    });
    expect(await code(t.api.getFrameOverlay(session.id, sessionToken, "sakura-spring"))).toBe("PAYMENT_REQUIRED");
    const { order } = await t.api.createOrder(session.id, sessionToken);
    expect(order.itemLabel).toBe("Premium session · Sakura Spring");
    t.tick(PAY_AFTER_MS);
    await t.api.getOrder(order.orderId, sessionToken);
    expect((await t.api.getFrameOverlay(session.id, sessionToken, "sakura-spring")).overlayUrl).toMatch(/^blob:/);
  });
});

describe("mock API · Together rooms", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));
  const together = { ...body, booth: "together" as const, mode: "together" as const };

  it("a Together host opens one room; it is idempotent and carries the names", async () => {
    const { session, sessionToken } = await t.api.createSession(together);
    const a = await t.api.createRoom(session.id, sessionToken, { hostName: " Mira ", partnerName: "Dio", message: "ayo foto!" });
    expect(a.code).toMatch(/^[A-Z2-9]{4}$/);
    expect(a.joinUrl).toBe(`https://photobooth.test/t/${a.code}`);
    const b = await t.api.createRoom(session.id, sessionToken, { hostName: "Mira" });
    expect(b.code).toBe(a.code);
    const { room } = await t.api.getRoom(a.code.toLowerCase());
    expect(room).toMatchObject({ hostName: "Mira", status: "open", seatsLeft: 1, tier: "free" });
    expect(room.settings.caption).toBe("dua kota");
  });

  it("needs a Together session, a host name, and payment for Premium", async () => {
    const single = await t.api.createSession(body);
    expect(await code(t.api.createRoom(single.session.id, single.sessionToken, { hostName: "Mira" }))).toBe("NOT_TOGETHER");
    const { session, sessionToken } = await t.api.createSession(together);
    expect(await code(t.api.createRoom(session.id, sessionToken, { hostName: "  " }))).toBe("VALIDATION_ERROR");
    const premium = await t.api.createSession({ ...together, tier: "premium", settings: { ...body.settings, frameId: "retro-film" } });
    expect(await code(t.api.createRoom(premium.session.id, premium.sessionToken, { hostName: "Mira" }))).toBe("PAYMENT_REQUIRED");
  });

  it("one guest takes the seat; a second is refused; the room closes after 30 minutes", async () => {
    const { session, sessionToken } = await t.api.createSession(together);
    const { code: c } = await t.api.createRoom(session.id, sessionToken, { hostName: "Mira" });
    const joined = await t.api.joinRoom(c, "Dio");
    expect(joined.guestToken).toMatch(/^gst_/);
    expect(joined.room).toMatchObject({ guestName: "Dio", status: "full", seatsLeft: 0 });
    expect(await code(t.api.joinRoom(c, "Ayu"))).toBe("ROOM_FULL");
    expect(await code(t.api.getRoom("ZZZZ"))).toBe("ROOM_NOT_FOUND");
    const other = await t.api.createSession(together);
    const { code: c2 } = await t.api.createRoom(other.session.id, other.sessionToken, { hostName: "Ayu" });
    t.tick(ROOM_TTL_MS);
    expect((await t.api.getRoom(c2)).room.status).toBe("expired");
    expect(await code(t.api.joinRoom(c2, "Dio"))).toBe("ROOM_EXPIRED");
  });
});
