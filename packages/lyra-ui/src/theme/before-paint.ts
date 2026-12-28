import { LOOK_SLOTTED_INPUTS as STYLE_SLOTTED } from '../internal/portable-look-inputs.js';
import type { LyraThemeTokens, LyraThemeTokenValue } from '../internal/theme-token-types.js';
import { readStyleOwnership, type StyleOwnership } from './style-ownership.js';
import { resolveStyleStartup } from './startup-resolution.js';
import { STYLE_DEFAULTS, STYLE_DENSITY, STYLE_FOLLOW, STYLE_REFERENCE_SURFACES, STYLE_CONTRAST_SURFACES, STYLE_GEMSTONES } from './style-model.generated.js';
import { OPTION_VALUES, type LyraSurface, type LyraMode } from './style-options.js';
import { type LyraThemeSemanticRole, type LyraThemeAccent, SEMANTIC_ROLES, RAMP_TIERS } from './theme-tokens.js';

// The functions serialized into the pre-paint script. Each serialized body is self-contained: it receives
// everything it needs as arguments and never reads this module's imports or constants.

const RAMP_CHANNELS = ['fill', 'border', 'on'] as const;

function roleRampProperties(role: LyraThemeSemanticRole): string[] {
  const properties: string[] = [];
  for (const channel of RAMP_CHANNELS) {
    for (const tier of RAMP_TIERS) properties.push(`--lr-theme-color-${role}-${channel}-${tier}`);
  }
  return properties;
}

/** Every custom property any role's ramp can write, plus the brand-only focus token. */
export const ALL_RAMP_PROPERTIES: readonly string[] = [
  ...SEMANTIC_ROLES.flatMap(roleRampProperties),
  '--lr-theme-color-focus',
];

/**
 * Self-contained token normalization and contrast paint, serialized into the pre-paint adapter.
 * The adapter owns storage and document writes; this factory shares validation and returns paint maps.
 * Its token grammar and color pipeline mirror the runtime without importing module state.
 */
export function applyStoredThemeBeforePaint() {
  const roles = ['brand', 'success', 'warning', 'danger', 'neutral'] as const;
  const tiers = ['quiet', 'normal', 'loud'];

  // Literal copy of the token-map grammar (scripts/fixtures/theme-token-grammar.json is the single
  // source; scripts/theme-token-grammar.test.mjs keeps this copy identical to it).
  const tokenNamePattern = /^--lr-theme-[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const tokenNameMaxLength = 80;
  const tokenReservedName = '--lr-theme-accent';
  const tokenEntryMax = 512;
  const tokenValueMaxLength = 256;
  const tokenForbiddenPattern = /[\x00-\x1f\x7f\\;{}!<>@[\]`$^|~=?&:\u2028\u2029]|\/\*|\*\//;
  const tokenCssWidePattern = /^(?:inherit|initial|revert(?:-layer)?|unset)$/i;
  const tokenFunctionPattern = /([a-z0-9_-]+)\s*\(/gi;
  const tokenAllowedFunctions = 'rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark calc min max clamp var cubic-bezier steps linear'.split(' ');
  const modeSurfaces = {
    light: [255, 255, 255],
    dark: [10, 10, 10],
  };

  const isBalanced = (value: string): boolean => {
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
  };
  const isTokenName = (name: unknown): name is string =>
    typeof name === 'string'
      && name.length <= tokenNameMaxLength
      && tokenNamePattern.test(name)
      && name !== tokenReservedName;
  const safeTokenValue = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > tokenValueMaxLength) return null;
    if (tokenForbiddenPattern.test(trimmed) || tokenCssWidePattern.test(trimmed)) return null;
    for (const match of trimmed.matchAll(tokenFunctionPattern)) {
      if (!tokenAllowedFunctions.includes(match[1]!.toLowerCase())) return null;
    }
    return isBalanced(trimmed) ? trimmed : null;
  };
  const isPlain = (value: unknown): value is Record<string, unknown> => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value) as unknown;
    return prototype === Object.prototype || prototype === null;
  };

  const normalizeMap = (rawTokens: unknown): LyraThemeTokens => {
    const normalizedTokens: Record<string, LyraThemeTokenValue> = {};
    try {
      if (!isPlain(rawTokens)) return normalizedTokens as LyraThemeTokens;
      const names = Object.keys(rawTokens);
      if (names.length <= tokenEntryMax) {
        for (const name of names) {
          if (!isTokenName(name)) continue;
          const value = rawTokens[name];
          if (typeof value === 'string') {
            const normalized = safeTokenValue(value);
            if (normalized !== null) normalizedTokens[name] = normalized;
            continue;
          }
          if (!isPlain(value)) continue;
          const hasLight = Object.hasOwn(value, 'light');
          const hasDark = Object.hasOwn(value, 'dark');
          if ((!hasLight && !hasDark) || Object.keys(value).some((key) => key !== 'light' && key !== 'dark')) continue;
          const light = safeTokenValue(value['light']);
          const dark = safeTokenValue(value['dark']);
          if (light !== null || dark !== null) normalizedTokens[name] = { light, dark };
        }
      }
    } catch { /* An invalid map contributes no entries. */ }
    return normalizedTokens as LyraThemeTokens;
  };
  const normalizeColor = (raw: unknown): string | undefined => {
    const value = safeTokenValue(raw);
    if (!value || /\b(?:var|light-dark)\s*\(|\b(?:currentcolor|from)\b/i.test(value)
      || /^(?:accentcolor|accentcolortext|activetext|buttonborder|buttonface|buttontext|canvas|canvastext|field|fieldtext|graytext|highlight|highlighttext|linktext|mark|marktext|selecteditem|selecteditemtext|visitedtext)$/i.test(value)) return undefined;
    return CSS.supports('color', value) ? value : undefined;
  };
  // Private boundary: the adapter supplies only token maps and accents validated by resolveStartup.
  const paint = (
    tokens: LyraThemeTokens,
    resolvedMode: 'light' | 'dark',
    referenceSurface: unknown,
    accent: LyraThemeAccent,
    references: readonly number[][],
    colors: readonly string[],
  ): Map<string, string> => {
    const entries = new Map<string, string>();
    for (const [name, value] of Object.entries(tokens)) {
      const branch = typeof value === 'string' ? value : value[resolvedMode];
      if (branch) entries.set(name, branch);
    }

    const accentInput: Exclude<LyraThemeAccent, string> = typeof accent === 'string' ? { brand: accent } : accent;
    const accentRoles: Partial<Record<LyraThemeSemanticRole, string>> = {};
    for (const role of roles) {
      const value = accentInput?.[role];
      const color = typeof value === 'string' ? value : value?.[resolvedMode];
      if (color) accentRoles[role] = color;
    }

    let context: CanvasRenderingContext2D | null = null;
    if (entries.size > 0 || Object.keys(accentRoles).length > 0) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        context = canvas.getContext('2d', { willReadFrequently: true });
      } catch {
        context = null;
      }
    }

    const paintRgb = (value: string, background: number[]): number[] | null => {
      const ctx = context;
      if (!ctx) return null;
      try {
        const [a, b] = ['#010203', '#040506'].map((base) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = base;
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          return ctx.getImageData(0, 0, 1, 1).data;
        }) as [Uint8ClampedArray, Uint8ClampedArray];
        if (a.some((channel, index) => channel !== b[index])) return null;
        const alpha = a[3]! / 255;
        return [0, 1, 2].map((index) =>
          Math.round(a[index]! * alpha + background[index]! * (1 - alpha)));
      } catch {
        return null;
      }
    };
    // Private RGB producers and their blends always retain exactly three channels.
    const mix = (base: number[], foreground: number[], weight: number) =>
      base.map((channel, index) =>
        Math.round(channel * (1 - weight) + foreground[index]! * weight));
    // Serialized into the pre-paint adapter, so it cannot reference module imports.
    const luminance = (rgb: number[]) => {
      const linear = rgb.map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return linear[0]! * 0.2126
        + linear[1]! * 0.7152
        + linear[2]! * 0.0722;
    };
    const contrast = (left: number[], right: number[]) => {
      const a = luminance(left);
      const b = luminance(right);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const black = [0, 0, 0];
    const white = [255, 255, 255];
    const on = (fill: number[]) => contrast(fill, black) >= contrast(fill, white) ? black : white;
    const ensureContrast = (value: number[], background: number[], minimum = 3, alsoAgainst = background) => {
      const passes = (candidate: number[]) =>
        contrast(candidate, background) >= minimum && contrast(candidate, alsoAgainst) >= minimum && references.every(reference => contrast(candidate, reference) >= minimum);
      if (passes(value)) return value;
      const target = on(background);
      for (let step = 1; step <= 10; step += 1) {
        const candidate = mix(value, target, step / 10);
        if (passes(candidate)) return candidate;
      }
      return target;
    };
    const rgb = (value: number[]) => `rgb(${value.join(' ')})`;

    const defaultSurface = modeSurfaces[resolvedMode];
    const surface = normalizeColor(referenceSurface) ?? normalizeColor(entries.get('--lr-theme-color-surface-default'));
    const background = (surface && paintRgb(surface, defaultSurface)) || defaultSurface;

    // The contrast floor, row for row the runtime's: an unresolved value or reference is written
    // verbatim and synthesizes nothing.
    const painted = new Map(entries);
    const prefix = '--lr-theme-';
    const resolveToken = (value: string | undefined, over: number[] | null): number[] | null =>
      value !== undefined && over && normalizeColor(value) ? paintRgb(value, over) : null;
    const raisedName = `${prefix}color-surface-raised`;
    const raised = resolveToken(entries.get(raisedName) ?? colors[1], background);
    const floor = (
      name: string,
      over: number[] | null,
      against: number[] | null,
      minimum: number,
      alsoAgainst?: number[] | null,
    ): void => {
      const value = painted.get(name);
      if (value === undefined || !against || alsoAgainst === null) return;
      const color = resolveToken(value, over);
      if (!color) return;
      const repaired = ensureContrast(color, against, minimum, alsoAgainst ?? against);
      if (repaired !== color) painted.set(name, rgb(repaired));
    };
    floor(`${prefix}color-text-normal`, background, background, 4.5, raised);
    floor(`${prefix}color-text-quiet`, background, background, 4.5, raised);
    const text = entries.has(`${prefix}color-text-normal`)
      ? resolveToken(painted.get(`${prefix}color-text-normal`), background)
      : resolveToken(colors[2], background);
    const pairForeground = (onName: string, fill: number[] | null): void => {
      if (!fill) return;
      const onValue = painted.get(onName);
      const color = onValue === undefined ? null : resolveToken(onValue, fill);
      if (onValue === undefined || (color && contrast(color, fill) < 4.5)) painted.set(onName, rgb(on(fill)));
    };
    for (const role of roles) {
      for (const tier of tiers) {
        const fillName = `${prefix}color-${role}-fill-${tier}`;
        if (!entries.has(fillName)) continue;
        pairForeground(`${prefix}color-${role}-on-${tier}`, resolveToken(entries.get(fillName), background));
      }
    }
    const overlayName = `${prefix}color-overlay-strong`;
    if (entries.has(overlayName) || entries.has(`${prefix}color-on-strong-overlay`)) {
      pairForeground(`${prefix}color-on-strong-overlay`, entries.has(overlayName)
        ? resolveToken(entries.get(overlayName), background)
        : resolveToken(colors[3], background));
    }
    // Repair only supplied boundary tokens; absent tokens remain the stylesheet's responsibility.
    for (const name of entries.keys()) {
      if (/^--lr-theme-color-(?:(?:brand|success|warning|danger|neutral)-border-(?:normal|loud)|surface-border|border-strong|focus|chart-\d+)$/.test(name)) floor(name, background, background, 3);
      else if (/^--lr-theme-terminal-color-[a-z0-9-]+$/.test(name)) floor(name, raised, raised, 4.5);
      else if (/^--lr-theme-terminal-bg-[a-z0-9-]+$/.test(name)) floor(name, raised, text, 4.5);
    }

    if (!context) return painted;

    let appliedBrand: string | null = null;
    for (const role of roles) {
      const base = accentRoles[role];
      if (!base) continue;
      const color = paintRgb(base, background);
      if (!color) continue;
      const quiet = mix(background, color, resolvedMode === 'dark' ? 0.24 : 0.14);
      const normal = mix(background, color, resolvedMode === 'dark' ? 0.62 : 0.55);
      const loud = ensureContrast(color, background, 4.5, quiet);
      const borderTarget = resolvedMode === 'dark' ? white : black;
      const borderQuiet = mix(background, color, resolvedMode === 'dark' ? 0.46 : 0.38);
      const borderNormal = ensureContrast(
        mix(background, color, resolvedMode === 'dark' ? 0.78 : 0.72),
        background,
      );
      const borderLoud = ensureContrast(mix(loud, borderTarget, 0.2), background);
      const prefix = `--lr-theme-color-${role}`;
      painted.set(`${prefix}-fill-quiet`, rgb(quiet));
      painted.set(`${prefix}-fill-normal`, rgb(normal));
      painted.set(`${prefix}-fill-loud`, rgb(loud));
      painted.set(`${prefix}-border-quiet`, rgb(borderQuiet));
      painted.set(`${prefix}-border-normal`, rgb(borderNormal));
      painted.set(`${prefix}-border-loud`, rgb(borderLoud));
      painted.set(`${prefix}-on-quiet`, rgb(on(quiet)));
      painted.set(`${prefix}-on-normal`, rgb(on(normal)));
      painted.set(`${prefix}-on-loud`, rgb(on(loud)));
      if (role === 'brand') {
        painted.set('--lr-theme-color-focus', rgb(ensureContrast(color, background)));
        appliedBrand = base;
      }
    }
    if (appliedBrand) painted.set('--lr-theme-accent', appliedBrand);
    return painted;
  };
  return [normalizeMap, normalizeColor, paint] as const;
}

/** Material opt-outs for granular components before a document stylesheet is available. */
export function styleMaterial(desired: Map<string, string>, surface: LyraSurface): void {
  const glass = surface === 'glass';
  for (const [name, value] of Object.entries({
    enabled: glass ? '1' : '0', content: glass ? '\'\'' : 'none', isolation: glass ? 'isolate' : 'auto',
    'root-filter': glass ? 'initial' : 'none',
    'child-filter': glass ? 'none' : 'initial', 'child-opacity': glass ? '1' : '0',
  })) desired.set(`--_lr-surface-${name}`, value);
  desired.set('--_lr-glass-blocker', glass ? 'initial' : 'none');
  if (!glass) {
    desired.set('--_lr-glass-parent-opacity', '0');
    desired.set('--_lr-next-glass-opacity', '0');
  }
}

/** Self-contained so the classic script and module decode the same record. */
export function readStyleCookie(k: string): string | null {
  const p = encodeURIComponent(k) + '=';
  for (const e of document.cookie.split(';')) {
    const c = e.trimStart();
    if (c.startsWith(p)) return decodeURIComponent(c.slice(p.length));
  }
  return null;
}

/** The serialized style model the pre-paint script receives. */
export type BeforePaintModel = { cookie?: boolean; restore: string; options: typeof OPTION_VALUES; hostDefaults?: unknown; defaults: typeof STYLE_STARTUP_DEFAULTS; inputs: string; surfaces: typeof STYLE_REFERENCE_SURFACES; contrast: typeof STYLE_CONTRAST_SURFACES; accent: typeof STYLE_GEMSTONES };

/** Self-contained v2 adapter around the shared pre-paint contrast pipeline. */
export function applyStoredStyleBeforePaint(
  defaultStorageKey: string,
  defaultModeAttributes: readonly string[],
  createPaint: typeof applyStoredThemeBeforePaint,
  allowed: typeof styleTokenAllowed,
  readOwnership: typeof readStyleOwnership,
  resolveStartup: typeof resolveStyleStartup,
  material: typeof styleMaterial,
  readCookie: typeof readStyleCookie,
  model: BeforePaintModel,
): void {
  const { surfaces: STYLE_REFERENCE_SURFACES, contrast: STYLE_CONTRAST_SURFACES, accent: STYLE_GEMSTONES } = model;
  // Expand the regular 45-slot semantic grid and 32 ANSI terminal inputs before reading remaining entries.
  const membership = new Map<string, number>();
  for (const r of 'brand danger neutral success warning'.split(' ')) {
    for (const c of 'border fill on'.split(' ')) {
      for (const t of 'loud normal quiet'.split(' ')) membership.set(`--lr-theme-color-${r}-${c}-${t}`, r === 'brand' ? 4 : 6);
    }
  }
  for (const k of 'bg color'.split(' ')) {
    for (const p of ['', 'bright-']) {
      for (const c of 'black blue cyan green magenta red white yellow'.split(' ')) membership.set(`--lr-theme-terminal-${k}-${p}${c}`, 0);
    }
  }
  for (const input of model.inputs.split(' ')) if (input) membership.set(`--lr-theme-${input.slice(1)}`, Number(input[0]));
  const STYLE_SLOTTED = [...membership.keys()];
  function styleSlot(name: string, mode: 'light' | 'dark', accent = false): string {
    return `--_lr-${accent ? 'a' : 'l'}${mode === 'light' ? 'l' : 'd'}-${name.slice(11)}`;
  }
  function styleBranch(name: string, mode: 'light' | 'dark'): string {
    const flags = membership.get(name)!;
    let result = `var(${styleSlot(name, mode)})`;
    if (flags & 2) {
      const key = mode === 'light' ? 'l' : 'd';
      const target = name.replace(/color-(?:success|warning|danger|neutral)-/, 'color-brand-');
      result = `var(--_lr-f${key}-${name.slice(11)},${result})var(--_lr-o${key}-${name.slice(11)},var(${target}))`;
    }
    return flags & 4 ? `var(${styleSlot(name, mode, true)},${result})` : result;
  }
  function styleResolvedInput(name: string): string {
    if (!(membership.get(name)! & 1)) return `var(--_lr-dark-on,${styleBranch(name, 'light')})var(--_lr-light-on,${styleBranch(name, 'dark')})`;
    // One slot for both modes, as in theme.css.
    const input = `var(${styleSlot(name, 'light')})`;
    const spacing = name.startsWith('--lr-theme-space-');
    return `var(--_lr-dense-on,${input})var(--_lr-dense-off,max(calc((${input}) * var(--_lr-density-${spacing ? 'space' : 'control'},1)),${spacing ? '0px' : 'var(--_lr-density-target-min,0px)'}))`;
  }

  try {
    const script = document.currentScript;
    const root = document.documentElement;
    // Restored axes; unlisted ones stay host-owned. Unknown tokens are ignored, and a policy without
    // a known token keeps the factory policy.
    const optionFields = Object.keys(model.options);
    const axisFields: Record<string, string> = { mode: 'mode', look: 'look tokens overrides', surface: 'treatment surfaceOpacity', density: 'density', accent: 'accent accentName surface' };
    const axisNames = [...Object.keys(axisFields), ...optionFields];
    const listed = (value: string | null | undefined): string[] => {
      const tokens = (value ?? '').trim().split(/\s+/);
      return axisNames.filter(axis => tokens.includes(axis) || tokens.includes('all'));
    };
    const configuredAxes = listed(script?.getAttribute('data-lr-theme-restore'));
    const axes = configuredAxes.length ? configuredAxes : listed(model.restore);
    const all = axes.length === axisNames.length;
    const has = (axis: string): boolean => axes.includes(axis);
    const configuredKey = script?.getAttribute('data-lr-theme-storage-key');
    const key = configuredKey && configuredKey.length <= 200 ? configuredKey : defaultStorageKey;
    const names = script?.getAttribute('data-lr-theme-attributes')?.trim().split(/\s+/);
    const attributes = names?.length && names.length <= 8 && new Set(names).size === names.length && names.every(name => name.length <= 64 && /^data-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) ? names : defaultModeAttributes;
    let saved: unknown;
    try { saved = JSON.parse(((model.cookie || script?.getAttribute('data-lr-theme-storage') === 'cookie') ? readCookie(key) : localStorage.getItem(key)) ?? 'null'); }
    catch { /* A corrupt or inaccessible record uses the built-in profile. */ }
    if (!all) {
      // Host-owned look and mode stay the inputs for painting the restored axes.
      const value = saved as Record<string, unknown> | null | undefined;
      const picked: Record<string, unknown> = { version: value?.['version'], mode: root.getAttribute('data-lr-mode'), look: root.getAttribute('data-lr-look') };
      for (const axis of axes) for (const field of (axisFields[axis] ?? axis).split(' ')) picked[field] = value?.[field];
      saved = picked;
    }
    const [normalizeMap, normalizeColor, paint] = createPaint();
    let hostDefaults = model.hostDefaults;
    const configuredDefaults = script?.getAttribute('data-lr-theme-defaults');
    if (configuredDefaults) {
      try {
        const parsed: unknown = JSON.parse(configuredDefaults);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) hostDefaults = parsed;
      } catch { /* Invalid script configuration keeps the factory profile. */ }
    }
    const record = resolveStartup(saved, model.defaults, normalizeMap,
      normalizeColor, (name, value) => allowed(name, value, STYLE_SLOTTED), STYLE_GEMSTONES, hostDefaults, model.options);
    const mode = record['mode'] as LyraMode;
    const resolved = mode === 'unset' ? null : mode === 'system' ? typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' : mode;
    const desiredAttributes: Record<string, string> = {};
    for (const field of optionFields) {
      const value = record[field];
      if (has(field) && typeof value === 'string') desiredAttributes['data-lr-' + (field === 'chartPalette' ? 'chart-palette' : field)] = value;
    }
    const paints = has('look') || has('accent');
    const resolver = (paints || has('surface')) && getComputedStyle(root).getPropertyValue('--_lr-style-resolver').trim() === '1';
    // Saved backgrounds and token branches have already passed the shared startup normalizer.
    const modeValue = (value: unknown, branch: 'light' | 'dark'): unknown =>
      typeof value === 'string' ? value : (value as Record<string, unknown> | null | undefined)?.[branch];
    const lookTokens = has('look') ? record['tokens'] as LyraThemeTokens | undefined : undefined;
    if (lookTokens && script?.hasAttribute('data-lr-look-styles-base')) script.setAttribute('data-lr-look-runtime', '');
    const overrides = has('look') ? record['overrides'] as LyraThemeTokens | undefined : undefined;
    const tokens: LyraThemeTokens = { ...lookTokens, ...overrides };
    const look = record['look'] as string;
    if (has('look')) desiredAttributes['data-lr-look'] = look;
    if (has('density')) desiredAttributes['data-lr-density'] = record['density'] as string;
    if (has('surface')) desiredAttributes['data-lr-surface'] = record['treatment'] as string;
    if (has('mode') && mode !== 'unset') desiredAttributes['data-lr-mode'] = mode;
    if (has('mode') && resolved) for (const name of attributes) desiredAttributes[name] = resolved;
    const accentName = has('accent') ? record['accentName'] as string | undefined : undefined;
    let accent = has('accent') ? record['accent'] as LyraThemeAccent : null;
    if (mode !== 'unset' && accent && typeof accent === 'object' && !Object.values(accent).some(value =>
      typeof value === 'string' || (value && Object.values(value).some(Boolean)))) accent = null;
    if (has('accent')) desiredAttributes['data-lr-accent'] = accentName ?? (accent ? 'custom' : 'none');
    const desired = new Map<string, string>();
    if (mode === 'unset') for (const [name, value] of Object.entries(tokens)) {
      if (typeof value === 'string') desired.set(name, value);
    }
    for (const branch of paints ? ['light', 'dark'] as const : []) {
      const background = has('accent') ? modeValue(record['surface'], branch) : undefined;
      const surfaceToken = modeValue(tokens['--lr-theme-color-surface-default'], branch);
      const colors = (Object.hasOwn(STYLE_REFERENCE_SURFACES, look) ? STYLE_REFERENCE_SURFACES[look] : STYLE_REFERENCE_SURFACES['lyra'])![branch];
      const surface = background ?? surfaceToken ?? colors[0];
      // Separate paints preserve accent precedence in nested mode islands without flattening it into the look.
      for (const accentPass of [false, true]) {
        if (accentPass ? (!accent || accentName) : !has('look')) continue;
        const painted = paint(accentPass ? {} : tokens, branch, surface, accentPass ? accent : null,
          accentPass ? STYLE_CONTRAST_SURFACES[branch].map(color => [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16))) : [], colors);
        for (const [name, value] of painted) {
          if (name === '--lr-theme-accent') { if (branch === resolved) desired.set(name, value); continue; }
          const flags = membership.get(name);
          if (flags !== undefined && allowed(name, value, STYLE_SLOTTED)) {
            const channel = name.match(/^--lr-theme-color-(?:success|warning|danger|neutral)-((?:fill|border|on)-(?:quiet|normal|loud))$/)?.[1];
            const follows = !accentPass && channel && value === `var(--lr-theme-color-brand-${channel})`;
            const suffix = name.slice(11);
            const key = branch === 'light' ? 'l' : 'd';
            if (flags & 1) {
              // A per-mode pair becomes a switch in the one slot; a missing branch uses the other one.
              const light = modeValue((tokens as Record<string, unknown>)[name], 'light') ?? value;
              const dark = modeValue((tokens as Record<string, unknown>)[name], 'dark') ?? value;
              desired.set(styleSlot(name, 'light'), light === dark ? value : `var(--_lr-dark-on,${light as string})var(--_lr-light-on,${dark as string})`);
            } else if (!follows) desired.set(styleSlot(name, branch, accentPass), value);
            if (!accentPass && (flags & 2)) {
              desired.set(`--_lr-f${key}-${suffix}`, follows ? ' ' : 'initial');
              desired.set(`--_lr-o${key}-${suffix}`, follows ? 'initial' : ' ');
            }
            // An input with one slot for both modes also takes the value of the only branch a pair has.
            if (branch === resolved || (flags & 1 && resolved && modeValue((tokens as Record<string, unknown>)[name], resolved) == null)) {
              desired.set(name, resolver ? styleResolvedInput(name) : value);
            }
          } else if (branch === resolved) desired.set(name, value);
        }
      }
    }
    if (desired.size || (mode === 'unset' && accent && !accentName)) desiredAttributes['data-lr-theme-scope'] = '';
    if (has('surface') && !resolver) material(desired, record['treatment'] as LyraSurface);
    const opacity = record['surfaceOpacity'] as number;
    if (has('surface') && opacity !== model.defaults.surfaceOpacity) desired.set('--lr-theme-surface-opacity', `${opacity}`);
    const ownershipKey = Symbol.for('@aceshooting/lyra-ui.style-ownership.v1');
    const node = root as unknown as Record<symbol, unknown>;
    let previous: StyleOwnership | undefined;
    try { previous = readOwnership(node[ownershipKey]); } catch { /* Ignore inaccessible ownership. */ }
    const ownership = previous ?? { attributes: new Map(), properties: new Map() };
    if (has('mode') && mode === 'unset') for (const name of attributes) {
      if (!ownership.attributes.has(name)) root.removeAttribute(name);
    }
    const s = root.style;
    let props = ownership.properties;
    const drop = (k: string, o: { before: string | null; priority: string; written: string | null }, next?: string): void => {
      if (s.getPropertyValue(k) === o.written && !s.getPropertyPriority(k)) {
        if (next) { s.setProperty(k, next, ''); o.written = s.getPropertyValue(k); return; }
        if (o.before) s.setProperty(k, o.before, o.priority); else s.removeProperty(k);
      }
      if (!next) props.delete(k);
    };
    try {
      const legacyKey = Symbol.for('@aceshooting/lyra-ui.theme-tokens.v1');
      const legacy = node[legacyKey];
      if (all && Array.isArray(legacy)) {
        const names = legacy.slice(0, 528).filter(name => typeof name === 'string' && name.length <= 80 && /^--lr-theme-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name));
        for (const name of [...names, ...STYLE_SLOTTED.filter(name => membership.get(name)! & 4), '--lr-theme-accent']) {
          if (!props.has(name) && s.getPropertyValue(name)) {
            props.set(name, { before: null, priority: '', written: s.getPropertyValue(name) });
          }
        }
        try { delete node[legacyKey]; } catch { /* A sealed root still receives its new values. */ }
      }
    } catch { /* Ignore inaccessible legacy ownership. */ }

    for (const [name, old] of ownership.attributes) {
      if (!all && !(name === 'data-lr-theme-scope' ? paints : has(name === 'data-lr-mode' || attributes.includes(name) ? 'mode' : name === 'data-lr-chart-palette' ? 'chartPalette' : name.slice(8)))) continue;
      if (Object.hasOwn(desiredAttributes, name)) continue;
      if (root.getAttribute(name) === old.written) { if (old.before === null) root.removeAttribute(name); else root.setAttribute(name, old.before); }
      ownership.attributes.delete(name);
    }
    for (const [name, value] of Object.entries(desiredAttributes)) {
      if (!ownership.attributes.has(name)) ownership.attributes.set(name, { before: root.getAttribute(name), priority: '', written: value });
      root.setAttribute(name, value);
      ownership.attributes.get(name)!.written = value;
    }
    for (const [name, old] of props) {
      if (all && !desired.has(name)) drop(name, old);
    }
    for (const [name, value] of desired) {
      if (!props.has(name)) props.set(name, { before: s.getPropertyValue(name), priority: s.getPropertyPriority(name), written: null });
      if (s.getPropertyPriority(name)) s.removeProperty(name);
      s.setProperty(name, value, '');
      props.get(name)!.written = s.getPropertyValue(name);
    }
    try { node[ownershipKey] = ownership; } catch { /* A sealed document still receives its initial paint. */ }
    if (!resolver && desired.size) {
      let done = false;
      const sync = () => {
        if (done || getComputedStyle(root).getPropertyValue('--_lr-style-resolver').trim() !== '1') return;
        done = true;
        // The runtime may have started before the stylesheet arrived; it then keeps the current record.
        let current = ownership;
        try { current = (node[ownershipKey] as StyleOwnership | undefined) ?? ownership; } catch { /* Keep the own record. */ }
        props = current.properties;
        // Without a mode the plain values stay, as painted first. The runtime may have changed the mode since.
        const unset = !current.attributes.has('data-lr-mode') && (mode === 'unset' || has('mode'));
        // Only an input with an own slot can follow the mode through the stylesheet.
        const slots = new Set([...props.keys()].filter(name => name[2] === '_').map(name => name.slice(9)));
        for (const [name, old] of props) {
          if (name[2] === '_' && name[8] !== '-') drop(name, old);
          else if (!unset && membership.has(name) && slots.has(name.slice(11)) && old.written && allowed(name, old.written, STYLE_SLOTTED)) drop(name, old, styleResolvedInput(name));
        }
      };
      document.addEventListener?.('DOMContentLoaded', sync);
      globalThis.addEventListener?.('load', sync);
    }
  } catch { /* The bootstrap must never block parsing the rest of the document. */ }
}

export const STYLE_STARTUP_DEFAULTS = Object.freeze({ ...STYLE_DEFAULTS, surfaceOpacity: 0.6 });

/** Regular 45-slot semantic grid and 32 ANSI terminal input flags expanded by the pre-paint bootstrap. */
export function implicitBootstrapInputs(): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of ['brand', 'danger', 'neutral', 'success', 'warning']) {
    for (const c of ['border', 'fill', 'on']) {
      for (const t of ['loud', 'normal', 'quiet']) map.set(`--lr-theme-color-${r}-${c}-${t}`, r === 'brand' ? 4 : 6);
    }
  }
  for (const k of ['bg', 'color']) {
    for (const p of ['', 'bright-']) {
      for (const c of ['black', 'blue', 'cyan', 'green', 'magenta', 'red', 'white', 'yellow']) map.set(`--lr-theme-terminal-${k}-${p}${c}`, 0);
    }
  }
  return map;
}

export function styleTokenAllowed(name: string, value: LyraThemeTokenValue, slotted: readonly string[] = STYLE_SLOTTED): boolean {
  if (name.startsWith('--lr-theme-surface-') || (typeof value !== 'string' && !slotted.includes(name))) return false;
  for (const branch of typeof value === 'string' ? [value] : [value.light, value.dark]) {
    if (!branch) continue;
    for (const reference of branch.matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (reference[1] === '--lr-theme-shadow-color') continue;
      const channel = name.match(/^--lr-theme-color-(?:success|warning|danger|neutral)-((?:fill|border|on)-(?:quiet|normal|loud))$/)?.[1];
      if (!channel || branch !== `var(--lr-theme-color-brand-${channel})`) return false;
    }
  }
  return true;
}

export function styleSlot(name: string, mode: 'light' | 'dark', accent = false): string {
  return `--_lr-${accent ? 'a' : 'l'}${mode === 'light' ? 'l' : 'd'}-${name.slice(11)}`;
}

function styleBranch(name: string, mode: 'light' | 'dark'): string {
  let result = `var(${styleSlot(name, mode)})`;
  if (STYLE_FOLLOW.includes(name)) {
    const key = mode === 'light' ? 'l' : 'd';
    const target = name.replace(/color-(?:success|warning|danger|neutral)-/, 'color-brand-');
    result = `var(--_lr-f${key}-${name.slice(11)},${result})var(--_lr-o${key}-${name.slice(11)},var(${target}))`;
  }
  return ALL_RAMP_PROPERTIES.includes(name) ? `var(${styleSlot(name, mode, true)},${result})` : result;
}

/**
 * The slot value of an input that has one slot for both modes. A per-mode pair becomes a switch inside
 * that slot; a missing branch uses the other one.
 */
export function styleSingleSlot(value: LyraThemeTokenValue | null | undefined): string | undefined {
  if (value == null || typeof value === 'string') return value ?? undefined;
  const light = value.light ?? value.dark ?? undefined;
  const dark = value.dark ?? light;
  return light === dark ? light : `var(--_lr-dark-on,${light})var(--_lr-light-on,${dark})`;
}

export function styleResolvedInput(name: string): string {
  if (!STYLE_DENSITY.includes(name)) return `var(--_lr-dark-on,${styleBranch(name, 'light')})var(--_lr-light-on,${styleBranch(name, 'dark')})`;
  // One slot for both modes, as in theme.css.
  const input = `var(${styleSlot(name, 'light')})`;
  const spacing = name.startsWith('--lr-theme-space-');
  return `var(--_lr-dense-on,${input})var(--_lr-dense-off,max(calc((${input}) * var(--_lr-density-${spacing ? 'space' : 'control'},1)),${spacing ? '0px' : 'var(--_lr-density-target-min,0px)'}))`;
}
