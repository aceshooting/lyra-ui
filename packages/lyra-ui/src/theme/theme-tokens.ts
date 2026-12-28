import { readCanvasRgba } from '../internal/canvas-color.js';
import { isPlainDataRecord, readOwnDataValue } from '../internal/data-descriptors.js';
import { contrastRatio, type Rgb } from '../internal/color-math.js';
import type { LyraThemeTokenName, LyraThemeTokens, LyraThemeTokenValue } from '../internal/theme-token-types.js';
import { STYLE_CONTRAST_SURFACES } from './style-model.generated.js';

// Validates `--lr-theme-*` tokens and accents, and derives contrast-safe role colors from them.

/**
 * A semantic role the runtime can derive a contrast-checked quiet/normal/loud/on-* ramp for.
 * Mirrors the five roles `--lr-color-<role>-*` already exposes in the static palette
 * (`src/internal/tokens/palette.styles.ts`): only `'brand'` also drives `--lr-theme-color-focus`.
 */
export type LyraThemeSemanticRole = 'brand' | 'success' | 'warning' | 'danger' | 'neutral';

/**
 * One semantic role's accent input: an absolute CSS color, `null` to clear that role back to the
 * palette default, or `{ light?, dark? }` to derive the role's ramp from a *different* base color
 * per resolved mode (each branch independently absolute-CSS-color-or-`null`, defaulting to `null`
 * when omitted). A bare string/`null` applies to both modes uniformly, matching every pre-16.0.0
 * per-role value unchanged.
 */
export type LyraThemeAccentValue = string | null | { readonly light?: string | null; readonly dark?: string | null };

/**
 * Absolute CSS color input for the accent ramp(s). A bare string is shorthand for
 * `{ brand: <that string> }`, matching every pre-16.0.0 caller unchanged. An object supplies a
 * `LyraThemeAccentValue` per semantic role -- only the roles present are (re)derived; omitted
 * roles keep whatever the shipped/inherited palette already provides. `null` (at either level)
 * clears that role back to the palette default.
 */
export type LyraThemeAccent =
  | string
  | null
  | { readonly [role in LyraThemeSemanticRole]?: LyraThemeAccentValue };

export type ResolvedThemeMode = 'light' | 'dark';

// The theme-token grammar. scripts/fixtures/theme-token-grammar.json is the single source of these
// constants; this is one of its two literal copies in this file (the bootstrap carries the other,
// because it must stay self-contained), and scripts/theme-token-grammar.test.mjs fails if either
// drifts. The rule is DOM-free on purpose: CSS.supports() accepts every unclosed construct, which
// then corrupts the rest of the inline style attribute when it is re-parsed.
const TOKEN_NAME_PATTERN = /^--lr-theme-[a-z0-9]+(?:-[a-z0-9]+)*$/;

const TOKEN_NAME_MAX_LENGTH = 80;

const TOKEN_RESERVED_NAME = '--lr-theme-accent';

export const TOKEN_ENTRY_MAX = 512;

export const TOKEN_SYNTHESIZED_MAX = 16;

const TOKEN_VALUE_MAX_LENGTH = 256;

const TOKEN_FORBIDDEN_PATTERN = /[\x00-\x1f\x7f\\;{}!<>@[\]`$^|~=?&:\u2028\u2029]|\/\*|\*\//;

const TOKEN_CSS_WIDE_PATTERN = /^(?:inherit|initial|revert(?:-layer)?|unset)$/i;

const TOKEN_FUNCTION_PATTERN = /([a-z0-9_-]+)\s*\(/gi;

const TOKEN_ALLOWED_FUNCTIONS = 'rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark calc min max clamp var cubic-bezier steps linear'.split(' ');

/** Every role the runtime knows how to derive a ramp for, in the order applied and cleared. */
export const SEMANTIC_ROLES: readonly LyraThemeSemanticRole[] = ['brand', 'success', 'warning', 'danger', 'neutral'];

export const RAMP_TIERS = ['quiet', 'normal', 'loud'] as const;

/**
 * Parentheses and quotes balance. DOM-free, and shared (as literal copies) by the token grammar, by
 * `normalizeColor`, and by the bootstrap. Escapes and newlines need no handling because the token
 * grammar bans the backslash and every control character, and `normalizeColor`'s probe rejects them; nothing
 * is interpreted inside a quoted string.
 */
function isBalancedCssValue(value: string): boolean {
  let depth = 0;
  let quote = '';
  for (const character of value) {
    if (quote) {
      if (character === quote) quote = '';
      continue;
    }
    if (character === '\'' || character === '"') quote = character;
    else if (character === '(') depth += 1;
    else if (character === ')' && (depth -= 1) < 0) return false;
  }
  return quote === '' && depth === 0;
}

/**
 * @internal True for a settable `--lr-theme-*` input name: the token-name pattern, at most 80
 * characters, and never the reserved `--lr-theme-accent`. Shared with the style-axis generator.
 */
export function isLyraThemeTokenName(name: unknown): name is LyraThemeTokenName {
  return typeof name === 'string'
    && name.length <= TOKEN_NAME_MAX_LENGTH
    && TOKEN_NAME_PATTERN.test(name)
    && name !== TOKEN_RESERVED_NAME;
}

/**
 * @internal The DOM-free token-value grammar: 1-256 characters after trimming, none of the
 * forbidden characters or comment delimiters, not a CSS-wide keyword, only allow-listed functions,
 * and balanced parentheses and quotes. The same grammar is used by the style-axis generator.
 */
export function isSafeLyraThemeTokenValue(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > TOKEN_VALUE_MAX_LENGTH) return false;
  if (TOKEN_FORBIDDEN_PATTERN.test(trimmed) || TOKEN_CSS_WIDE_PATTERN.test(trimmed)) return false;
  for (const match of trimmed.matchAll(TOKEN_FUNCTION_PATTERN)) {
    // The function-name capture group is mandatory, so every match carries it.
    if (!TOKEN_ALLOWED_FUNCTIONS.includes(match[1]!.toLowerCase())) return false;
  }
  return isBalancedCssValue(trimmed);
}

function normalizeTokenBranch(value: unknown): string | null {
  return isSafeLyraThemeTokenValue(value) ? value.trim() : null;
}

/**
 * Normalizes a raw token map: pure, DOM-free, and never throws (a hostile getter yields `null`).
 * Bad names and unsafe values drop their entry; a per-mode value keeps each surviving branch and
 * carries both `light` and `dark`. Returns `null` for a non-object, for 0 or more than 512 keys, and
 * when no entry survives; otherwise a frozen map whose per-mode entries are frozen too.
 */
export function normalizeTokens(raw: unknown): LyraThemeTokens | null {
  try {
    if (!isPlainDataRecord(raw)) return null;
    const names = Object.keys(raw);
    if (names.length === 0 || names.length > TOKEN_ENTRY_MAX) return null;
    const result: Record<string, LyraThemeTokenValue> = {};
    let kept = 0;
    for (const name of names) {
      if (!isLyraThemeTokenName(name)) continue;
      const value = readOwnDataValue(raw, name);
      if (typeof value === 'string') {
        const normalized = normalizeTokenBranch(value);
        if (normalized === null) continue;
        result[name] = normalized;
        kept += 1;
        continue;
      }
      if (!isPlainDataRecord(value)) continue;
      const keys = Object.keys(value);
      const hasLight = Object.prototype.hasOwnProperty.call(value, 'light');
      const hasDark = Object.prototype.hasOwnProperty.call(value, 'dark');
      if ((!hasLight && !hasDark) || keys.some((key) => key !== 'light' && key !== 'dark')) continue;
      const light = normalizeTokenBranch(readOwnDataValue(value, 'light'));
      const dark = normalizeTokenBranch(readOwnDataValue(value, 'dark'));
      if (light === null && dark === null) continue;
      result[name] = Object.freeze({ light, dark });
      kept += 1;
    }
    return kept > 0 ? Object.freeze(result) as LyraThemeTokens : null;
  } catch {
    return null;
  }
}

/**
 * @internal Structural equality for token maps: empty, `null` and `undefined` are equal, key sets
 * and values are compared, and a missing per-mode branch counts as `null`. This module uses it to
 * tell whether a style change altered the token map. It is left out of the type declarations, but
 * the published module exports it, so it stays exported.
 */
export function tokensEqual(
  left: LyraThemeTokens | null | undefined,
  right: LyraThemeTokens | null | undefined,
): boolean {
  const leftNames = left ? Object.keys(left) : [];
  const rightNames = right ? Object.keys(right) : [];
  if (leftNames.length !== rightNames.length) return false;
  if (leftNames.length === 0) return true;
  const leftMap = left as Record<string, LyraThemeTokenValue>;
  const rightMap = right as Record<string, LyraThemeTokenValue>;
  return leftNames.every((name) => {
    if (!Object.prototype.hasOwnProperty.call(rightMap, name)) return false;
    const a = leftMap[name];
    const b = rightMap[name];
    if (typeof a === 'string' || typeof b === 'string') return a === b;
    if (!a || !b) return false;
    return (a.light ?? null) === (b.light ?? null) && (a.dark ?? null) === (b.dark ?? null);
  });
}

/** Syntax-level validation shared by a bare accent string, a per-role accent value, and `surface`. */
function normalizeColor(value: unknown, owner: Document = document): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const candidate = value.trim();
  // An unclosed parenthesis or quote parses for the probe below in every engine, yet written raw
  // it corrupts the rest of the inline style attribute when that attribute is re-parsed.
  if (!isBalancedCssValue(candidate)) return null;
  // Relative and CSS-wide values cannot be converted into a deterministic semantic ramp.
  if (TOKEN_CSS_WIDE_PATTERN.test(candidate)) return null;
  if (/^(?:accentcolor|accentcolortext|activetext|buttonborder|buttonface|buttontext|canvas|canvastext|field|fieldtext|graytext|highlight|highlighttext|linktext|mark|marktext|selecteditem|selecteditemtext|visitedtext)$/i.test(candidate)) {
    return null;
  }
  if (/\bcurrentcolor\b/i.test(candidate)) return null;
  if (/\bvar\s*\(/i.test(candidate)) return null;
  if (/\blight-dark\s*\(/i.test(candidate)) return null;
  if (/\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\s*\(\s*from\b/i.test(candidate)) {
    return null;
  }
  const probe = owner.createElementNS('http://www.w3.org/1999/xhtml', 'span');
  probe.style.color = candidate;
  return probe.style.color ? candidate : null;
}

/**
 * Normalizes one role's accent input (`normalizeAccent`'s per-role element): a bare color string,
 * `null`, or a `{ light?, dark? }` per-mode map. A per-mode map with both branches unresolvable
 * (missing key, malformed color) collapses to `null` -- same "nothing to offer" meaning as a bare
 * `null`, so callers never need to distinguish an empty per-mode object from an absent role.
 */
export function normalizeAccentValue(value: LyraThemeAccentValue, owner: Document = document): LyraThemeAccentValue {
  if (typeof value === 'string' || value === null) return normalizeColor(value, owner);
  const light = normalizeColor(value.light, owner);
  const dark = normalizeColor(value.dark, owner);
  return light || dark ? Object.freeze({ light, dark }) : null;
}

/**
 * Normalizes a whole `accent` field against the document: a bare color string, a per-role
 * accent-value map, or `null`. Its input is style state, which `styleAccent()` has already reduced
 * to a color string, `null`, or a map holding at least one semantic role whose value is a color
 * string, `null`, or a `{ light, dark }` pair.
 */
export function normalizeAccent(value: LyraThemeAccent, owner: Document = document): LyraThemeAccent {
  if (typeof value === 'string') return normalizeColor(value, owner);
  if (value === null) return null;
  const result: Partial<Record<LyraThemeSemanticRole, LyraThemeAccentValue>> = {};
  for (const role of SEMANTIC_ROLES) {
    if (role in value) result[role] = normalizeAccentValue(value[role]!, owner);
  }
  return result;
}

/** Resolves one role's (possibly per-mode) accent value to the concrete color for `mode`. */
function resolveAccentValueForMode(value: NonNullable<LyraThemeAccentValue>, mode: ResolvedThemeMode): string | null {
  if (typeof value === 'string') return value;
  return value[mode] ?? null;
}

/** Structural equality for one role's `LyraThemeAccentValue`. */
function accentValueEqual(left: LyraThemeAccentValue, right: LyraThemeAccentValue): boolean {
  if (left === right) return true;
  if (typeof left === 'string' || typeof right === 'string' || left === null || right === null) return false;
  return (left['light'] ?? null) === (right['light'] ?? null) && (left['dark'] ?? null) === (right['dark'] ?? null);
}

/**
 * @internal Structural equality for `LyraThemeAccent`, since the object form is rebuilt on every
 * apply. This module uses it to tell a changed accent from a rebuilt object with the same roles and
 * colors. It is left out of the type declarations, but the published module exports it, so it stays
 * exported.
 */
export function accentsEqual(left: LyraThemeAccent, right: LyraThemeAccent): boolean {
  if (left === right) return true;
  if (typeof left === 'string' || typeof right === 'string' || left === null || right === null) return false;
  const leftKeys = Object.keys(left) as LyraThemeSemanticRole[];
  const rightKeys = Object.keys(right) as LyraThemeSemanticRole[];
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((role) => Object.hasOwn(right, role) &&
    accentValueEqual(left[role] as LyraThemeAccentValue, right[role] as LyraThemeAccentValue));
}

export function parseResolvedRgb(value: string, background: Rgb, owner: Document = document): Rgb | null {
  if (!normalizeColor(value, owner)) return null;
  const color = readCanvasRgba(owner, value);
  if (!color) return null;
  const alpha = color[3];
  return [
    Math.round(color[0] * alpha + background[0] * (1 - alpha)),
    Math.round(color[1] * alpha + background[1] * (1 - alpha)),
    Math.round(color[2] * alpha + background[2] * (1 - alpha)),
  ];
}

function hexRgb(color: string): Rgb {
  return [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
}

function mixRgb(base: Rgb, color: Rgb, colorWeight: number): Rgb {
  return [
    Math.round(base[0] * (1 - colorWeight) + color[0] * colorWeight),
    Math.round(base[1] * (1 - colorWeight) + color[1] * colorWeight),
    Math.round(base[2] * (1 - colorWeight) + color[2] * colorWeight),
  ];
}

function serializeRgb(color: Rgb): string {
  return `rgb(${color.join(' ')})`;
}

function contrastForeground(fill: Rgb): Rgb {
  const black: Rgb = [0, 0, 0];
  const white: Rgb = [255, 255, 255];
  return contrastRatio(fill, black) >= contrastRatio(fill, white) ? black : white;
}

/**
 * Returns `color` itself when it clears `minimum` against both `background` and `alsoAgainst`;
 * otherwise mixes it toward black or white (chosen from `background`) in tenths until a step clears
 * both, falling back to that target.
 */
function ensureSurfaceContrast(color: Rgb, background: Rgb, minimum = 3, alsoAgainst: Rgb = background, references: readonly Rgb[] = []): Rgb {
  const passes = (candidate: Rgb): boolean =>
    contrastRatio(candidate, background) >= minimum && contrastRatio(candidate, alsoAgainst) >= minimum && references.every(reference => contrastRatio(candidate, reference) >= minimum);
  if (passes(color)) return color;
  const black: Rgb = [0, 0, 0];
  const white: Rgb = [255, 255, 255];
  const target = contrastRatio(background, black) >= contrastRatio(background, white) ? black : white;
  for (let step = 1; step <= 10; step += 1) {
    const candidate = mixRgb(color, target, step / 10);
    if (passes(candidate)) return candidate;
  }
  return target;
}

/**
 * Derives one role's contrast-checked quiet/normal/loud fill/border/on-* ramp (plus, for
 * `'brand'` only, the focus token) against a resolved mix base. Returns `null` when `base` cannot
 * be resolved to a concrete color at all (malformed syntax already filtered by `normalizeColor`,
 * or a canvas failure at paint time).
 */
function createRoleRamp(
  role: LyraThemeSemanticRole,
  base: string,
  mode: ResolvedThemeMode,
  background: Rgb,
  owner: Document = document,
): Record<string, string> | null {
  const references = STYLE_CONTRAST_SURFACES[mode].map(hexRgb);
  const resolved = parseResolvedRgb(base, background, owner);
  if (!resolved) return null;
  const quiet = mixRgb(background, resolved, mode === 'dark' ? 0.24 : 0.14);
  const normal = mixRgb(background, resolved, mode === 'dark' ? 0.62 : 0.55);
  const loud = ensureSurfaceContrast(resolved, background, 4.5, quiet, references);
  const borderTarget: Rgb = mode === 'dark' ? [255, 255, 255] : [0, 0, 0];
  const borderQuiet = mixRgb(background, resolved, mode === 'dark' ? 0.46 : 0.38);
  const borderNormal = ensureSurfaceContrast(
    mixRgb(background, resolved, mode === 'dark' ? 0.78 : 0.72),
    background, 3, background, references,
  );
  const borderLoud = ensureSurfaceContrast(mixRgb(loud, borderTarget, 0.2), background, 3, background, references);
  const prefix = `--lr-theme-color-${role}`;
  const ramp: Record<string, string> = {
    [`${prefix}-fill-quiet`]: serializeRgb(quiet),
    [`${prefix}-fill-normal`]: serializeRgb(normal),
    [`${prefix}-fill-loud`]: serializeRgb(loud),
    [`${prefix}-border-quiet`]: serializeRgb(borderQuiet),
    [`${prefix}-border-normal`]: serializeRgb(borderNormal),
    [`${prefix}-border-loud`]: serializeRgb(borderLoud),
    [`${prefix}-on-quiet`]: serializeRgb(contrastForeground(quiet)),
    [`${prefix}-on-normal`]: serializeRgb(contrastForeground(normal)),
    [`${prefix}-on-loud`]: serializeRgb(contrastForeground(loud)),
  };
  if (role === 'brand') ramp['--lr-theme-color-focus'] = serializeRgb(ensureSurfaceContrast(resolved, background, 3, background, references));
  return ramp;
}

/**
 * Derives whichever roles `accent` supplies against the resolved mix base `background`, without
 * touching the document. Returns the accent value actually applied -- `null` when nothing could be
 * resolved, a bare string when the single brand ramp applied, or an object of only the roles that
 * resolved (or, for a `{ light, dark }` role value, still carry an unpainted branch for the other
 * mode), so callers can tell a total failure apart from what was requested and so a later mode
 * change can still resolve a branch that the active mode did not paint -- plus the ramp properties
 * and `--lr-theme-accent` to write. The caller paints each resolved mode branch separately.
 */
export function paintAccent(
  accent: LyraThemeAccent,
  mode: ResolvedThemeMode,
  background: Rgb,
  owner: Document = document,
): { applied: LyraThemeAccent; properties: Map<string, string> } {
  const properties = new Map<string, string>();
  if (!accent) return { applied: null, properties };
  if (typeof accent === 'string') {
    const ramp = createRoleRamp('brand', accent, mode, background, owner);
    if (!ramp) return { applied: null, properties };
    properties.set('--lr-theme-accent', accent);
    for (const [property, value] of Object.entries(ramp)) properties.set(property, value);
    return { applied: accent, properties };
  }
  const applied: Partial<Record<LyraThemeSemanticRole, LyraThemeAccentValue>> = {};
  let appliedBrandColor: string | null = null;
  for (const role of SEMANTIC_ROLES) {
    const value = accent[role];
    if (!value) continue;
    const isPerMode = typeof value !== 'string';
    const base = resolveAccentValueForMode(value, mode);
    let painted = false;
    if (base) {
      const ramp = createRoleRamp(role, base, mode, background, owner);
      if (ramp) {
        for (const [property, propertyValue] of Object.entries(ramp)) properties.set(property, propertyValue);
        painted = true;
        if (role === 'brand') appliedBrandColor = base;
      }
    }
    // A bare string that failed to paint (rare canvas failure) drops from `applied`; a `{ light, dark }` value is retained regardless of whether the active
    // mode's own branch painted, so the *other* mode's branch survives a later mode change/flip
    // instead of being silently dropped from persisted/reported state.
    if (painted || isPerMode) applied[role] = value;
  }
  if (appliedBrandColor) properties.set('--lr-theme-accent', appliedBrandColor);
  return { applied: Object.keys(applied).length > 0 ? applied : null, properties };
}

/** The values a token map writes for `mode`: every bare value, plus that mode's non-null branches. */
export function tokenEntries(tokens: LyraThemeTokens, mode: ResolvedThemeMode | null): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [name, value] of Object.entries(tokens) as [string, LyraThemeTokenValue][]) {
    if (typeof value === 'string') entries.set(name, value);
    else if (mode) {
      const branch = value[mode];
      if (branch) entries.set(name, branch);
    }
  }
  return entries;
}

/** A token value resolved to painted RGB over `background`, or `null` when it cannot be. */
function resolveTokenColor(value: string | undefined, background: Rgb | null, owner: Document): Rgb | null {
  if (value === undefined || !background || !normalizeColor(value, owner)) return null;
  return parseResolvedRgb(value, background, owner);
}

/**
 * Applies the contrast floor to a token map's entries for a resolved mode. Returns the map to
 * paint: repaired values serialized as `rgb(r g b)`, passing and unchecked values verbatim, plus
 * any synthesized on-* partner. A value (or a reference) that does not resolve is written verbatim
 * and synthesizes nothing -- including every value when the canvas is unavailable.
 */
export function floorTokenEntries(
  entries: ReadonlyMap<string, string>,
  surface: Rgb,
  owner: Document,
  references: readonly string[],
): Map<string, string> {
  if (!entries.size) return new Map();
  const resolveColor = (value: string | undefined, background: Rgb | null): Rgb | null => resolveTokenColor(value, background, owner);
  const painted = new Map(entries);
  const prefix = '--lr-theme-';
  const raised = resolveColor(entries.get(`${prefix}color-surface-raised`) ?? references[1], surface);
  const floor = (name: string, over: Rgb | null, against: Rgb | null, minimum: number, alsoAgainst?: Rgb | null): void => {
    const value = painted.get(name);
    if (value === undefined || !against || alsoAgainst === null) return;
    const color = resolveColor(value, over);
    if (!color) return;
    const repaired = ensureSurfaceContrast(color, against, minimum, alsoAgainst ?? against);
    if (repaired !== color) painted.set(name, serializeRgb(repaired));
  };

  // Row 1: body and quiet text against the page and the raised surface.
  floor(`${prefix}color-text-normal`, surface, surface, 4.5, raised);
  floor(`${prefix}color-text-quiet`, surface, surface, 4.5, raised);
  const text = entries.has(`${prefix}color-text-normal`)
    ? resolveColor(painted.get(`${prefix}color-text-normal`), surface)
    : resolveColor(references[2], surface);

  // Row 2: each on-* against its own fill, synthesized when the map carries only the fill.
  const pairForeground = (onName: string, fill: Rgb | null): void => {
    if (!fill) return;
    const on = painted.get(onName);
    if (on === undefined) {
      painted.set(onName, serializeRgb(contrastForeground(fill)));
      return;
    }
    const color = resolveColor(on, fill);
    if (color && contrastRatio(color, fill) < 4.5) painted.set(onName, serializeRgb(contrastForeground(fill)));
  };
  for (const role of SEMANTIC_ROLES) {
    for (const tier of RAMP_TIERS) {
      const fillName = `${prefix}color-${role}-fill-${tier}`;
      if (!entries.has(fillName)) continue;
      pairForeground(`${prefix}color-${role}-on-${tier}`, resolveColor(entries.get(fillName), surface));
    }
  }

  // Row 3: the strong scrim's foreground, synthesized when the map carries only the scrim.
  const overlayName = `${prefix}color-overlay-strong`;
  const overlay = entries.has(overlayName)
    ? resolveColor(entries.get(overlayName), surface)
    : resolveColor(references[3], surface);
  // With no scrim in the map, pairForeground only checks an on-strong-overlay that is present.
  if (entries.has(overlayName) || entries.has(`${prefix}color-on-strong-overlay`)) {
    pairForeground(`${prefix}color-on-strong-overlay`, overlay);
  }

  // Rows 4-7: boundaries, chart series and terminal colours.
  for (const name of entries.keys()) {
    if (/^--lr-theme-color-(?:(?:brand|success|warning|danger|neutral)-border-(?:normal|loud)|surface-border|border-strong|focus|chart-\d+)$/.test(name)) floor(name, surface, surface, 3);
    else if (/^--lr-theme-terminal-color-[a-z0-9-]+$/.test(name)) floor(name, raised, raised, 4.5);
    else if (/^--lr-theme-terminal-bg-[a-z0-9-]+$/.test(name)) floor(name, raised, text, 4.5);
  }

  return painted;
}
