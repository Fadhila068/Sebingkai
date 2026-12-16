import { loadEnvConfig } from "@next/env";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { closeDb, getDb, type Database } from "./index";
import { upsertFrameBySlug } from "./repositories/frames";
import { buildInitialFramesSeed, type FrameAssetMap } from "./seed-frames";

function loadAssetMapFromEnvOrFile(): FrameAssetMap {
  const envJson = process.env.SEED_FRAME_ASSETS_JSON;
  if (envJson) {
    return JSON.parse(envJson) as FrameAssetMap;
  }

  const manifestPath = path.join(process.cwd(), "lib", "server", "db", "frame-assets.local.json");
  if (existsSync(manifestPath)) {
    return JSON.parse(readFileSync(manifestPath, "utf8")) as FrameAssetMap;
  }

  return {};
}

export async function runSeed(db: Database = getDb()) {
  const assets = loadAssetMapFromEnvOrFile();
  const publishWithoutAssets = process.env.SEED_PUBLISH_WITHOUT_ASSETS === "true";
  const rows = buildInitialFramesSeed({ assets, publishWithoutAssets });

  const results = [];
  for (const row of rows) {
    const saved = await upsertFrameBySlug(row, db);
    results.push(saved);
  }

  return results;
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  loadEnvConfig(process.cwd());
  runSeed()
    .then((frames) => {
      console.log(`Seeded ${frames.length} Figma initial frames:`);
      for (const frame of frames) {
        console.log(
          `- ${frame.slug} (published=${frame.published}, overlay=${frame.overlayPath ?? "PENDING"}, thumbnail=${frame.thumbnailPath ?? "PENDING"})`,
        );
      }
    })
    .catch((err) => {
      console.error("Failed to seed database:", err);
      process.exitCode = 1;
    })
    .finally(() => closeDb());
}
