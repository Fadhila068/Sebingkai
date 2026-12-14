"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Eyebrow, primaryButton } from "@/components/ui/Button";
import { api, type WallItem } from "@/lib/api";
import { SAMPLE_WALL } from "@/lib/wall/source";

export function CommunityWallView() {
  const [items, setItems] = useState<WallItem[]>(SAMPLE_WALL);
  const [liveCount, setLiveCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .getWall(24)
      .then((res) => {
        if (cancelled) return;
        if (res.items.length > 0) {
          setLiveCount(res.items.length);
          const merged = [...res.items, ...SAMPLE_WALL].slice(0, 24);
          setItems(merged);
        }
      })
      .catch(() => {
        // Keep static samples on fallback.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex max-w-[620px] flex-col gap-3">
          <Eyebrow>COMMUNITY · THE MEMORY WALL</Eyebrow>
          <h1 className="font-display text-[clamp(36px,4.2vw,58px)] leading-[1.05] tracking-[-0.02em]">
            Shared from <em className="text-curtain-red">Two Cities.</em>
          </h1>
          <p className="text-base leading-[26px] text-muted">
            Only strips shared with explicit consent and approved by our studio appear here.
            {liveCount > 0 ? ` Showing ${liveCount} community strips.` : ""}
          </p>
        </div>
        <Link href="/booth" className={`${primaryButton} px-6 py-3.5 text-xs tracking-[0.12em]`}>
          STEP INTO THE BOOTH →
        </Link>
      </header>

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-3 rounded-md border-[1.5px] border-(--color-dashed) bg-cream p-3 shadow-[3px_3px_0_var(--color-ink)]"
          >
            <div className="aspect-[3/4] overflow-hidden rounded-xs bg-paper-deep">
              {/* eslint-disable-next-line @next/next/no-img-element -- local sample or signed wall URL */}
              <img
                src={item.imageUrl}
                alt={item.caption || "Community strip"}
                className="size-full object-cover"
              />
            </div>
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <p className="font-hand text-xl leading-none text-ink">
                {item.handle ?? item.caption}
              </p>
              <span className="font-mono text-[10px] text-muted">
                {item.approvedAt.slice(0, 10)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
