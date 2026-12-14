"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import type { WallItem } from "@/lib/api/types";
import { composeWall } from "@/lib/wall/rotation";
import { fetchApproved, isSampleItem, SAMPLE_WALL, wallLabel } from "@/lib/wall/source";
import { WallLightbox } from "./WallLightbox";

/** How many approved strips the page asks for (`GET /wall?limit=`). */
export const COMMUNITY_LIMIT = 48;
const TILTS = [-2, 1.5, -1, 2.5, -2.5, 1, -1.5, 2];

/**
 * The whole wall as a masonry of polaroids: approved strips first (shown whole, at
 * their own shape), then our samples. Same tilt + hover lift as the Homepage wall;
 * a tap opens the strip up close.
 */
export function CommunityWall() {
  const [items, setItems] = useState<WallItem[]>(SAMPLE_WALL);
  const [open, setOpen] = useState<WallItem | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const reduce = useReducedMotion();

  useEffect(() => {
    let stopped = false;
    fetchApproved(COMMUNITY_LIMIT).then((approved) => {
      if (!stopped && approved.length) setItems(composeWall(approved, SAMPLE_WALL, COMMUNITY_LIMIT + SAMPLE_WALL.length));
    });
    return () => {
      stopped = true;
    };
  }, []);

  return (
    <>
      <ul aria-label="Strips shared by the community" className="columns-2 gap-4 sm:columns-3 md:gap-6 lg:columns-5">
        {items.map((item, i) => {
          const sample = isSampleItem(item);
          const label = wallLabel(item);
          return (
            <li key={item.id} className="mb-5 break-inside-avoid md:mb-7">
              <motion.button
                type="button"
                onClick={() => setOpen(item)}
                aria-label={`See the strip by ${label} up close`}
                className="group block w-full cursor-zoom-in bg-cream p-2 pb-1.5 shadow-[0_6px_14px_rgb(43_33_28/0.22)] transition-shadow duration-300 hover:shadow-[0_18px_32px_rgb(43_33_28/0.32)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink md:p-2.5"
                initial={reduce ? false : { opacity: 0, y: 16, rotate: TILTS[i % TILTS.length] }}
                whileInView={{ opacity: 1, y: 0, rotate: TILTS[i % TILTS.length] }}
                viewport={{ once: true, margin: "0px 0px -40px 0px" }}
                whileHover={reduce ? undefined : { rotate: 0, scale: 1.04, y: -6 }}
                transition={{ default: { type: "spring", stiffness: 320, damping: 24 }, opacity: { duration: 0.3 } }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- samples are local SVGs, strips are storage / blob URLs */}
                <img
                  src={item.imageUrl}
                  alt=""
                  loading="lazy"
                  className={`block w-full bg-paper-deep ${sample ? "aspect-[120/112] object-cover" : "h-auto"}`}
                />
                <span className="block truncate pt-1.5 text-center font-hand text-xl leading-tight font-bold text-ink md:text-[22px]">
                  {label}
                </span>
              </motion.button>
            </li>
          );
        })}
      </ul>
      <WallLightbox item={open} onClose={close} />
    </>
  );
}
