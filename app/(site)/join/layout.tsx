import { Ticker } from "@/components/ui/Ticker";

/** Together guest screens share the booth's page frame: content, footer bar, ticker. */
export default function GuestLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main className="mx-auto w-full max-w-[1440px] flex-1 overflow-x-clip px-5 pt-10 pb-10 md:px-[72px] md:pt-[25px] md:pb-12">
        {children}
      </main>
      <Ticker />
    </>
  );
}
