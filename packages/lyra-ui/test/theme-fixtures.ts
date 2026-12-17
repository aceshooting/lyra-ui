import {
  getLyraStyle,
  setLyraStyle,
  type LyraAccentBackground,
  type LyraMode,
  type LyraThemeAccent,
  type LyraThemeTokenName,
  type LyraThemeTokenValue,
} from '../src/theme/theme.js';

export type ThemeRecordFixture = {
  mode?: LyraMode | 'auto';
  accent?: LyraThemeAccent;
  surface?: LyraAccentBackground;
  tokens?: Readonly<Record<LyraThemeTokenName, LyraThemeTokenValue>> | null;
};

/** Adapt legacy-shaped runtime vectors to the canonical writer; saved v1 records are tested separately. */
export function setStyleForTest(record: ThemeRecordFixture): void {
  const choices = {
    ...(record.mode === undefined ? {} : { mode: record.mode === 'auto' ? 'system' as const : record.mode }),
    ...(record.accent === undefined ? {} : { accent: record.accent }),
    ...(record.surface === undefined ? {} : { accentBackground: record.surface }),
    ...(record.tokens === undefined ? {} : { overrides: record.tokens }),
  };
  setLyraStyle(choices);
}

/** Project the canonical style snapshot into the legacy-shaped runtime-vector assertions. */
export function legacyFixtureSnapshot(): { mode: string; accent: LyraThemeAccent | null; surface: LyraAccentBackground; tokens?: Readonly<Record<LyraThemeTokenName, LyraThemeTokenValue>> } {
  const style = getLyraStyle();
  return {
    mode: style.mode === 'system' ? 'auto' : style.mode,
    accent: style.accent as LyraThemeAccent | null,
    surface: style.accentBackground,
    ...(style.overrides ? { tokens: style.overrides } : {}),
  };
}

export const STORAGE_KEY = 'lyra-theme';

export const BRAND_RAMP_PROPERTIES = [
  '--lr-theme-color-brand-fill-quiet',
  '--lr-theme-color-brand-fill-normal',
  '--lr-theme-color-brand-fill-loud',
  '--lr-theme-color-brand-border-quiet',
  '--lr-theme-color-brand-border-normal',
  '--lr-theme-color-brand-border-loud',
  '--lr-theme-color-brand-on-quiet',
  '--lr-theme-color-brand-on-normal',
  '--lr-theme-color-brand-on-loud',
  '--lr-theme-color-focus',
] as const;

export const SEMANTIC_ROLES = ['brand', 'success', 'warning', 'danger', 'neutral'] as const;

export function roleRampProperties(role: string): string[] {
  const properties: string[] = [];
  for (const channel of ['fill', 'border', 'on']) {
    for (const tier of ['quiet', 'normal', 'loud']) properties.push(`--lr-theme-color-${role}-${channel}-${tier}`);
  }
  return properties;
}

/** Every ramp property any role can write, mirroring theme.ts's own (unexported) list. */
export const ALL_RAMP_PROPERTIES = [
  ...SEMANTIC_ROLES.flatMap(roleRampProperties),
  '--lr-theme-color-focus',
] as const;

/** The shared token-ownership expando the runtime and the bootstrap keep on `<html>`. */
export const OWNERSHIP_KEY = Symbol.for('@aceshooting/lyra-ui.theme-tokens.v1');

export function ownershipList(): string[] {
  const list = (document.documentElement as unknown as Record<symbol, unknown>)[OWNERSHIP_KEY];
  if (Array.isArray(list)) return list.map(String);
  const owned = (document.documentElement as unknown as Record<symbol, { properties?: Map<string, unknown> }>)[Symbol.for('@aceshooting/lyra-ui.style-ownership.v1')];
  return [...(owned?.properties?.keys() ?? [])].filter(name => name.startsWith('--lr-theme-') && name !== '--lr-theme-accent');
}

export function deleteOwnershipList(): void {
  delete (document.documentElement as unknown as Record<symbol, unknown>)[OWNERSHIP_KEY];
}

/** Resolve an owned input now; an absent inline input remains absent rather than borrowing defaults. */
export function appliedThemeValue(name: string): string {
  const root = document.documentElement;
  if (root.style.getPropertyValue(name) === '') return '';
  return getComputedStyle(root).getPropertyValue(name).trim();
}

/** Every inline-owned theme input, paired with its currently resolved value. */
export function inlineThemeProperties(): Record<string, string> {
  const style = document.documentElement.style;
  const result: Record<string, string> = {};
  for (let index = 0; index < style.length; index += 1) {
    const name = style.item(index);
    if (name.startsWith('--lr-theme-')) result[name] = appliedThemeValue(name);
  }
  return result;
}

export function parseColor(value: string): [number, number, number] {
  const probe = document.createElement('span');
  probe.style.color = value;
  document.body.append(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  const channels = resolved.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (!channels || channels.length !== 3) throw new Error(`Could not resolve test color ${value}`);
  return [channels[0]!, channels[1]!, channels[2]!];
}

export function contrast(left: string, right: string): number {
  const luminance = (value: string) => {
    const channels = parseColor(value).map((channel) => {
      const normalized = channel / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
  };
  const a = luminance(left);
  const b = luminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// ---------------------------------------------------------------------------------------------
// Token maps: `setStyleForTest({ tokens })`, the contrast floor, ownership, and the bootstrap mirror.
// ---------------------------------------------------------------------------------------------

export interface TokenGrammarFixture {
  names: { accept: string[]; reject: string[] };
  values: { accept: string[]; reject: string[] };
  unbalanced: string[];
  modeDefaults: Record<'light' | 'dark', { surface: number[]; raised: number[]; text: number[]; overlayStrongAlpha: number }>;
}

export const inline = (name: string): string => appliedThemeValue(name);

export const T = (name: string): LyraThemeTokenName => `--lr-theme-${name}`;

export function withCanvasFailure(kind: 'context' | 'pixels', run: () => void): void {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
  if (kind === 'context') {
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
  } else {
    CanvasRenderingContext2D.prototype.getImageData = () => {
      throw new DOMException('Canvas pixels are unavailable', 'SecurityError');
    };
  }
  try {
    run();
  } finally {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
  }
}

/** A map with one failing entry in every floor row, plus both syntheses. */
export const FLOOR_MAP = {
  [T('color-surface-default')]: '#ffffff',
  [T('color-surface-raised')]: '#e0e0e0',
  [T('color-text-normal')]: '#777777',
  [T('color-text-quiet')]: '#999999',
  [T('color-brand-fill-loud')]: '#1d4ed8',
  [T('color-brand-on-loud')]: '#333333',
  [T('color-success-fill-loud')]: '#0c7830',
  [T('color-overlay-strong')]: 'rgb(255 255 255 / 0.9)',
  [T('color-brand-border-normal')]: '#dddddd',
  [T('color-surface-border')]: '#eeeeee',
  [T('color-border-strong')]: '#e0e0e0',
  [T('color-focus')]: '#f0f0f0',
  [T('color-chart-3')]: '#ffeeee',
  [T('terminal-color-red')]: '#ff9999',
  [T('terminal-bg-black')]: '#555555',
} as const;

export const hostileExpandos: Array<[string, (root: HTMLElement) => void]> = [
  ['a string', (root) => Object.assign(root, { [OWNERSHIP_KEY]: '--lr-theme-x' })],
  ['a number', (root) => Object.assign(root, { [OWNERSHIP_KEY]: 42 })],
  ['a plain object', (root) => Object.assign(root, { [OWNERSHIP_KEY]: { 0: 'display', length: 1 } })],
  ['foreign names', (root) => Object.assign(root, {
    [OWNERSHIP_KEY]: ['display', 'color', '--lr-color-x', '--lr-theme-accent', 42, null, '--lr-theme-font-size-m'],
  })],
  ['10,000 valid names', (root) => Object.assign(root, {
    [OWNERSHIP_KEY]: Array.from({ length: 10000 }, (_, index) => `--lr-theme-hostile-${index}`),
  })],
  ['a throwing getter', (root) => Object.defineProperty(root, OWNERSHIP_KEY, {
    configurable: true,
    get() {
      throw new Error('hostile');
    },
  })],
  ['a non-writable value', (root) => Object.defineProperty(root, OWNERSHIP_KEY, {
    configurable: true,
    writable: false,
    value: Object.freeze(['display']),
  })],
];
