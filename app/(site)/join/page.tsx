import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinRoomView } from "@/components/booth/JoinRoomView";
import { Ticker } from "@/components/ui/Ticker";

export const metadata: Metadata = { title: "Join Together · photo/booth" };

export default function JoinPage() {
  return (
    <>
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 pt-12 pb-16 md:px-[72px]">
        <Suspense fallback={null}>
          <JoinRoomView />
        </Suspense>
      </main>
      <Ticker />
    </>
  );
}
