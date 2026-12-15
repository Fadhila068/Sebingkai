import { beforeEach, describe, expect, it } from "vitest";
import { createMockApi } from "@/lib/api/mock";
import type { Scenario } from "@/lib/api/mock/scenario";
import { getLink, setLink } from "./link";
import { checkSession, saveFreeSession, saveLook, toSessionSettings } from "./remote";
import { DEFAULT_SETTINGS } from "./session";

const settings = { ...DEFAULT_SETTINGS, booth: "free" as const, email: " nadia@example.com ", caption: "dua kota" };

let scenario: Scenario | null;
let api: ReturnType<typeof createMockApi>;

beforeEach(() => {
  sessionStorage.clear();
  scenario = null;
  const store = new Map<string, string>();
  api = createMockApi({
    latency: 0,
    scenario: () => scenario,
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
  });
});

describe("toSessionSettings", () => {
  it("maps booth settings to the contract and drops an empty caption", () => {
    expect(toSessionSettings({ ...settings, caption: "  " })).toEqual({
      frameColor: "curtain-red",
      filter: "warm",
      filterIntensity: 100,
      layout: "1x4",
      caption: undefined,
      countdown: 3,
      shutterSound: true,
    });
  });
});

describe("saveFreeSession", () => {
  it("creates a session the first time and remembers it for this tab", async () => {
    const { link, created } = await saveFreeSession(api, settings);
    expect(created).toBe(true);
    expect(getLink()).toEqual(link);
    const { session } = await api.getSession(link.id, link.token);
    expect(session).toMatchObject({ booth: "free", email: "nadia@example.com", status: "draft" });
  });

  it("updates the same draft when coming back to Customize", async () => {
    const first = await saveFreeSession(api, settings);
    const again = await saveFreeSession(api, { ...settings, layout: "2x2" });
    expect(again).toEqual({ link: first.link, created: false });
    expect((await api.getSession(first.link.id, first.link.token)).session.settings.layout).toBe("2x2");
  });

  it("starts a new session when the saved one is gone or already developed", async () => {
    setLink({ id: "ses_old", token: "tok_old" });
    const fresh = await saveFreeSession(api, settings);
    expect(fresh.created).toBe(true);
    expect(fresh.link.id).not.toBe("ses_old");

    const { uploadUrl, photoId } = await api.createUploadUrl(fresh.link.id, fresh.link.token, { kind: "strip_png", contentType: "image/png", size: 1 });
    await api.uploadFile(uploadUrl, new Blob(["x"]));
    await api.completeUpload(fresh.link.id, fresh.link.token, photoId);
    const next = await saveFreeSession(api, settings);
    expect(next.created).toBe(true);
    expect(next.link.id).not.toBe(fresh.link.id);
  });

  it("passes other errors to the screen", async () => {
    scenario = "rate-limit";
    await expect(saveFreeSession(api, settings)).rejects.toMatchObject({ status: 429 });
    expect(getLink()).toBeNull();
  });
});

describe("saveLook", () => {
  it("saves the filter and Glow picked in Enter on this tab's session", async () => {
    const { link } = await saveFreeSession(api, settings);
    expect(await saveLook(api, { ...settings, filter: "bw", filterIntensity: 60, glow: 40 })).toBe(true);
    const { session } = await api.getSession(link.id, link.token);
    expect(session.settings).toMatchObject({ filter: "bw", filterIntensity: 60, glow: 40 });
    expect(session.email).toBe("nadia@example.com");
  });

  it("never blocks the shoot: no session or an error is just false", async () => {
    expect(await saveLook(api, settings)).toBe(false);
    await saveFreeSession(api, settings);
    scenario = "offline";
    expect(await saveLook(api, settings)).toBe(false);
  });
});

describe("checkSession", () => {
  it("missing without a link, ok with a live one, gone when expired", async () => {
    expect(await checkSession(api)).toBe("missing");
    await saveFreeSession(api, settings);
    expect(await checkSession(api)).toBe("ok");
    scenario = "offline";
    expect(await checkSession(api)).toBe("ok");
    scenario = "expired";
    expect(await checkSession(api)).toBe("gone");
  });
});
