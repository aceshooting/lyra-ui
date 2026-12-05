import { REFRESH_ICON_PATH, SEARCH_ICON_PATH } from './icon-paths.js';

/** Path data of every glyph in `<lr-icon>`'s default library, keyed by `name`. */
export const BUILTIN_ICON_PATHS: Readonly<Record<string, string>> = {
  add: 'M12 5v14M5 12h14',
  check: 'm5 13 4 4L19 7',
  close: 'm6 6 12 12M18 6 6 18',
  refresh: REFRESH_ICON_PATH,
  search: SEARCH_ICON_PATH,
  menu: 'M4 6h16M4 12h16M4 18h16',
  'chevron-left': 'm15 18-6-6 6-6',
  'chevron-right': 'm9 18 6-6-6-6',
  'chevron-down': 'm6 9 6 6 6-6',
  expand: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  collapse: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  'external-link': 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  calendar: 'M6 4v3M18 4v3M4 10h16M5 6h14a1 1 0 0 1 1 1v13H4V7a1 1 0 0 1 1-1Z',
  command: 'M6 6h4v4H6zM14 6h4v4h-4zM6 14h4v4H6zM14 14h4v4h-4z',
  trash: 'M4 6.5h16M10 10.5v6M14 10.5v6M6 6.5l1 14h10l1-14M9 6.5V3.5h6v3',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4',
  moon: 'M19.68 14.82A8 8 0 1 1 9.18 4.32a6.5 6.5 0 0 0 10.5 10.5Z',
  monitor: 'M4 4h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM8 20h8m-4-5v5',
  gem: 'M7 4h10l4 5-9 11L3 9ZM3 9h18M9.5 4 8 9l4 11 4-11-1.5-5',
  'sliders-horizontal': 'M4 7h8m4 0h4M4 17h4m4 0h8M14 4.5v5M10 14.5v5',
  palette: 'M12 3a9 9 0 0 0 0 18h1.5a1.5 1.5 0 0 0 1.1-2.5 1.5 1.5 0 0 1 1.1-2.5H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10ZM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01M17 11h.01',
};

/** Whether `name` is a glyph of the default library (a registered library may resolve more). */
export const isBuiltInIconName = (name: string): boolean => Object.hasOwn(BUILTIN_ICON_PATHS, name);

/** Built-in glyphs that mirror themselves under right-to-left unless `flip` is set; `icon.styles.ts` derives its rule from this list. */
export const RTL_MIRRORED_BUILTIN_ICONS: readonly string[] = ['external-link'];
