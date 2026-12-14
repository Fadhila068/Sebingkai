"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { StripPreview } from "@/components/booth/StripPreview";
import { api, errorMessage } from "@/lib/api";
import type { AdminFrame, AdminFrameBody, Frame } from "@/lib/api/types";
import { detectSlots, guessLayout, type Slot, slugify } from "@/lib/admin/slots";
import { frameBySlug } from "@/lib/frames/catalog";
import { premiumDesign } from "@/lib/frames/design";
import { FRAME_CANVAS } from "@/lib/frames/schema";
import { Switch } from "@/components/booth/Controls";
import { useAdmin } from "./AdminShell";
import { SlotCanvas } from "./SlotCanvas";
import { btnPrimary, btnQuiet, btnSecondary, field, focusRing, input, label, panel } from "./ui";

const LAYOUTS = ["1x3", "1x4", "1x5", "1x6", "2x2", "2x3"];
const ART_SIZES = [
  [600, 1800],
  [1200, 3600],
] as const;
const CAPTION_FONT = "Fraunces Italic";

interface Draft {
  id: string;
  name: string;
  category: Frame["category"];
  tier: Frame["tier"];
  tag: "" | NonNullable<Frame["tag"]>;
  description: string;
  layout: string;
  slots: Slot[];
  captionOn: boolean;
  captionColor: string;
  captionY: number;
  published: boolean;
}

const fromFrame = (f: AdminFrame): Draft => ({
  id: f.id,
  name: f.name,
  category: f.category,
  tier: f.tier,
  tag: f.tag ?? "",
  description: f.description ?? "",
  layout: f.layout,
  slots: f.slots,
  captionOn: f.caption !== null,
  captionColor: f.caption?.color ?? "#2b211c",
  captionY: f.caption?.y ?? 1660,
  published: f.published,
});

const BLANK: Draft = {
  id: "",
  name: "",
  category: "seasonal",
  tier: "premium",
  tag: "new",
  description: "",
  layout: "1x4",
  slots: [],
  captionOn: true,
  captionColor: "#2b211c",
  captionY: 1660,
  published: false,
};

/** Premium frames sit in the Frame Collection; free ones next to the six colors in Customize Free (12 Dec 2026). */
const toBody = (d: Draft): AdminFrameBody => ({
  id: d.id,
  name: d.name.trim(),
  category: d.category,
  tag: d.tag || undefined,
  tier: d.tier,
  layout: d.layout,
  slots: d.slots,
  caption: d.captionOn ? { font: CAPTION_FONT, color: d.captionColor, y: d.captionY } : null,
  description: d.description.trim() || undefined,
  published: d.published,
});

/** Reads the art: checks its size, and finds the photo windows from its transparency. */
async function readArt(file: File): Promise<{ url: string; slots: Slot[] }> {
  if (file.type !== "image/png") throw new Error("Frame art must be a PNG (with transparent photo windows).");
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => {
    throw new Error("This PNG can't be read.");
  });
  const { naturalWidth: w, naturalHeight: h } = img;
  if (!ART_SIZES.some(([aw, ah]) => aw === w && ah === h)) {
    URL.revokeObjectURL(url);
    throw new Error(`The art is ${w}×${h} px. It must be 600×1800 (standard) or 1200×3600 (HD).`);
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
  return { url, slots: detectSlots(alpha, w, h, w / 150) };
}

/**
 * Add or edit a frame (PRD F21; derived screen approved 11 Dec 2026). Follows the
 * frame.json format of the Figma dev note: art + slots in the 600 × 1800 strip,
 * layout, caption, category, tag. Published frames appear in Customize Premium and
 * the Frame Library without a deploy.
 */
export function FrameEditor({
  frame,
  takenIds,
  onClose,
  onSaved,
}: {
  frame: AdminFrame | null;
  takenIds: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ids = useId();
  const { authError } = useAdmin();
  const editing = !!frame;
  const [d, setD] = useState<Draft>(() => (frame ? fromFrame(frame) : BLANK));
  const [idTouched, setIdTouched] = useState(editing);
  const [art, setArt] = useState<{ url: string; file?: File } | null>(frame?.thumbnailUrl ? { url: frame.thumbnailUrl } : null);
  const [detected, setDetected] = useState<Slot[] | null>(null);
  const [selected, setSelected] = useState(0);
  const [view, setView] = useState<"slots" | "preview">("slots");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const builtIn = !!frameBySlug(d.id);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
    };
  }, [onClose, busy]);

  useEffect(() => () => void (art?.file && URL.revokeObjectURL(art.url)), [art]);

  // What's wrong before saving, in the order the admin fills the form.
  const [cols, rows] = d.layout.split("x").map(Number);
  const problems = [
    !d.name.trim() && "Give the frame a name.",
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.id) && "The id must be kebab-case, like sakura-spring.",
    !editing && takenIds.includes(d.id) && `The id "${d.id}" is taken.`,
    d.slots.length === 0 && "Add at least one photo slot.",
    d.slots.length > 0 && cols * rows !== d.slots.length && `Layout ${d.layout} needs ${cols * rows} slots; there are ${d.slots.length}.`,
    d.published && !art && !builtIn && "Upload the frame art before publishing.",
  ].filter((p): p is string => !!p);

  async function pickArt(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const read = await readArt(file);
      setArt({ url: read.url, file });
      setDetected(read.slots);
      // A frame without slots yet takes the windows found in the art.
      if (d.slots.length === 0 && read.slots.length) setD((x) => ({ ...x, slots: read.slots, layout: guessLayout(read.slots) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "This PNG can't be used.");
    }
  }

  async function save() {
    if (problems.length) return;
    setBusy(true);
    setError(null);
    const body = toBody(d);
    try {
      if (editing) await api.adminUpdateFrame(d.id, body);
      else await api.adminCreateFrame(body);
      if (art?.file) await api.adminUploadOverlay(d.id, art.file);
      onSaved();
    } catch (e) {
      if (!authError(e)) setError(errorMessage(e));
      setBusy(false);
    }
  }

  const previewFrame: Frame = useMemo(() => ({ ...toBody(d), thumbnailUrl: art?.url ?? "" }), [d, art]);
  const design = useMemo(() => premiumDesign(previewFrame), [previewFrame]);
  const slot = d.slots[selected];

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-paper" role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`}>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-(--color-dashed) bg-cream px-4 py-3 md:px-8">
        <h2 id={`${ids}-title`} ref={titleRef} tabIndex={-1} className="font-display text-2xl outline-none">
          {editing ? (
            <>
              Edit <em className="text-curtain-red">{frame.name}</em>
            </>
          ) : (
            <>
              New <em className="text-curtain-red">frame</em>
            </>
          )}
        </h2>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={btnSecondary}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={busy || problems.length > 0} className={btnPrimary} aria-describedby={`${ids}-problems`}>
            {busy ? "Saving…" : editing ? "Save changes" : "Create frame"}
          </button>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1180px] gap-6 px-4 py-6 md:px-8 lg:grid-cols-[auto_minmax(0,1fr)]">
        {/* Stage: slots over the art, or the strip as the booth prints it. */}
        <div className="flex flex-col items-center gap-3 lg:sticky lg:top-24 lg:self-start">
          <div role="tablist" aria-label="Stage" className="flex gap-1 rounded-full bg-paper-deep p-1">
            {(["slots", "preview"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${focusRing} ${view === v ? "bg-ink text-cream" : ""}`}
              >
                {v === "slots" ? "Edit slots" : "Preview"}
              </button>
            ))}
          </div>
          {view === "slots" ? (
            <SlotCanvas
              art={art?.url ?? null}
              slots={d.slots}
              selected={selected}
              onSelect={setSelected}
              onChange={(slots) => set("slots", slots)}
              captionY={d.captionOn ? d.captionY : null}
              onCaptionY={(y) => set("captionY", y)}
            />
          ) : (
            <StripPreview design={design} caption="dua kota, satu frame" date="11 · 12 · 2026" filterCss="none" style={{ width: 240 }} />
          )}
          <p className="max-w-[240px] text-center font-mono text-[10px] leading-4 text-muted">
            {view === "slots" ? "DRAG A SLOT TO MOVE · CORNER TO RESIZE · ARROWS NUDGE" : "AS PRINTED, WITH STAND-IN PHOTOS"}
          </p>
        </div>

        <div className="flex flex-col gap-5">
          {error && (
            <p role="alert" className="rounded-md border-[1.5px] border-curtain-red bg-curtain-red/10 px-3 py-2 text-[13px] text-curtain-deep">
              {error}
            </p>
          )}

          <section className={`${panel} grid gap-4 p-5 sm:grid-cols-2`} aria-label="Details">
            <label className="flex flex-col gap-1.5 sm:col-span-2">
              <span className={label}>NAME</span>
              <input
                className={input}
                value={d.name}
                maxLength={40}
                onChange={(e) => setD((x) => ({ ...x, name: e.target.value, id: idTouched ? x.id : slugify(e.target.value) }))}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={label}>ID · USED IN LINKS</span>
              <input
                className={`${input} font-mono`}
                value={d.id}
                disabled={editing}
                onChange={(e) => {
                  setIdTouched(true);
                  set("id", slugify(e.target.value) || e.target.value.toLowerCase());
                }}
              />
            </label>
            <div className="flex flex-col gap-1.5">
              <span className={label}>BOOTH</span>
              <select aria-label="Booth" className={input} value={d.tier} onChange={(e) => set("tier", e.target.value as Draft["tier"])} disabled={builtIn}>
                <option value="premium">Premium · Rp15.000</option>
                <option value="free">Free · every booth</option>
              </select>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className={label}>CATEGORY</span>
              <select className={input} value={d.category} onChange={(e) => set("category", e.target.value as Draft["category"])}>
                <option value="classic">Classic</option>
                <option value="seasonal">Seasonal</option>
                <option value="celebration">Celebration</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={label}>TAG</span>
              <select className={input} value={d.tag} onChange={(e) => set("tag", e.target.value as Draft["tag"])}>
                <option value="">None (PRO)</option>
                <option value="new">NEW</option>
                <option value="best-seller">BEST SELLER</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 sm:col-span-2">
              <span className={label}>DESCRIPTION · FRAME LIBRARY</span>
              <textarea
                className={`${input} min-h-20 py-2`}
                value={d.description}
                maxLength={220}
                onChange={(e) => set("description", e.target.value)}
                placeholder="One or two sentences, like the Retro Film detail."
              />
            </label>
          </section>

          <section className={`${panel} flex flex-col gap-3 p-5`} aria-label="Frame art">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={label}>FRAME ART · PNG 600×1800 OR 1200×3600, TRANSPARENT WHERE THE PHOTOS GO</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} className={btnSecondary}>
                  {art ? "Replace art" : "Upload art"}
                </button>
                {detected && detected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setD((x) => ({ ...x, slots: detected, layout: guessLayout(detected) }))}
                    className={btnQuiet}
                  >
                    Use the {detected.length} windows found
                  </button>
                )}
              </div>
            </div>
            <input ref={fileRef} type="file" accept="image/png" className="sr-only" tabIndex={-1} onChange={(e) => pickArt(e.target.files?.[0])} />
            <p className="text-[13px] text-muted">
              {art?.file
                ? `New art: ${art.file.name}. ${detected?.length ? `${detected.length} photo windows found.` : "No transparent windows found: place the slots by hand."}`
                : art
                  ? "This frame has art."
                  : builtIn
                    ? "No art: the booth draws this launch frame by code until you upload one."
                    : "No art yet. You can save a draft without it."}
            </p>
          </section>

          <section className={`${panel} flex flex-col gap-3 p-5`} aria-label="Photo slots">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="flex flex-col gap-1.5">
                <span className={label}>LAYOUT · POSES = SLOTS</span>
                <select className={`${field} w-[140px]`} value={d.layout} onChange={(e) => set("layout", e.target.value)}>
                  {[...new Set([...LAYOUTS, d.layout])].map((l) => (
                    <option key={l} value={l}>
                      {l.replace("x", " × ")}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={d.slots.length >= 6}
                onClick={() => {
                  const last = d.slots.at(-1);
                  const y = last ? Math.min(last.y + last.h + 20, FRAME_CANVAS.height - 360) : 40;
                  set("slots", [...d.slots, { x: 40, y, w: 520, h: 340 }]);
                  setSelected(d.slots.length);
                }}
                className={btnSecondary}
              >
                + Add slot
              </button>
            </div>
            {d.slots.length > 0 && (
              <ol className="flex flex-col gap-1.5">
                {d.slots.map((s, i) => (
                  <li
                    key={i}
                    className={`flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5 ${i === selected ? "bg-paper-deep" : ""}`}
                    onFocusCapture={() => setSelected(i)}
                  >
                    <span className="w-14 font-mono text-[11px] font-bold">SLOT {i + 1}</span>
                    {(["x", "y", "w", "h"] as const).map((k) => (
                      <label key={k} className="flex items-center gap-1 font-mono text-[11px] text-muted">
                        {k.toUpperCase()}
                        <input
                          type="number"
                          className={`${field} min-h-8 w-[72px] px-2 font-mono text-xs`}
                          value={s[k]}
                          min={0}
                          onChange={(e) =>
                            set(
                              "slots",
                              d.slots.map((o, j) => (j === i ? { ...o, [k]: Math.max(0, Math.round(Number(e.target.value) || 0)) } : o)),
                            )
                          }
                        />
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        set("slots", d.slots.filter((_, j) => j !== i));
                        setSelected(0);
                      }}
                      className={`${btnQuiet} ml-auto text-curtain-red`}
                      aria-label={`Remove slot ${i + 1}`}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ol>
            )}
            {slot && (
              <p className="font-mono text-[10px] text-muted">
                SLOT {selected + 1} ENDS AT {slot.x + slot.w} × {slot.y + slot.h} OF {FRAME_CANVAS.width} × {FRAME_CANVAS.height}
              </p>
            )}
          </section>

          <section className={`${panel} flex flex-col gap-3 p-5`} aria-label="Caption">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p id={`${ids}-cap`} className="text-sm font-medium">
                  Caption and date
                </p>
                <p className="text-xs text-muted">Off if the art already has its own text there.</p>
              </div>
              <Switch checked={d.captionOn} onChange={(v) => set("captionOn", v)} aria-labelledby={`${ids}-cap`} />
            </div>
            {d.captionOn && (
              <div className="flex flex-wrap gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className={label}>COLOR</span>
                  <span className="flex items-center gap-2">
                    <input
                      type="color"
                      value={d.captionColor}
                      onChange={(e) => set("captionColor", e.target.value)}
                      className="size-10 cursor-pointer rounded-md border-[1.5px] border-line bg-cream p-1"
                    />
                    <span className="font-mono text-xs">{d.captionColor}</span>
                  </span>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className={label}>BASELINE Y</span>
                  <input
                    type="number"
                    className={`${field} w-[110px] font-mono`}
                    value={d.captionY}
                    min={10}
                    max={FRAME_CANVAS.height - 10}
                    onChange={(e) => set("captionY", Math.round(Number(e.target.value) || 0))}
                  />
                </label>
                <p className="self-end pb-2 text-xs text-muted">Font: {CAPTION_FONT}. The date prints 55 px below.</p>
              </div>
            )}
          </section>

          <section className={`${panel} flex items-center justify-between gap-3 p-5`} aria-label="Publishing">
            <div>
              <p id={`${ids}-pub`} className="text-sm font-medium">
                Published
              </p>
              <p className="text-xs text-muted">Published frames appear in Customize Premium and the Frame Library right away.</p>
            </div>
            <Switch checked={d.published} onChange={(v) => set("published", v)} aria-labelledby={`${ids}-pub`} />
          </section>

          <div id={`${ids}-problems`} aria-live="polite">
            {problems.length > 0 && (
              <ul className="flex flex-col gap-1 text-[13px] text-curtain-deep">
                {problems.map((p) => (
                  <li key={p}>• {p}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
