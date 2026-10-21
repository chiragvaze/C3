import { useId } from 'react';

/**
 * The C3 campus: a sandstone hall with a clock tower in the late-afternoon
 * light, trees and lawn in front, and — in the full scene — a student on a
 * C3-engraved stone block by the steps, writing on a laptop, with a few
 * handwritten notes in the sky.
 *
 * Drawn as SVG and painted from its own palette (`--cs-*` in index.css), so
 * light mode is a warm sunset and dark mode the same campus at dusk with the
 * windows lit — one asset, crisp at any size, no image download. The edges
 * fade into the page through a mask on all four sides, so the scene sits on
 * the paper rather than in a box. Static: nothing animates. Loaded lazily (see
 * `LazyCampusScene`), so it costs the main bundle nothing.
 *
 * - `hero`: the whole composition, for the home page.
 * - `banner`: the hall and trees only, cropped to the right and faded out to
 *   the left, for page headers where text sits over the left side.
 * - `cover`: the hall and trees across the full width, for a profile's cover
 *   band.
 */

export type CampusSceneVariant = 'hero' | 'banner' | 'cover';

interface CampusSceneProps {
  variant?: CampusSceneVariant;
  className?: string;
}

/** The C3 mark's three segments (see `Logo.tsx`), for the engraving. */
const MARK = [
  'M23.07 23.07A10 10 0 0 1 10.55 24.39',
  'M8.23 22.29A10 10 0 0 1 8.23 9.71',
  'M10.55 7.61A10 10 0 0 1 23.07 8.93',
];

function windowsRow(x0: number, x1: number, y: number, w: number, h: number, gap: number) {
  const out: number[] = [];
  for (let x = x0; x + w <= x1; x += w + gap) out.push(x);
  return out.map((x) => ({ x, y, w, h }));
}

export default function CampusScene({ variant = 'hero', className = '' }: CampusSceneProps) {
  const id = useId().replace(/:/g, '');
  const hero = variant === 'hero';

  const wingWindows = [276, 304, 332].flatMap((y) => [
    ...windowsRow(440, 552, y, 10, 17, 9),
    ...windowsRow(672, 786, y, 10, 17, 9),
  ]);
  const centreWindows = [244, 280].flatMap((y) => windowsRow(566, 664, y, 12, 22, 10));

  const tree = (cx: number, cy: number, r: number, trunk = true) => (
    <g key={`${String(cx)}-${String(cy)}`}>
      {trunk && (
        <rect
          x={cx - r * 0.09}
          y={cy + r * 0.4}
          width={r * 0.18}
          height={r * 1.1}
          rx={r * 0.05}
          fill="var(--cs-trunk)"
        />
      )}
      <circle cx={cx - r * 0.45} cy={cy + r * 0.25} r={r * 0.7} fill="var(--cs-tree-dark)" />
      <circle cx={cx + r * 0.5} cy={cy + r * 0.2} r={r * 0.72} fill="var(--cs-tree-dark)" />
      <circle cx={cx} cy={cy} r={r} fill="var(--cs-tree-mid)" />
      <circle cx={cx - r * 0.3} cy={cy - r * 0.35} r={r * 0.55} fill="var(--cs-tree-light)" />
      <circle cx={cx + r * 0.35} cy={cy - r * 0.15} r={r * 0.4} fill="var(--cs-tree-light)" />
    </g>
  );

  return (
    <svg
      viewBox="0 0 800 520"
      className={`campus-scene ${className}`}
      preserveAspectRatio={
        hero ? 'xMidYMid meet' : variant === 'cover' ? 'xMidYMid slice' : 'xMaxYMid slice'
      }
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cs-sky-top)" />
          <stop offset="0.55" stopColor="var(--cs-sky-mid)" />
          <stop offset="0.85" stopColor="var(--cs-sky-low)" />
        </linearGradient>
        <radialGradient id={`${id}-sun`}>
          <stop offset="0" stopColor="var(--cs-sun)" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="var(--cs-sun)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--cs-sun)" stopOpacity="0" />
        </radialGradient>
        {/* Fade the scene into the page along its left and bottom edges. */}
        <linearGradient id={`${id}-fade-x`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={variant === 'cover' ? '#fff' : '#000'} />
          <stop offset={hero ? '0.12' : '0.5'} stopColor="#fff" />
          <stop offset="0.95" stopColor="#fff" />
          <stop offset="1" stopColor={variant === 'cover' ? '#fff' : '#000'} />
        </linearGradient>
        <linearGradient id={`${id}-fade-y`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={variant === 'cover' ? '#fff' : '#000'} />
          <stop offset="0.12" stopColor="#fff" />
          <stop offset={hero ? '0.93' : '0.8'} stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </linearGradient>
        <mask id={`${id}-fx`} maskUnits="userSpaceOnUse" x="0" y="0" width="800" height="520">
          <rect width="800" height="520" fill={`url(#${id}-fade-x)`} />
        </mask>
        <mask id={`${id}-fy`} maskUnits="userSpaceOnUse" x="0" y="0" width="800" height="520">
          <rect width="800" height="520" fill={`url(#${id}-fade-y)`} />
        </mask>
      </defs>

      <g mask={`url(#${id}-fx)`}>
        <g mask={`url(#${id}-fy)`}>
          {/* Sky, sun, clouds and a far line of hills. */}
          <rect width="800" height="520" fill={`url(#${id}-sky)`} />
          <circle cx="660" cy="250" r="150" fill={`url(#${id}-sun)`} />
          <circle cx="660" cy="250" r="34" fill="var(--cs-sun)" />
          <g fill="var(--cs-cloud)">
            <ellipse cx="520" cy="118" rx="70" ry="13" />
            <ellipse cx="560" cy="108" rx="40" ry="12" />
            <ellipse cx="715" cy="74" rx="60" ry="10" />
            <ellipse cx="230" cy="160" rx="80" ry="12" />
            <ellipse cx="270" cy="150" rx="36" ry="10" />
          </g>
          <path d="M0 338q120-40 250-18t260-12q150-26 290 4v80H0Z" fill="var(--cs-hill)" />
          <path
            d="M470 132l6 4 6-4M492 120l5 3 5-3M720 150l5 3 5-3"
            stroke="var(--cs-note)"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.5"
          />

          {/* A distant spire, softened by the haze. */}
          <g fill="var(--cs-haze)">
            <rect x="292" y="168" width="28" height="170" />
            <rect x="288" y="150" width="36" height="20" />
            <path d="M290 151 306 96l16 55Z" />
            <rect x="304" y="82" width="3" height="16" />
          </g>
          <g fill="var(--cs-haze-dark)">
            {[190, 222, 254, 286].map((y) => (
              <rect key={y} x="302" y={y} width="7" height="16" rx="3.5" />
            ))}
          </g>

          {/* Trees behind the hall. */}
          {tree(452, 300, 34, false)}
          {tree(800, 276, 46, false)}

          {/* The hall: two wings, a projecting centre block and the clock tower. */}
          <g>
            <rect x="430" y="262" width="126" height="112" fill="var(--cs-stone)" />
            <rect x="664" y="262" width="136" height="112" fill="var(--cs-stone)" />
            <rect x="426" y="254" width="134" height="10" fill="var(--cs-trim)" />
            <rect x="660" y="254" width="140" height="10" fill="var(--cs-trim)" />
            <path d="M426 254 438 238h110l12 16Z" fill="var(--cs-roof)" />
            <path d="M660 254 672 238h128v16Z" fill="var(--cs-roof)" />

            <rect x="556" y="226" width="108" height="148" fill="var(--cs-stone)" />
            <rect x="650" y="226" width="14" height="148" fill="var(--cs-stone-shade)" />
            <rect x="552" y="218" width="116" height="10" fill="var(--cs-trim)" />
            <path d="M552 218 610 196l58 22Z" fill="var(--cs-roof)" />

            <rect x="590" y="148" width="40" height="72" fill="var(--cs-stone)" />
            <rect x="620" y="148" width="10" height="72" fill="var(--cs-stone-shade)" />
            <rect x="586" y="142" width="48" height="8" fill="var(--cs-trim)" />
            <rect x="595" y="118" width="30" height="25" fill="var(--cs-stone)" />
            {[598, 607, 616].map((x) => (
              <rect key={x} x={x} y="123" width="5" height="15" rx="2.5" fill="var(--cs-window)" />
            ))}
            <path d="M592 119q18-38 36 0Z" fill="var(--cs-roof)" />
            <rect x="609" y="70" width="2" height="16" fill="var(--cs-roof)" />
            <circle cx="610" cy="84" r="3" fill="var(--cs-roof)" />
            <circle
              cx="610"
              cy="176"
              r="12"
              fill="var(--cs-clock)"
              stroke="var(--cs-trim)"
              strokeWidth="2"
            />
            <path
              d="M610 168v8l6 4"
              stroke="var(--cs-line)"
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
            />

            {wingWindows.map((w) => (
              <rect
                key={`${String(w.x)}-${String(w.y)}`}
                x={w.x}
                y={w.y}
                width={w.w}
                height={w.h}
                rx="1.5"
                fill={(w.x + w.y) % 3 === 0 ? 'var(--cs-window-lit)' : 'var(--cs-window)'}
              />
            ))}
            {centreWindows.map((w) => (
              <rect
                key={`c-${String(w.x)}-${String(w.y)}`}
                x={w.x}
                y={w.y}
                width={w.w}
                height={w.h}
                rx="6"
                fill={(w.x + w.y) % 4 === 0 ? 'var(--cs-window-lit)' : 'var(--cs-window)'}
              />
            ))}
            <path d="M594 374v-34a16 16 0 0 1 32 0v34Z" fill="var(--cs-window)" />
            <rect x="556" y="322" width="108" height="4" fill="var(--cs-trim)" />
            {[558, 584, 632, 656].map((x) => (
              <rect key={x} x={x} y="326" width="6" height="48" fill="var(--cs-stone-shade)" />
            ))}
            <rect x="430" y="366" width="370" height="8" fill="var(--cs-stone-shade)" />
          </g>

          {/* Lawn, the path to the door, and trees in front of the hall. */}
          <path d="M0 384q200-16 420-8t380-6v150H0Z" fill="var(--cs-lawn)" />
          <path d="M0 430q260-24 520-12t280 2v100H0Z" fill="var(--cs-lawn-shade)" />
          <path d="M596 374h28l70 146H540Z" fill="var(--cs-path)" />
          {tree(700, 330, 30)}
          {tree(770, 316, 44)}
          {tree(250, 262, 70)}
          {tree(150, 300, 44)}
          <g stroke="var(--cs-tree-dark)" strokeWidth="1.6" strokeLinecap="round" opacity="0.6">
            <path d="M60 470l3-10 3 10M120 488l3-9 3 9M210 476l3-10 3 10M700 498l3-9 3 9M760 470l3-10 3 10" />
          </g>

          {hero && (
            <>
              {/* Steps down from the block to the lawn. */}
              <g>
                {[0, 1, 2, 3].map((step) => (
                  <g key={step}>
                    <rect
                      x={512}
                      y={404 + step * 20}
                      width={92 + step * 26}
                      height={20}
                      fill="var(--cs-block)"
                    />
                    <rect
                      x={512}
                      y={404 + step * 20}
                      width={92 + step * 26}
                      height={4}
                      fill="var(--cs-block-light)"
                    />
                  </g>
                ))}
              </g>

              {/* A lamp post beside the path. */}
              <rect x="706" y="352" width="4" height="76" fill="var(--cs-line)" opacity="0.75" />
              <path d="M700 352h16l-3-12h-10Z" fill="var(--cs-line)" opacity="0.75" />
              <circle cx="708" cy="346" r="3" fill="var(--cs-window-lit)" />

              {/* The stone block, engraved with the C3 mark. */}
              <path d="M236 336h264l20 16H256Z" fill="var(--cs-block-light)" />
              <path d="M236 336l20 16v168l-20-14Z" fill="var(--cs-block-shade)" />
              <rect x="256" y="352" width="264" height="168" fill="var(--cs-block)" />
              <g
                transform="translate(272 378) scale(2.6)"
                stroke="var(--cs-block-dark)"
                strokeWidth="4.2"
              >
                {MARK.map((d) => (
                  <path key={d} d={d} />
                ))}
                <circle cx="16" cy="16" r="3" fill="var(--cs-block-dark)" stroke="none" />
              </g>
              <g
                fill="var(--cs-block-dark)"
                fontFamily="var(--font-mono)"
                fontSize="17"
                fontWeight="600"
                letterSpacing="3"
              >
                <text x="370" y="404">
                  CORE.
                </text>
                <text x="370" y="430">
                  CODING.
                </text>
                <text x="370" y="456">
                  CLUB.
                </text>
              </g>

              {/* The student: backpack, hoodie, laptop on their lap. */}
              <g>
                <rect x="356" y="268" width="34" height="62" rx="12" fill="var(--cs-pack)" />
                <rect x="364" y="290" width="18" height="22" rx="4" fill="var(--cs-pack-light)" />
                <path d="M386 262c-12 18-14 46-12 76h58c1-30-4-56-14-76Z" fill="var(--cs-hoodie)" />
                <path
                  d="M386 262c-6 12-9 30-9 46l14-2c0-16 2-30 6-44Z"
                  fill="var(--cs-hoodie-shade)"
                />
                {/* Legs: thighs across the block, shins down its face. */}
                <path d="M378 324l96 4 2 20-96 4Z" fill="var(--cs-jeans)" />
                <path d="M458 336h18l8 82h-18Z" fill="var(--cs-jeans)" />
                <path d="M462 414h24a8 8 0 0 1 8 8v4h-34Z" fill="var(--cs-shoe)" />
                <rect x="460" y="424" width="34" height="4" rx="2" fill="var(--cs-line)" />
                {/* Laptop. */}
                <path d="M424 326h66l4 6h-70Z" fill="var(--cs-laptop)" />
                <path d="M446 328l8-40 46 4-12 36Z" fill="var(--cs-laptop)" />
                <path d="M452 322l6-28 34 3-8 25Z" fill="var(--cs-screen)" />
                <circle cx="472" cy="309" r="2.5" fill="var(--cs-line)" opacity="0.5" />
                {/* Arms reaching to the keys. */}
                <path
                  d="M412 272c10 16 20 34 34 50"
                  stroke="var(--cs-hoodie)"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <circle cx="447" cy="323" r="5" fill="var(--cs-skin)" />
                {/* Head, bowed toward the screen. */}
                <path d="M396 248h12v16h-12Z" fill="var(--cs-skin)" />
                <circle cx="404" cy="238" r="16" fill="var(--cs-skin)" />
                <path
                  d="M388 238c-2-16 10-24 22-21 9 2 13 9 11 18-6-6-14-7-22-4-4 2-8 5-11 7Z"
                  fill="var(--cs-hair)"
                />
                <circle cx="398" cy="241" r="3" fill="var(--cs-skin-shade)" />
              </g>

              {/* Handwritten notes in the sky, and one by the steps. */}
              <g
                fill="var(--cs-note)"
                fontFamily="var(--font-display)"
                fontStyle="italic"
                fontSize="24"
              >
                <text x="300" y="58" transform="rotate(-8 300 58)">
                  ideas →
                </text>
                <text x="332" y="104" transform="rotate(-7 332 104)">
                  reviews →
                </text>
                <text x="370" y="150" transform="rotate(-7 370 150)">
                  knowledge →
                </text>
                <text x="410" y="196" transform="rotate(-7 410 196)">
                  community →
                </text>
                <text x="596" y="444" fontSize="20" transform="rotate(-12 596 444)">
                  for a better
                </text>
                <text x="606" y="470" fontSize="20" transform="rotate(-12 606 470)">
                  college tomorrow
                </text>
              </g>
              <path
                d="M590 486c50-6 110-20 160-50"
                stroke="var(--cs-note)"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </>
          )}
        </g>
      </g>
    </svg>
  );
}
