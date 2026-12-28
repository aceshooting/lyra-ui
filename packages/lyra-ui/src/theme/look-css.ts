import { styleSingleSlot } from './before-paint.js';
import { defineLyraLook, type LyraLook } from './theme.js';
import {
  lookModeResolver,
  LOOK_FOLLOW_INPUTS,
  LOOK_SINGLE_MODE_INPUTS,
  LOOK_SLOTTED_INPUTS,
  LOOK_STYLE_VERSION,
} from '../internal/portable-look-inputs.js';

/** Optional class aliases within the selected look's subtree. */
export interface LyraLookCssOptions {
  /** Enable .light and .dark; explicit Lyra mode attributes always take precedence. */
  readonly modeAliases?: boolean | undefined;
}

/**
 * Serializes a look as an opt-in stylesheet. Install theme.css and this result in each tree that
 * contains local style boundaries, including application-owned shadow roots. No DOM is accessed.
 * The id selects the look; defining or serializing it never registers a global theme.
 */
export function lyraLookCss(input: LyraLook, options: LyraLookCssOptions = {}): string {
  const look = defineLyraLook(input);
  const lines = [`    --_lr-look-installed: ${look.id}-${LOOK_STYLE_VERSION};`];
  const extraResolvers = new Map<string, string>();
  for (const [name, value] of Object.entries(look.tokens)) {
    if (!LOOK_SLOTTED_INPUTS.includes(name)) {
      // defineLyraLook() accepts a per-mode pair only for a slotted input.
      lines.push(`    ${name}: ${value as string};`);
      continue;
    }
    const suffix = name.slice(11);
    if (LOOK_SINGLE_MODE_INPUTS.includes(name)) {
      const branch = styleSingleSlot(value);
      if (branch !== undefined) lines.push(`    --_lr-ll-${suffix}: ${branch};`);
      continue;
    }
    const channel = name.match(/^--lr-theme-color-(?:success|warning|danger|neutral)-((?:fill|border|on)-(?:quiet|normal|loud))$/)?.[1];
    const specialist = name.startsWith('--lr-theme-terminal-') || name.startsWith('--lr-theme-graph-');
    let hasFollow = false;
    for (const mode of ['light', 'dark'] as const) {
      const branch = typeof value === 'string' ? value : value[mode];
      if (branch == null) continue;
      const key = mode === 'light' ? 'l' : 'd';
      if (channel && branch === `var(--lr-theme-color-brand-${channel})`) {
        lines.push(`    --_lr-f${key}-${suffix}: ;`, `    --_lr-o${key}-${suffix}: initial;`);
        hasFollow = true;
      } else {
        lines.push(`    --_lr-l${key}-${suffix}: ${branch};`);
        if (channel) lines.push(`    --_lr-f${key}-${suffix}: initial;`, `    --_lr-o${key}-${suffix}: ;`);
      }
    }
    if (hasFollow && channel && !LOOK_FOLLOW_INPUTS.includes(name)) {
      const target = `var(--lr-theme-color-brand-${channel})`;
      const light = `var(--_lr-al-${suffix},var(--_lr-fl-${suffix},var(--_lr-ll-${suffix}))var(--_lr-ol-${suffix},${target}))`;
      const dark = `var(--_lr-ad-${suffix},var(--_lr-fd-${suffix},var(--_lr-ld-${suffix}))var(--_lr-od-${suffix},${target}))`;
      extraResolvers.set(name, `var(--_lr-dark-on,${light})var(--_lr-light-on,${dark})`);
    } else if (specialist) {
      extraResolvers.set(name, `var(--_lr-dark-on,var(--_lr-ll-${suffix}))var(--_lr-light-on,var(--_lr-ld-${suffix}))`);
    }
  }
  let css = `@layer lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides;\n@layer lr-theme-preset.look, lr-theme-preset.density, lr-theme-preset.surface, lr-theme-preset.accent, lr-theme-preset.mode;\n@layer lr-theme-preset.look {\n  [data-lr-look='${look.id}'] {\n${lines.join('\n')}\n  }\n}\n`;
  if (extraResolvers.size) {
    const scope = `[data-lr-look='${look.id}'], [data-lr-look='${look.id}'] :where(.lr-light, .lr-dark, [data-lr-theme], [data-lr-mode], [data-lr-accent])`;
    const body = [...extraResolvers].map(([name, expr]) => `    ${name}: ${expr};`).join('\n');
    css += `@layer lr-theme {\n  ${scope} {\n${body}\n  }\n}\n`;
  }
  if (options.modeAliases) {
    const explicit = ':not(:where([data-lr-mode], [data-lr-theme], .lr-light, .lr-dark))';
    const selector = (mode: 'light' | 'dark'): string => `:where([data-lr-look='${look.id}']).${mode}${explicit}, :where([data-lr-look='${look.id}']) .${mode}${explicit}`;
    const light = selector('light');
    const dark = selector('dark');
    css += `@layer lr-theme {\n  ${light}, ${dark} {\n${lookModeResolver()}\n  }\n}\n`;
    css += `@layer lr-theme-preset.mode {\n  ${light} {\n    color-scheme: light;\n    --_lr-dark-on: initial;\n    --_lr-light-on: ;\n  }\n  ${dark} {\n    color-scheme: dark;\n    --_lr-dark-on: ;\n    --_lr-light-on: initial;\n  }\n}\n`;
  }
  return css;
}
