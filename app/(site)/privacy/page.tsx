import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Eyebrow } from "@/components/ui/Button";
import { Ticker } from "@/components/ui/Ticker";

export const metadata: Metadata = { title: "Privacy · photo/booth" };

/** Replace before launch (owner/team to decide the address). */
const CONTACT = "[contact email]";
const UPDATED = "13 December 2026";

const SUMMARY = [
  ["Your camera stays yours.", "The camera only runs while you are in the booth or the Filter Lab. The Filter Lab never records anything."],
  ["Your email is only for your strip.", "We use it to send you your strip and nothing else. No newsletters, no sharing."],
  ["Photos don't stay forever.", "Saved strips are kept private and deleted automatically after 30 days."],
  ["The Memory Wall is opt-in.", "Your strip appears there only if you switch it on and our team approves it."],
];

/**
 * Privacy policy (PRD F4, phase 8a). Draft written from how the product works (owner
 * decision 13 Dec 2026); the owner/team reviews it before launch. Not legal advice.
 */
export default function PrivacyPage() {
  return (
    <>
      <main className="mx-auto w-full max-w-[880px] flex-1 px-5 pt-12 pb-16 md:px-[72px] md:pt-[45px]">
        <Eyebrow>PRIVACY</Eyebrow>
        <h1 className="mt-4 font-display text-[clamp(36px,4.2vw,56px)] leading-[1.05] tracking-[-0.02em]">
          Privacy, <em className="text-curtain-red">in short.</em>
        </h1>
        <p className="mt-4 max-w-[560px] text-base leading-[26px] text-muted">
          Four promises first. The full policy follows below, in plain words.
        </p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {SUMMARY.map(([title, body]) => (
            <li key={title} className="rounded-md border-[1.5px] border-(--color-dashed) bg-cream p-5 shadow-[3px_3px_0_var(--color-ink)]">
              <h2 className="font-display text-xl italic">{title}</h2>
              <p className="mt-2 text-sm leading-[22px] text-muted">{body}</p>
            </li>
          ))}
        </ul>

        <p className="mt-10 inline-block rounded-full bg-step-mustard/25 px-3 py-1 font-mono text-[11px] font-bold tracking-[0.1em]">
          DRAFT · UNDER REVIEW · LAST UPDATED {UPDATED.toUpperCase()}
        </p>

        <div className="mt-6 flex flex-col gap-9">
          <Section n="01" title="What we collect">
            <Item label="Your photos and strip.">
              The booth takes your photos in your browser and builds the strip there. Only the finished strip (and, for a live strip, its
              short animation) is uploaded, so we can email it to you and keep it ready to download.
            </Item>
            <Item label="Your email address.">Used only to send you your strip. You type it in Customize; we never add you to a mailing list.</Item>
            <Item label="Your choices for the session.">
              Booth, frame, filter, layout, caption, countdown and how many retakes you used, so the strip comes out the way you set it.
            </Item>
            <Item label="Payment details, for Premium.">
              Payment runs through Midtrans (QRIS). We never see your bank or e-wallet details; we keep only the order number, the amount,
              its status and the time.
            </Item>
            <Item label="Together sessions.">
              The names you type, the optional note for your person, and the room code. The live video between the two of you goes directly
              from one browser to the other (sometimes through an encrypted relay server when a direct line isn&apos;t possible). It is never
              recorded or stored; only the photos you both take end up in the strip.
            </Item>
            <Item label="Memory Wall.">If you switch it on: your strip, and the name you choose to show (optional).</Item>
          </Section>

          <Section n="02" title="What stays on your device">
            <Item label="The camera.">
              The live camera, the light check and the face check (which tells you whether you are inside the oval) all run in your browser.
              No video or photo is sent anywhere to do this. To run the face check your browser downloads a small detection model from a public
              content network; no image goes with that request.
            </Item>
            <Item label="Your session in progress.">
              While you shoot, your photos and settings are kept in your browser&apos;s storage so a refresh doesn&apos;t lose them. Starting a new
              strip clears them; you can also clear them from your browser settings.
            </Item>
            <Item label="The Filter Lab.">It shows the filters on your live camera and never records or saves anything.</Item>
          </Section>

          <Section n="03" title="How long we keep it">
            <Item label="Strips.">Stored privately and deleted automatically 30 days after your session.</Item>
            <Item label="Links.">Download links and share links stop working after 30 days.</Item>
            <Item label="Orders.">Payment records are kept as long as the law requires us to keep transaction records.</Item>
          </Section>

          <Section n="04" title="The Memory Wall">
            <Item label="Off by default.">Your strip goes up only if you switch it on in Keep, and only after our team has checked it.</Item>
            <Item label="Together needs two yeses.">For a Together strip, both of you must switch it on.</Item>
            <Item label="You can change your mind.">Switching it off (or asking us) takes your strip down.</Item>
          </Section>

          <Section n="05" title="Who helps us run the booth">
            <p className="text-sm leading-[22px] text-muted">
              We use a small number of service providers, each only for its job: a database and private file storage, a payment provider
              (Midtrans), an email service to deliver your strip, a relay service for Together video, and our website host. They process data
              on our behalf and may not use it for anything else. We do not sell your data and we do not use it for advertising.
            </p>
          </Section>

          <Section n="06" title="Your rights">
            <p className="text-sm leading-[22px] text-muted">
              You can ask us to show you, correct, or delete the data we hold about you (for example, your strip or your email address
              before the 30 days are up). Write to <span className="font-medium text-ink">{CONTACT}</span> with the email you used, and
              we&apos;ll reply within 14 days. We follow Indonesia&apos;s personal data protection law (UU PDP).
            </p>
          </Section>

          <Section n="07" title="Changes">
            <p className="text-sm leading-[22px] text-muted">
              If we change this policy, we&apos;ll update the date at the top. Big changes will be announced on the site before they apply.
            </p>
          </Section>
        </div>

        <p className="mt-12 font-mono text-[11px] tracking-[0.1em] text-muted">
          QUESTIONS? {CONTACT.toUpperCase()} ·{" "}
          <Link href="/booth" className="text-ink underline underline-offset-2">
            BACK TO THE BOOTH
          </Link>
        </p>
      </main>
      <Ticker />
    </>
  );
}

function Section({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`privacy-${n}`} className="grid gap-3 border-t border-line pt-6 md:grid-cols-[180px_1fr] md:gap-8">
      <h2 id={`privacy-${n}`} className="font-display text-2xl leading-tight">
        <span className="block font-mono text-[11px] font-bold tracking-[0.14em] text-curtain-red not-italic">{n}</span>
        {title}
      </h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="text-sm leading-[22px] text-muted">
      <span className="font-medium text-ink">{label}</span> {children}
    </p>
  );
}
