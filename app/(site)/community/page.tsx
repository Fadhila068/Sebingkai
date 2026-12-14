import type { Metadata } from "next";
import { CommunityWall } from "@/components/site/CommunityWall";
import { ButtonLink, Eyebrow } from "@/components/ui/Button";
import { Ticker } from "@/components/ui/Ticker";

export const metadata: Metadata = { title: "Community · photo/booth" };

/**
 * Community · the whole Memory Wall (derived, approved 10 Dec 2026; Figma only has the
 * Homepage wall 3:107). Header follows the Frame Library page.
 */
export default function CommunityPage() {
  return (
    <>
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 pt-12 pb-16 md:px-[72px] md:pt-[45px]">
        <header className="mb-10 flex flex-wrap items-end justify-between gap-6 md:mb-[50px]">
          <div className="flex max-w-[620px] flex-col gap-4">
            <Eyebrow>COMMUNITY</Eyebrow>
            <h1 className="font-display text-[clamp(40px,4.2vw,60px)] leading-[1.05] tracking-[-0.02em]">
              The Memory <em className="text-curtain-red">Wall.</em>
            </h1>
            <p className="max-w-[520px] text-base leading-[26px] text-muted">
              Strips our visitors chose to share, newest first. Each one is switched on by its owner and checked by our
              team before it goes up.
            </p>
          </div>
          <p className="hidden font-display text-[22px] leading-7 text-curtain-red italic md:block">
            tap any strip
            <br />
            to see it up close&nbsp;&nbsp;↓
          </p>
        </header>
        <CommunityWall />
        <div className="mt-14 flex flex-col items-center gap-3 text-center">
          <p className="font-display text-2xl italic md:text-[28px]">Want yours up here?</p>
          <ButtonLink href="/booth" className="px-8 py-4 text-sm tracking-[0.12em]">
            START MY STRIP <span aria-hidden>→</span>
          </ButtonLink>
          <p className="max-w-[420px] font-mono text-[10px] leading-4 text-muted">
            Only photos shared with the owner’s consent appear here. Switch it on in the last step of the booth.
          </p>
        </div>
      </main>
      <Ticker />
    </>
  );
}
