import type { Rgb } from '../internal/color-math.js';
import { LOOK_SLOTTED_INPUTS as STYLE_SLOTTED } from '../internal/portable-look-inputs.js';
import type { LyraThemeTokenName, LyraThemeTokens } from '../internal/theme-token-types.js';
import { styleResolvedInput, styleSingleSlot, styleSlot, styleTokenAllowed } from './before-paint.js';
import { STYLE_DEFAULTS, STYLE_DENSITY, STYLE_FOLLOW, STYLE_REFERENCE_SURFACES } from './style-model.generated.js';
import { ownershipFor } from './style-writer.js';
import { floorTokenEntries, paintAccent, parseResolvedRgb, tokenEntries, type LyraThemeAccent, type ResolvedThemeMode } from './theme-tokens.js';

/** The choices that need inline colors. */
export interface StylePaintInput {
  readonly tokens: LyraThemeTokens | null;
  readonly overrides: LyraThemeTokens | null;
  /** Painting corrects an accent that the browser cannot show. */
  accent: LyraThemeAccent;
  readonly accentName: string | null;
  readonly accentBackground: string | { readonly light?: string | null; readonly dark?: string | null } | null;
}

/** Page fallback for unresolved colors; other references come from the selected look's tuple. */
const MODE_SURFACES: Readonly<Record<ResolvedThemeMode, Rgb>> = {
  light: [255, 255, 255],
  dark: [10, 10, 10],
};

function styleFollow(name: string, value: string): boolean {
  const channel = name.match(/^--lr-theme-color-(?:success|warning|danger|neutral)-((?:fill|border|on)-(?:quiet|normal|loud))$/)?.[1];
  return Boolean(channel && value === `var(--lr-theme-color-brand-${channel})`);
}

function styleReferences(state: StylePaintInput, entries: ReadonlyMap<string, string>, mode: 'light' | 'dark', element: Element, previous?: readonly (string | undefined)[]): { colors: readonly string[]; supplied: readonly (string | undefined)[] } {
  const look = element.closest('[data-lr-look]')?.getAttribute('data-lr-look') ?? STYLE_DEFAULTS.look;
  const colors = (Object.hasOwn(STYLE_REFERENCE_SURFACES, look) ? STYLE_REFERENCE_SURFACES[look] : STYLE_REFERENCE_SURFACES['lyra'])![mode];
  // Custom accents without a token map consume only the page reference.
  const names = ['color-surface-default', 'color-surface-raised', 'color-text-normal', 'color-overlay-strong'].slice(0, entries.size ? 4 : 1).map(suffix => `--lr-theme-${suffix}`);
  const supplied = names.map(name => entries.get(name));
  const background = typeof state.accentBackground === 'string' ? state.accentBackground : state.accentBackground?.[mode];
  const style = (element as HTMLElement | SVGElement).style;
  const ownership = ownershipFor(element).properties;
  const projected = names.flatMap((name, index) => {
    const slot = styleSlot(name, mode);
    const owned = ownership.get(slot);
    const before = style.getPropertyValue(slot);
    const priority = style.getPropertyPriority(slot);
    const owns = owned && before === owned.written && !priority;
    if (supplied[index] !== undefined && previous?.[index] === supplied[index] && owns) return [];
    if (supplied[index] === undefined && !owns) return [];
    const value = supplied[index] ?? owned?.before ?? '';
    // An unsupplied input reaches here only when this runtime owns its slot.
    const nextPriority = supplied[index] === undefined ? owned!.priority : '';
    return before === value && priority === nextPriority ? [] : [{ slot, before, priority, value, nextPriority }];
  });
  // Project changed inputs and restore removed ones together before resolving cross-reference aliases.
  try {
    for (const { slot, value, nextPriority } of projected) {
      if (style.getPropertyPriority(slot)) style.removeProperty(slot);
      if (value) style.setProperty(slot, value, nextPriority);
      else style.removeProperty(slot);
    }
    const computed = element.ownerDocument.defaultView?.getComputedStyle(element);
    return { supplied, colors: names.map((name, index) => (index === 0 ? background : undefined) ?? supplied[index] ?? (computed?.getPropertyValue(styleSlot(name, mode)).trim() || colors[index]!)) };
  } finally {
    for (const { slot, before, priority } of projected) {
      if (style.getPropertyPriority(slot)) style.removeProperty(slot);
      if (before) style.setProperty(slot, before, priority);
      else style.removeProperty(slot);
    }
  }
}

const stylePaintCache = new WeakMap<Element, Map<string, { key: string; supplied: readonly (string | undefined)[]; tokens: Map<string, string>; accent: Map<string, string>; applied: LyraThemeAccent }>>();

/** The inline properties that show these choices on an element. */
export function stylePaint(state: StylePaintInput, element: Element, mode: ResolvedThemeMode | null, wholeDocument: boolean): Map<string, string> {
  const desired = new Map<string, string>();
  // Generic XML elements accept scoped attributes but have no inline CSS declaration to paint.
  if (!(element as HTMLElement | SVGElement).style) return desired;
  const tokens = { ...state.tokens, ...state.overrides };
  if (wholeDocument && mode === null) for (const [name, value] of tokenEntries(tokens, null)) desired.set(name, value);
  if (!Object.keys(tokens).length && (!state.accent || state.accentName)) {
    stylePaintCache.delete(element);
    return desired;
  }
  const resolver = element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue('--_lr-style-resolver').trim() === '1';
  let cache = stylePaintCache.get(element);
  if (!cache) { cache = new Map(); stylePaintCache.set(element, cache); }
  let applied = state.accent;
  for (const branch of ['light', 'dark'] as const) {
    const entries = tokenEntries(tokens, branch);
    const { colors: references, supplied } = styleReferences(state, entries, branch, element, cache.get(branch)?.supplied);
    const reference = references[0];
    const key = JSON.stringify([tokens, state.accent, state.accentName, references]);
    let cached = cache.get(branch);
    if (!cached || cached.key !== key) {
      const background = reference ? parseResolvedRgb(reference, MODE_SURFACES[branch], element.ownerDocument) ?? MODE_SURFACES[branch] : MODE_SURFACES[branch];
      const accent = state.accentName ? { applied: state.accent, properties: new Map<string, string>() } : paintAccent(state.accent, branch, background, element.ownerDocument);
      cached = { key, supplied, tokens: floorTokenEntries(entries, background, element.ownerDocument, references), accent: accent.properties, applied: accent.applied };
      cache.set(branch, cached);
    }
    if (branch === mode) applied = cached.applied;
    const painted = cached.tokens;
    for (const [name, value] of painted) {
      if (STYLE_SLOTTED.includes(name) && styleTokenAllowed(name, value)) {
        if (styleFollow(name, value)) {
          desired.set(`--_lr-f${branch === 'light' ? 'l' : 'd'}-${name.slice(11)}`, ' ');
          desired.set(`--_lr-o${branch === 'light' ? 'l' : 'd'}-${name.slice(11)}`, 'initial');
        } else {
          if (STYLE_DENSITY.includes(name)) desired.set(styleSlot(name, 'light'), styleSingleSlot(tokens[name as LyraThemeTokenName]) ?? value);
          else desired.set(styleSlot(name, branch), value);
          if (STYLE_FOLLOW.includes(name)) {
            desired.set(`--_lr-f${branch === 'light' ? 'l' : 'd'}-${name.slice(11)}`, 'initial');
            desired.set(`--_lr-o${branch === 'light' ? 'l' : 'd'}-${name.slice(11)}`, ' ');
          }
        }
        // An input with one slot for both modes also takes the value of the only branch a pair has.
        const token = tokens[name as LyraThemeTokenName];
        const only = mode && STYLE_DENSITY.includes(name) && typeof token === 'object' && token?.[mode] == null;
        if (wholeDocument && (branch === mode || only)) desired.set(name, resolver ? styleResolvedInput(name) : value);
      } else if (wholeDocument ? branch === mode : typeof tokens[name as LyraThemeTokenName] === 'string' && !STYLE_SLOTTED.includes(name)) desired.set(name, value);
    }
    // Named accents are stylesheet choices; only custom colors own inline ramp values.
    if (state.accent && !state.accentName) {
      for (const [name, value] of cached.accent) {
        if (name === '--lr-theme-accent') { if (branch === mode) desired.set(name, value); continue; }
        desired.set(styleSlot(name, branch, true), value);
        if (wholeDocument && branch === mode) desired.set(name, resolver ? styleResolvedInput(name) : value);
      }
    }
  }
  state.accent = applied;
  return desired;
}
