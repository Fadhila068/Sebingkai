import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinView } from "@/components/together/JoinView";

// Private invites: never in search results.
export const metadata: Metadata = { title: "You're invited · photo/booth", robots: { index: false, follow: false } };

/** Cache Components needs one param to prerender the shell; real codes render on request. */
export function generateStaticParams() {
  return [{ code: "DEMO" }];
}

/** Together · Join, the guest's screen (Figma D5 73:6060). */
export default function JoinRoomPage(props: PageProps<"/t/[code]">) {
  return (
    <Suspense fallback={null}>
      <Join params={props.params} />
    </Suspense>
  );
}

async function Join({ params }: { params: PageProps<"/t/[code]">["params"] }) {
  const { code } = await params;
  return <JoinView code={code} />;
}
