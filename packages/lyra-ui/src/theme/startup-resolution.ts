import type { LyraThemeTokens, LyraThemeTokenValue } from '../internal/theme-token-types.js';

/** @internal Pure saved-field resolution; serialized unchanged into the self-contained prepaint script. */
export function resolveStyleStartup(
  saved: unknown,
  defaults: { readonly look: string; readonly surface: string; readonly density: string; readonly mode: string; readonly accent: string; readonly surfaceOpacity: number },
  normalizeMap: (value: unknown) => LyraThemeTokens | null,
  color: (value: unknown) => string | undefined,
  allowed: (name: string, value: LyraThemeTokenValue) => boolean,
  gemstones: Readonly<Record<string, string>>,
  hostDefaults?: unknown,
  options?: Readonly<Record<string, readonly unknown[]>>,
): Record<string, unknown> {
  const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
  const field = (value: unknown, name: string): unknown => {
    if (!object(value)) return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(value, name);
    return descriptor && 'value' in descriptor ? descriptor.value : undefined;
  };
  const id = (value: unknown): value is string => typeof value === 'string' && value.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
  const map = (value: unknown): LyraThemeTokens | null => {
    const result = normalizeMap(value);
    return result && Object.keys(result).length ? result : null;
  };
  const pair = (value: unknown): unknown => {
    if (value === null) return null;
    if (typeof value === 'string') return color(value);
    if (!object(value)) return undefined;
    const result: Record<string, string | null> = {};
    for (const branch of ['light', 'dark']) {
      const input = field(value, branch);
      const normalized = input === null ? null : color(input);
      if (normalized !== undefined) result[branch] = normalized;
    }
    return Object.keys(result).length ? { light: result['light'] ?? null, dark: result['dark'] ?? null } : undefined;
  };
  const accent = (value: unknown): unknown => {
    if (value === null || typeof value === 'string') return pair(value);
    if (!object(value)) return undefined;
    const result: Record<string, unknown> = {};
    for (const role of ['brand', 'success', 'warning', 'danger', 'neutral']) {
      const normalized = pair(field(value, role));
      if (normalized !== undefined) result[role] = normalized;
    }
    return Object.keys(result).length ? result : undefined;
  };
  const result: Record<string, unknown> = {
    version: 2, look: defaults.look, treatment: defaults.surface, density: defaults.density,
    mode: defaults.mode, accent: gemstones[defaults.accent], accentName: defaults.accent, surface: null,
    surfaceOpacity: defaults.surfaceOpacity,
  };

  const apply = (saved: unknown, profile = false): void => {
    // v1 records (written by the retired theme API, with or without version: 1) migrate; later versions are unknown.
    const version = profile ? 2 : field(saved, 'version');
    if (!object(saved) || (version !== undefined && version !== 1 && version !== 2)) return;
    for (const [key, values] of Object.entries(options ?? {})) {
      const value = field(saved, key);
      if (values.includes(value)) result[key] = value;
    }
    const look = field(saved, 'look');
    const savedLook = profile && object(look) ? field(look, 'id') : look;
    const tokens = map(field(profile ? look : saved, 'tokens'));
    if (id(savedLook) || tokens) {
      result['look'] = id(savedLook) ? savedLook : 'custom';
      if (tokens) result['tokens'] = tokens;
      else delete result['tokens'];
    }
    for (const [key, values] of [
      ['treatment', ['solid', 'glass']], ['density', ['comfortable', 'compact', 'touch']], ['mode', ['light', 'dark', 'system', 'auto', 'unset']],
    ] as const) {
      const value = field(saved, profile && key === 'treatment' ? 'surface' : key);
      if (typeof value === 'string' && (values as readonly string[]).includes(value)) result[key] = value === 'auto' ? 'system' : value;
    }
    const savedName = field(saved, profile ? 'accent' : 'accentName');
    const savedAccent = accent(field(saved, 'accent'));
    if (version === 2 && typeof savedName === 'string' && Object.hasOwn(gemstones, savedName)) {
      result['accentName'] = savedName;
      result['accent'] = gemstones[savedName];
    } else if (savedAccent !== undefined) {
      delete result['accentName'];
      result['accent'] = savedAccent;
    }
    // A finite Glass opacity clamps to 0-1; an invalid field keeps the preceding default.
    const opacity = field(saved, 'surfaceOpacity');
    if (typeof opacity === 'number' && Number.isFinite(opacity)) result['surfaceOpacity'] = Math.min(1, Math.max(0, opacity));
    if (profile) return;
    const background = pair(field(saved, 'surface'));
    if (background !== undefined) result['surface'] = background;
    const overrides = Object.entries(map(field(saved, 'overrides')) ?? {}).filter(([name, input]) => allowed(name, input));
    if (overrides.length) result['overrides'] = Object.fromEntries(overrides);
  };
  if (hostDefaults) apply(hostDefaults, true);
  apply(saved);
  return result;
}
