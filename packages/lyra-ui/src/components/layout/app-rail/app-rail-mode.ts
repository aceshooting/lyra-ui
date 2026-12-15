/** The rail's effective presentation. */
export type LyraAppRailMode = 'full' | 'icon-only' | 'mobile';

/** The effective mode plus the automatic breakpoint sentinel. */
export type LyraAppRailModeInput = LyraAppRailMode | 'auto';

/** The manually preferred non-mobile mode. */
export type LyraAppRailPreferredMode = Exclude<LyraAppRailMode, 'mobile'>;

/** `'full'` or `'icon-only'` as given; any other value (including `''` and `'mobile'`) is unset. */
export function normalizeAppRailPreferredMode(value: unknown): LyraAppRailPreferredMode | undefined {
  return value === 'full' || value === 'icon-only' ? value : undefined;
}

/** Resolves viewport breakpoints and the preferred non-mobile mode. An unrecognized preferred
 *  mode is ignored, so the breakpoint decides. */
export function computeAppRailMode(
  iconOnlyMatches: boolean,
  mobileMatches: boolean,
  preferredMode?: LyraAppRailPreferredMode | null,
): LyraAppRailMode {
  if (mobileMatches) return 'mobile';
  const preferred = normalizeAppRailPreferredMode(preferredMode);
  if (preferred) return preferred;
  if (iconOnlyMatches) return 'icon-only';
  return 'full';
}
