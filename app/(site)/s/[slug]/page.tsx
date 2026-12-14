import type { Metadata } from "next";
import { Suspense } from "react";
import { SharedStripView } from "@/components/site/SharedStripView";
import { Ticker } from "@/components/ui/Ticker";

// Private links: never in search results.
export const metadata: Metadata = { title: "A shared strip · photo/booth", robots: { index: false, follow: false } };

/**
 * Cache Components needs at least one param to prerender the route's shell (and the
 * Nav's pathname). Every real slug is rendered on request; this one is never shared.
 */
export function generateStaticParams() {
  return [{ slug: "example" }];
}

/** Shared strip `/s/[slug]` (derived screen, approved 10 Dec 2026; not in Figma). */
export default function SharedStripPage(props: PageProps<"/s/[slug]">) {
  return (
    <>
      <main className="mx-auto w-full max-w-[1296px] flex-1 px-5 pt-10 pb-16 md:px-10 md:pt-12 lg:px-[72px]">
        <Suspense fallback={null}>
          <Shared params={props.params} />
        </Suspense>
      </main>
      <Ticker />
    </>
  );
}

async function Shared({ params }: { params: PageProps<"/s/[slug]">["params"] }) {
  const { slug } = await params;
  return <SharedStripView slug={slug} />;
}
