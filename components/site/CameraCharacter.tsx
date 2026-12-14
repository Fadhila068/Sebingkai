/**
 * Journey character: a vintage camera (IMPLEMENTATION_PLAN.md K25).
 * Not in Figma; design approved by the owner on 30 Nov 2026; wheels removed at
 * the owner's request on 7 Dec 2026.
 *
 * Separate parts so GSAP can animate them: [data-body] bounces,
 * [data-pupil] looks left/right, [data-flash-glow] blinks once at step 04.
 * Token colors only.
 *
 * Poses per Journey step: 1 choosing → 2 dressing up → 3 into the curtain →
 * 4 camera flash → 5 holding the strip. 0 = no accessory.
 */
export type CameraPose = 0 | 1 | 2 | 3 | 4 | 5;

export function CameraCharacter({ pose = 0, className = "", title }: { pose?: CameraPose; className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 120 110"
      className={`overflow-visible ${className}`}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <g data-body>
        {/* Strap */}
        <path d="M24 42 C 18 6, 102 6, 96 42" fill="none" stroke="var(--color-curtain-red)" strokeWidth="4" strokeLinecap="round" />

        {/* Pose 2: little top hat */}
        {pose === 2 && (
          <g>
            <rect x="21" y="9" width="26" height="16" rx="2" fill="var(--color-ink)" />
            <rect x="21" y="19" width="26" height="4" fill="var(--color-curtain-red)" />
            <rect x="16" y="24" width="36" height="4" rx="2" fill="var(--color-ink)" />
          </g>
        )}

        {/* Viewfinder, flash lamp, shutter button */}
        <rect x="24" y="27" width="20" height="12" rx="3" fill="var(--color-silver-deep)" />
        <g>
          <path d="M66 26 L88 26 L84 36 L70 36 Z" fill="var(--color-silver)" stroke="var(--color-silver-deep)" strokeWidth="1.5" />
          <rect x="70" y="16" width="14" height="11" rx="2" fill="var(--color-chrome-light)" stroke="var(--color-silver-deep)" strokeWidth="1.5" />
          <circle cx="77" cy="21.5" r="3.5" fill="var(--color-flash)" />
          <circle data-flash-glow cx="77" cy="21" r="16" fill="var(--color-flash)" opacity="0" />
        </g>
        <rect x="92" y="31" width="10" height="6" rx="1.5" fill="var(--color-curtain-red)" />

        {/* Body */}
        <rect x="12" y="36" width="96" height="50" rx="9" fill="var(--color-ink)" />
        <rect x="12" y="36" width="96" height="13" rx="6" fill="var(--color-silver)" />
        <rect x="12" y="44" width="96" height="5" fill="var(--color-silver)" />
        <path d="M18 56 H34 M18 62 H34 M18 68 H34 M86 56 H102 M86 62 H102 M86 68 H102" stroke="var(--color-road-asphalt)" strokeWidth="2" strokeLinecap="round" />

        {/* Lens: chrome ring, dark glass, a pupil that looks around */}
        <circle cx="60" cy="62" r="22" fill="var(--color-chrome-light)" stroke="var(--color-silver-deep)" strokeWidth="2" />
        <circle cx="60" cy="62" r="15" fill="var(--color-road-asphalt)" />
        <g data-pupil>
          <circle cx="60" cy="62" r="8" fill="var(--color-ink)" stroke="var(--color-silver-deep)" strokeWidth="1.5" />
          <circle cx="56.5" cy="58.5" r="2.6" fill="var(--color-chrome-light)" />
        </g>

        {/* Pose 1: holding up three frame colors to choose from */}
        {pose === 1 && (
          <g>
            <path d="M104 60 L114 44" stroke="var(--color-silver-deep)" strokeWidth="2.5" strokeLinecap="round" />
            <rect x="104" y="22" width="22" height="24" rx="2" fill="var(--color-cream)" stroke="var(--color-ink)" strokeWidth="1.5" />
            <rect x="107" y="26" width="5" height="16" fill="var(--color-step-mustard)" />
            <rect x="113" y="26" width="5" height="16" fill="var(--color-step-sage)" />
            <rect x="119" y="26" width="4" height="16" fill="var(--color-step-mauve)" />
          </g>
        )}

        {/* Pose 2: bow tie under the lens */}
        {pose === 2 && (
          <g fill="var(--color-curtain-red)">
            <path d="M60 86 L50 81 L50 91 Z M60 86 L70 81 L70 91 Z" />
            <circle cx="60" cy="86" r="2.5" />
          </g>
        )}

        {/* Pose 3: half behind the booth curtain */}
        {pose === 3 && (
          <g>
            <rect x="4" y="30" width="5" height="62" rx="2" fill="var(--color-silver-deep)" />
            <path d="M6 32 H44 C40 50, 46 70, 40 92 H6 Z" fill="var(--color-curtain-red)" />
            <path d="M16 34 C14 54, 18 74, 14 92 M28 34 C26 54, 31 74, 27 92" stroke="var(--color-curtain-deep)" strokeWidth="3" fill="none" />
          </g>
        )}

        {/* Pose 4: flash burst */}
        {pose === 4 && (
          <g stroke="var(--color-road-dash)" strokeWidth="3" strokeLinecap="round">
            <path d="M77 3 V-5 M93 9 L99 3 M61 9 L55 3 M99 21 H107" />
          </g>
        )}

        {/* Pose 5: the finished strip */}
        {pose === 5 && (
          <g transform="rotate(12 102 60)">
            <rect x="96" y="30" width="20" height="50" rx="1" fill="var(--color-cream)" stroke="var(--color-dashed)" strokeWidth="1" />
            {[34, 45, 56, 67].map((y) => (
              <rect key={y} x="99" y={y} width="14" height="9" fill="var(--color-step-blue)" />
            ))}
          </g>
        )}
      </g>

    </svg>
  );
}
