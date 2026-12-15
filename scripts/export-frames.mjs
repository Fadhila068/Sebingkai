/**
 * Export frame overlays as PNG (+ frame.json) for the backend to upload to Supabase Storage.
 *
 *   node scripts/export-frames.mjs        → exports/frames/
 *
 * The frames are drawn with the same rules as lib/frames/design.ts and lib/compose/draw.ts
 * (colors from app/globals.css, slots from lib/api/mock/frames.ts and lib/compose/layout.ts).
 * Photo slots are transparent; caption and date are left out because each session fills them in.
 * Rendering runs in headless Microsoft Edge (canvas + Google Fonts), and the PNGs come back
 * through --dump-dom, so nothing is downloaded by hand.
 *
 * Keep the numbers below in step with those files if the design changes.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "exports", "frames");

const EDGE = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
].find(existsSync);
if (!EDGE) throw new Error("Microsoft Edge or Chrome not found");

// app/globals.css
const C = {
  paper: "#f4ebdd",
  cream: "#fff9ee",
  ink: "#2b211c",
  "curtain-red": "#b5372d",
  line: "#d7c8ae",
  "step-mustard": "#d9a441",
  "step-sage": "#8fa37e",
  "step-mauve": "#a9738f",
  "road-dash": "#e8c25a",
};

// lib/frames/design.ts MOTIF_PATHS
const MOTIF = {
  film: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  party: "M4 20l5-13 8 8zM14 4l1 2M19 9l2-1M17 4l-1 3M20 12l-3 1",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM15.5 13a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0z",
};

// lib/frames/catalog.ts (premium) + lib/api/mock/frames.ts (slots, caption)
const RETRO_SLOTS = [96, 456, 816, 1176].map((y) => ({ x: 48, y, w: 504, h: 336 }));
const PLAIN_SLOTS = [0, 1, 2, 3].map((i) => ({ x: 36, y: 36 + i * 382, w: 528, h: 360 }));
const PREMIUM = [
  { id: "retro-film", name: "Retro Film", category: "classic", tag: "best-seller", color: "ink", motif: "film", film: true },
  { id: "ketupat-lebaran", name: "Ketupat Lebaran", category: "seasonal", color: "step-sage", motif: "moon" },
  { id: "prom-night", name: "Prom Night", category: "celebration", tag: "new", color: "step-mauve", motif: "sparkle" },
  { id: "confetti-birthday", name: "Confetti Birthday", category: "celebration", color: "step-mustard", motif: "party" },
  { id: "love-letter", name: "Love Letter", category: "classic", color: "curtain-red", motif: "heart" },
  { id: "polaroid-classic", name: "Polaroid Classic", category: "classic", color: "cream", motif: "camera" },
];

// lib/booth/options.ts FRAME_COLORS
const FREE = [
  ["curtain-red", "Curtain Red", "curtain-red"],
  ["ink", "Ink", "ink"],
  ["cream", "Cream", "cream"],
  ["sage", "Sage", "step-sage"],
  ["mustard", "Mustard", "step-mustard"],
  ["mauve", "Mauve", "step-mauve"],
];

// lib/compose/layout.ts stripGeometry
function geometry(layout) {
  if (layout === "2x2") {
    const [width, height, pad, gap, footer] = [1200, 1800, 48, 24, 250];
    const w = (width - pad * 2 - gap) / 2;
    const h = (height - pad - footer - gap) / 2;
    const slots = [0, 1, 2, 3].map((i) => ({ x: pad + (i % 2) * (w + gap), y: pad + Math.floor(i / 2) * (h + gap), w, h }));
    return { width, height, slots };
  }
  const count = layout === "1x3" ? 3 : 4;
  const [width, height, pad, gap, footer] = [600, 1800, 36, 22, 220];
  const h = (height - pad - footer - gap * (count - 1)) / count;
  const slots = Array.from({ length: count }, (_, i) => ({ x: pad, y: pad + i * (h + gap), w: width - pad * 2, h }));
  return { width, height, slots };
}

/** A design in the shape the page script draws (base px, hex colors). */
function premiumDesign(f) {
  const slots = f.film ? RETRO_SLOTS : PLAIN_SLOTS;
  const lastSlot = Math.max(...slots.map((s) => s.y + s.h));
  const text = f.color === "cream" ? C.ink : f.film ? C.paper : C.cream;
  const d = { width: 600, height: 1800, slots, fill: C[f.color], edge: f.color === "cream" ? C.line : null };
  if (f.film) {
    const sp = { xs: [12, 570], w: 18, h: 24, r: 4.5, pitch: 52, from: slots[0].y, to: lastSlot };
    const ys = [];
    for (let y = sp.from + (sp.pitch - sp.h) / 2; y + sp.h <= sp.to; y += sp.pitch) ys.push(y);
    return {
      ...d,
      title: { text: `★  ${f.name.toUpperCase()}  ★`, y: 64, size: 30, color: C["road-dash"] },
      sprockets: { ...sp, ys, color: C.paper },
    };
  }
  return { ...d, motif: { path: MOTIF[f.motif], y: lastSlot + 70, size: 64, color: text } };
}

const jobs = [];
for (const f of PREMIUM) {
  const d = premiumDesign(f);
  const dir = `premium/${f.id}`;
  jobs.push({ file: `${dir}/overlay.png`, design: d, scale: 1 });
  jobs.push({ file: `${dir}/overlay@2x.png`, design: d, scale: 2 });
  jobs.push({ file: `${dir}/thumbnail.png`, design: d, scale: 0.5, paperSlots: true });
}
for (const [id, , color] of FREE)
  for (const layout of ["1x4", "1x3", "2x2"]) {
    const g = geometry(layout);
    const d = { ...g, fill: C[color], edge: color === "cream" ? C.line : null };
    jobs.push({ file: `free/${id}/${layout}/overlay.png`, design: d, scale: 1 });
    jobs.push({ file: `free/${id}/${layout}/thumbnail.png`, design: d, scale: 0.5, paperSlots: true });
  }

/** Runs in the browser: draws every job on a canvas and writes the data URLs into the DOM. */
async function draw(jobs, paper) {
  await document.fonts.load("bold 30px 'Space Mono'");
  const out = [];
  for (const job of jobs) {
    const d = job.design;
    const s = job.scale;
    const c = document.createElement("canvas");
    c.width = Math.round(d.width * s);
    c.height = Math.round(d.height * s);
    const ctx = c.getContext("2d");
    ctx.scale(s, s);
    ctx.fillStyle = d.fill;
    ctx.fillRect(0, 0, d.width, d.height);
    if (d.edge) {
      ctx.strokeStyle = d.edge;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, d.width - 4, d.height - 4);
    }
    for (const sl of d.slots) {
      if (job.paperSlots) {
        ctx.fillStyle = paper;
        ctx.fillRect(sl.x, sl.y, sl.w, sl.h);
      } else ctx.clearRect(sl.x, sl.y, sl.w, sl.h);
    }
    if (d.sprockets) {
      const sp = d.sprockets;
      ctx.fillStyle = sp.color;
      for (const y of sp.ys)
        for (const x of sp.xs) {
          ctx.beginPath();
          ctx.roundRect(x, y, sp.w, sp.h, sp.r);
          ctx.fill();
        }
    }
    if (d.title) {
      ctx.textAlign = "center";
      ctx.fillStyle = d.title.color;
      ctx.font = `bold ${d.title.size}px 'Space Mono', ui-monospace, monospace`;
      ctx.fillText(d.title.text, d.width / 2, d.title.y, d.width - 40);
    }
    if (d.motif) {
      const m = d.motif;
      ctx.save();
      ctx.translate(d.width / 2 - m.size / 2, m.y - m.size / 2);
      ctx.scale(m.size / 24, m.size / 24);
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke(new Path2D(m.path));
      ctx.restore();
    }
    out.push(c.toDataURL("image/png"));
  }
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = JSON.stringify(out);
  document.body.append(pre);
}

const html = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@700&display=block">
</head><body><script>
(${draw.toString()})(${JSON.stringify(jobs)}, ${JSON.stringify(C.paper)});
</script></body></html>`;

const tmp = join(tmpdir(), `export-frames-${process.pid}`);
mkdirSync(tmp, { recursive: true });
const page = join(tmp, "page.html");
writeFileSync(page, html);

const dom = execFileSync(
  EDGE,
  ["--headless=new", "--disable-gpu", `--user-data-dir=${join(tmp, "profile")}`, "--virtual-time-budget=20000", "--dump-dom", `file:///${page.replace(/\\/g, "/")}`],
  { maxBuffer: 512 * 1024 * 1024, encoding: "utf8" },
);
const match = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
if (!match) throw new Error("The browser did not finish drawing (no #out in the DOM)");
const urls = JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));

rmSync(OUT, { recursive: true, force: true });
jobs.forEach((job, i) => {
  const file = join(OUT, job.file);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(urls[i].split(",")[1], "base64"));
});

// frame.json per Premium frame (lib/frames/schema.ts, Figma dev note 27:1423).
for (const f of PREMIUM) {
  const frame = {
    id: f.id,
    name: f.name,
    category: f.category,
    ...(f.tag ? { tag: f.tag } : {}),
    tier: "premium",
    layout: "1x4",
    overlay: "overlay.png",
    slots: f.film ? RETRO_SLOTS : PLAIN_SLOTS,
    caption: f.film
      ? { font: "Fraunces Italic", color: "#f4ebdd", y: 1580 }
      : { font: "Fraunces Italic", color: f.color === "cream" ? "#2b211c" : "#fff9ee", y: 1705 },
    published: true,
  };
  writeFileSync(join(OUT, "premium", f.id, "frame.json"), JSON.stringify(frame, null, 2) + "\n");
}

rmSync(tmp, { recursive: true, force: true });
console.log(`${jobs.length} PNG + ${PREMIUM.length} frame.json → ${OUT}`);
