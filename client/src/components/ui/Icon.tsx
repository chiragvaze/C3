import type { SVGProps } from 'react';

/**
 * The product's icon set.
 *
 * Hand-drawn stroke paths on a 24×24 grid rather than an icon dependency: the
 * set is small, every glyph inherits `currentColor` and stroke weight, and the
 * bundle carries only what is actually used (docs/CODING-RULES.md §21).
 *
 * Icons here are decoration. Anything that conveys meaning on its own is given
 * a `title`, which renders an accessible name; otherwise the glyph is hidden
 * from assistive technology and the surrounding text carries the meaning.
 */

/** Paths drawn with stroke; the default for almost every glyph. */
const STROKE_ICONS = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.9-3.9',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.6 8.6 0 1 0 11.1 11.1z',
  chevronDown: 'M6 9.5l6 6 6-6',
  chevronLeft: 'M15 5.5l-6 6.5 6 6.5',
  chevronRight: 'M9 5.5l6 6.5-6 6.5',
  arrowRight: 'M4.5 12h15M13 5.5l6.5 6.5-6.5 6.5',
  home: 'M4 10.5L12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.6 8.4l-2.2 5-5 2.2 2.2-5z',
  trending: 'M22 6.5l-8.5 9-5-5L2 17.5M16.5 6.5H22v5.5',
  star: 'M12 3.5l2.7 5.6 6 .9-4.35 4.3 1.03 6.1L12 17.5l-5.38 2.9 1.03-6.1L3.3 10l6-.9z',
  bookmark: 'M6.5 4.5h11a1 1 0 0 1 1 1v14.2l-6.5-4.3-6.5 4.3V5.5a1 1 0 0 1 1-1z',
  layers: 'M12 3.2L3.2 7.6 12 12l8.8-4.4zM3.2 12.4L12 16.8l8.8-4.4M3.2 16.8L12 21.2l8.8-4.4',
  pen: 'M12.5 20H21M16.4 3.6a2.1 2.1 0 0 1 3 3L8.3 17.7 4 19l1.3-4.3z',
  fileText:
    'M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8zM14 3.5V8h4.5M9 13h6M9 16.5h4',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20a7.5 7.5 0 0 1 15 0',
  users:
    'M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8',
  sliders:
    'M4 7h9M17 7h3M4 12h3M11 12h9M4 17h9M17 17h3M15 7a2 2 0 1 0-4 0 2 2 0 0 0 4 0zM9 12a2 2 0 1 0-4 0 2 2 0 0 0 4 0zM15 17a2 2 0 1 0-4 0 2 2 0 0 0 4 0z',
  logOut: 'M9.5 20.5H5.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h4M16 16.5l4.5-4.5L16 7.5M20.5 12H9.5',
  barChart: 'M6 20.5V11M12 20.5V4M18 20.5v-6.5M3.5 20.5h17',
  shield: 'M12 3.2l7.5 2.8v5.6c0 4.3-3 7.5-7.5 8.6-4.5-1.1-7.5-4.3-7.5-8.6V6z',
  flag: 'M5 21v-17M5 5.2c3-1.6 6-.2 9 0 1.5.1 3-.2 4.5-1v9.6c-1.5.8-3 1.1-4.5 1-3-.2-6-1.6-9 0z',
  inbox:
    'M21.5 12.5h-5l-1.8 3h-5.4l-1.8-3h-5M5.6 5.6L2.5 12v6.5a1.5 1.5 0 0 0 1.5 1.5h16a1.5 1.5 0 0 0 1.5-1.5V12l-3.1-6.4A1.5 1.5 0 0 0 17 4.7H7a1.5 1.5 0 0 0-1.4.9z',
  heart:
    'M20.3 5.7a4.7 4.7 0 0 0-6.7 0L12 7.3l-1.6-1.6a4.7 4.7 0 1 0-6.7 6.7l1.6 1.6L12 20.7l6.7-6.7 1.6-1.6a4.7 4.7 0 0 0 0-6.7z',
  comment:
    'M20.5 11.6a7.9 7.9 0 0 1-8.5 7.9 8.5 8.5 0 0 1-3.6-.8L3.5 20.5l1.8-4.9a7.9 7.9 0 0 1-.8-3.5 7.9 7.9 0 0 1 8-7.9h.5a7.9 7.9 0 0 1 7.5 7.4z',
  repost:
    'M16.5 2.5l3.8 3.8-3.8 3.8M3.5 11.5V9.8a3.5 3.5 0 0 1 3.5-3.5h13.3M7.5 21.5l-3.8-3.8 3.8-3.8M20.5 12.5v1.7a3.5 3.5 0 0 1-3.5 3.5H3.7',
  share:
    'M18 2.8a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4zM6 9.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4zM18 15.8a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4zM8.4 13.4l7.2 4.1M15.6 6.5L8.4 10.6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 3.5l9 16H3zM12 9.5v4.5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5.5',
  trash:
    'M4 7h16M9.5 7V5.2a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7M6.5 7l.9 12.1a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9L17.5 7M10 11v6M14 11v6',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3.2 2',
  calendar:
    'M5.5 5.5h13a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19V7a1.5 1.5 0 0 1 1.5-1.5zM4 10h16M8.5 3.5v4M15.5 3.5v4',
  eyeOff:
    'M3 3l18 18M10.6 10.7a2.9 2.9 0 0 0 3.9 4.1M9.9 5.3A9.6 9.6 0 0 1 12 5c6 0 9.5 7 9.5 7a16 16 0 0 1-3.3 4.2M6.3 6.4A15.6 15.6 0 0 0 2.5 12S6 19 12 19a9.5 9.5 0 0 0 4.2-1',
  eye: 'M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  externalLink:
    'M18 13.5V19a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2H11M15 3.5h5.5V9M10.5 13.5L20.5 3.5',
  plus: 'M12 5v14M5 12h14',
  bookOpen:
    'M12 7.8v12.7M3.5 5h5.2A3.3 3.3 0 0 1 12 7.8 3.3 3.3 0 0 1 15.3 5h5.2v13.2h-5.2A3.3 3.3 0 0 0 12 20.5a3.3 3.3 0 0 0-3.3-2.3H3.5z',
  filter: 'M3.5 6h17M6.5 12h11M10 18h4',
  edit: 'M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5M17.4 3.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z',
  send: 'M21 3L10.5 13.5M21 3l-6.8 18-3.7-7.5L3 10z',
  refresh: 'M20.5 12a8.5 8.5 0 1 1-2.6-6.1M20.5 4v5h-5',
  archive:
    'M3.5 7.5h17M5 7.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V7.5M4.5 4h15a1 1 0 0 1 1 1v2.5h-17V5a1 1 0 0 1 1-1zM10 12h4',
  arrowUpRight: 'M7 17L17 7M8.5 7H17v8.5',
  arrowUp: 'M12 19.5v-15M5.5 11L12 4.5l6.5 6.5',
  arrowDown: 'M12 4.5v15M5.5 13l6.5 6.5 6.5-6.5',
  chevronUp: 'M6 14.5l6-6 6 6',
  cornerDownLeft: 'M19.5 5v6.5a3 3 0 0 1-3 3H5M9 10.5l-4 4 4 4',
  command:
    'M9 6.5A2.5 2.5 0 1 0 6.5 9H9zM9 9v6M9 9h6M15 9V6.5A2.5 2.5 0 1 1 17.5 9H15zM15 9v6M9 15H6.5A2.5 2.5 0 1 0 9 17.5zM15 15h2.5a2.5 2.5 0 1 1-2.5 2.5zM9 15h6',
  hash: 'M9.5 3.5l-2 17M16.5 3.5l-2 17M4.5 8.5h16M3.5 15.5h16',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  monitor:
    'M3.5 4.5h17a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zM8.5 20.5h7M12 16.5v4',
  list: 'M9 6.5h11.5M9 12h11.5M9 17.5h11.5M4 6.5h.01M4 12h.01M4 17.5h.01',
  logIn: 'M14.5 3.5h4a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-4M10 16.5l4.5-4.5L10 7.5M14.5 12h-11',
  userPlus: 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2.5 20a7.5 7.5 0 0 1 12.2-5.8M19 14.5v6M16 17.5h6',
  activity: 'M21.5 12h-4l-3 8.5-5-17-3 8.5h-4',
  image:
    'M5 4h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 5 4zM8.5 8.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM20.5 15.5L15.5 10.5 5 20',
  bold: 'M7 4.5h6.25a3.75 3.75 0 0 1 0 7.5H7zM7 12h7.25a3.75 3.75 0 0 1 0 7.5H7z',
  italic: 'M10 4.5h8M6 19.5h8M14.5 4.5l-5 15',
  heading: 'M6 4.5v15M18 4.5v15M6 12h12',
  listOrdered:
    'M10 6.5h10.5M10 12h10.5M10 17.5h10.5M4 5l1.5-.8V9M3.8 14.3a1.4 1.4 0 0 1 2.4.9c0 1.2-2.6 2.1-2.6 3.3h2.8',
  quote:
    'M5 18.5c2.5-1 3.5-3.2 3.5-6V8a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 8v2.5A1.5 1.5 0 0 0 5 12h3.5M15.5 18.5c2.5-1 3.5-3.2 3.5-6V8a1.5 1.5 0 0 0-1.5-1.5h-2A1.5 1.5 0 0 0 14 8v2.5a1.5 1.5 0 0 0 1.5 1.5H19',
  code: 'M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5',
  link: 'M10 14a4.5 4.5 0 0 0 6.4.2l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4-.2l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2',
  copy: 'M9 9.5h9.5a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 19.5V11A1.5 1.5 0 0 1 9 9.5zM16.5 9.5V5A1.5 1.5 0 0 0 15 3.5H5.5A1.5 1.5 0 0 0 4 5v9.5A1.5 1.5 0 0 0 5.5 16h2',
  maximize: 'M14.5 4h5.5v5.5M20 4l-6.5 6.5M9.5 20H4v-5.5M4 20l6.5-6.5',
  minimize: 'M4.5 14.5H9.5v5M9.5 14.5L3.5 20.5M19.5 9.5h-5v-5M14.5 9.5l6-6',
  arrowLeft: 'M19.5 12h-15M11 5.5L4.5 12l6.5 6.5',
  minus: 'M5 12h14',
  zap: 'M13 2.5L4.5 13.5H12l-1 8 8.5-11H12z',
  sparkles:
    'M12 3.5l1.6 4.4 4.4 1.6-4.4 1.6L12 15.5l-1.6-4.4L6 9.5l4.4-1.6zM18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
} as const;

/** Glyphs that read better as solid shapes. */
const FILL_ICONS = {
  dot: 'M12 9.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5z',
  moreHorizontal:
    'M5.5 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM12 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM18.5 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z',
} as const;

export type IconName = keyof typeof STROKE_ICONS | keyof typeof FILL_ICONS;

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name' | 'title'> {
  name: IconName;
  /** Accessible name. Omit for a purely decorative glyph. */
  title?: string;
  className?: string;
}

export function Icon({ name, title, className = 'h-4 w-4', ...props }: IconProps) {
  const isFilled = name in FILL_ICONS;
  const path = isFilled
    ? FILL_ICONS[name as keyof typeof FILL_ICONS]
    : STROKE_ICONS[name as keyof typeof STROKE_ICONS];

  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={isFilled ? 'currentColor' : 'none'}
      stroke={isFilled ? 'none' : 'currentColor'}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...props}
    >
      {title && <title>{title}</title>}
      <path d={path} />
      {/* The dot under an exclamation mark cannot be part of the same stroke. */}
      {name === 'alert' && <path d="M12 17h.01" strokeWidth={2.2} />}
      {name === 'info' && <path d="M12 7.8h.01" strokeWidth={2.2} />}
    </svg>
  );
}
