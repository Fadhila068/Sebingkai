"use client";

import { animate, useReducedMotion } from "motion/react";
import { DesignScale } from "@/components/motion/DesignScale";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { WallItem } from "@/lib/api/types";
import { advanceWall, initWall, mergeApproved, oldestSlotIndex, type WallState } from "@/lib/wall/rotation";
import { fetchApproved, isSampleItem, WALL_SLOTS } from "@/lib/wall/source";
import { BoothIllustration } from "./BoothIllustration";
import { MemoryWall, type MemoryWallHandle } from "./MemoryWall";
import { Polaroid } from "./Polaroid";
import { WALL_SLOT_LAYOUT } from "./wallLayout";

const WALL_POLL_MS = 30_000;

interface Flight {
  item: WallItem;
  slot: number;
  from: DOMRect;
  to: DOMRect;
}

/**
 * Homepage hero row: intro, booth, Memory Wall (Figma 3:3). Owns the wall state so a
 * strip printed by the booth can fly (FLIP) into the slot of the oldest strip.
 */
export function HomeStage({ items, intro, annotation }: { items: WallItem[]; intro: ReactNode; annotation: ReactNode }) {
  const [wall, setWall] = useState<WallState>(() => initWall(items, WALL_SLOTS));
  const [flight, setFlight] = useState<Flight | null>(null);
  const wallRef = useRef<MemoryWallHandle>(null);
  const flightRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;

  // Approved strips (GET /wall) join the queue, so the booth prints them onto the
  // wall next (K22). Checked again every 30 s while the page is open.
  useEffect(() => {
    let stopped = false;
    const pull = () =>
      fetchApproved().then((approved) => {
        if (!stopped) setWall((state) => mergeApproved(state, approved, isSampleItem));
      });
    pull();
    const t = window.setInterval(pull, WALL_POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(t);
    };
  }, []);

  const commit = useCallback(() => {
    setWall((state) => advanceWall(state, Date.now())?.state ?? state);
  }, []);

  const onPrinted = useCallback(
    async (item: WallItem, strip: HTMLElement) => {
      const slot = oldestSlotIndex(wall.slots);
      const to = wallRef.current?.slotRect(slot);
      const from = strip.getBoundingClientRect();
      if (reduce || !to || from.width === 0) {
        commit();
        return;
      }

      setFlight({ item, slot, from, to });
      // Wait one frame for the overlay to mount, then fly from the strip to the slot.
      await new Promise(requestAnimationFrame);
      const el = flightRef.current;
      if (el) {
        const box = { x: from.left - to.left, y: from.top - to.top, sx: from.width / to.width, sy: from.height / to.height };
        await Promise.all([
          animate(
            el,
            { x: [box.x, 0], y: [box.y, 0], scaleX: [box.sx, 1], scaleY: [box.sy, 1], rotate: [0, WALL_SLOT_LAYOUT[slot].rotate] },
            { duration: 0.9, ease: [0.22, 1, 0.36, 1] },
          ),
          animate(el.querySelector("[data-flight-strip]")!, { opacity: [1, 0] }, { duration: 0.35, delay: 0.15 }),
        ]);
      }
      commit();
      setFlight(null);
    },
    [wall.slots, reduce, commit],
  );

  const screenItem = wall.queue[0] ?? null;

  return (
    <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-6 pt-10 pb-16 lg:pb-3 md:grid-cols-[minmax(0,380fr)_minmax(0,412fr)] md:gap-x-10 md:px-10 lg:grid-cols-[minmax(0,440fr)_minmax(0,380fr)_minmax(0,412fr)] lg:gap-x-2 lg:px-[72px] lg:pt-1">
      <div className="flex flex-col justify-center md:col-span-2 lg:col-span-1 lg:pr-4">
        {intro}
        <div className="hidden lg:block">{annotation}</div>
      </div>

      <div className="mx-auto w-full max-w-[300px] md:max-w-[380px] lg:mt-0">
        <BoothIllustration screenItem={screenItem} onPrinted={onPrinted} />
        <div className="lg:hidden">{annotation}</div>
      </div>

      <div className="mx-auto w-full max-w-[412px] lg:mt-3 lg:ml-12">
        <MemoryWall ref={wallRef} slots={wall.slots} incomingSlot={flight?.slot ?? null} />
      </div>

      {flight &&
        createPortal(
          <div
            ref={flightRef}
            aria-hidden
            className="pointer-events-none fixed z-50 origin-top-left"
            style={{ left: flight.to.left, top: flight.to.top, width: flight.to.width, height: flight.to.height }}
          >
            <FlightCard flight={flight} />
          </div>,
          document.body,
        )}
    </div>
  );
}

/** What flies: starts as the printed strip and turns into a polaroid on the way. */
function FlightCard({ flight }: { flight: Flight }) {
  const pos = WALL_SLOT_LAYOUT[flight.slot];
  return (
    <DesignScale w={pos.w} h={pos.h} className="w-full">
      <Polaroid item={flight.item} w={pos.w} h={pos.h} captionSize={pos.caption} />
      <div data-flight-strip className="absolute inset-0 bg-cream" />
    </DesignScale>
  );
}
