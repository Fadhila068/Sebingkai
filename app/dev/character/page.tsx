import { notFound } from "next/navigation";
import { CameraCharacter, type CameraPose } from "@/components/site/CameraCharacter";

// Development-only preview of the Journey character (K25, approved 30 Nov 2026).
const poses: [CameraPose, string][] = [
  [0, "Idle / driving"],
  [1, "01 · Choosing"],
  [2, "02 · Dressing up"],
  [3, "03 · Into the curtain"],
  [4, "04 · Flash"],
  [5, "05 · Holding the strip"],
];

export default function CharacterPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 px-6 py-12">
      <header>
        <p className="font-mono text-xs font-bold tracking-[0.14em] text-curtain-red">DEV PREVIEW · APPROVED</p>
        <h1 className="font-display text-4xl">Journey character: vintage camera</h1>
      </header>
      <ul className="grid grid-cols-2 gap-6 md:grid-cols-3">
        {poses.map(([pose, label]) => (
          <li key={pose} className="flex flex-col items-center gap-3 rounded-md border-[1.5px] border-line bg-cream p-6">
            <CameraCharacter pose={pose} className="h-32 w-36" />
            <span className="font-mono text-xs">{label}</span>
          </li>
        ))}
      </ul>
      <section className="flex items-end gap-6 rounded-md bg-road-asphalt p-6">
        <CameraCharacter className="h-14 w-16" />
        <CameraCharacter className="h-24 w-28" />
        <span className="font-mono text-xs text-on-dark">on the road, 64 px (mobile) and 96 px (desktop)</span>
      </section>
    </main>
  );
}
