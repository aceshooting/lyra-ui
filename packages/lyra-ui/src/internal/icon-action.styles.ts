import { css, unsafeCSS, type CSSResult } from 'lit';
import {
  activeFill,
  disabledControl,
  focusRing,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from './interactive-control.styles.js';
import { iconCentring } from './icon-centring.styles.js';

// Hover and press mix from the resting fill (public token, then private default, then surface),
// and press deepens the active hover fill when one is defined instead of dropping back to surface.
const restingFill = 'var(--lr-icon-button-bg, var(--_lr-icon-button-background-default, var(--lr-color-surface)))';
const activeBaseFill = `var(--lr-icon-button-hover-bg, var(--_lr-icon-button-background-hover-default, ${restingFill}))`;

// line-height: 1 restores what font: inherit takes away, so a labelled action (a zoom reset, a
// status text) keeps a real line box and wrapped lines never overlap. An icon-only action adds
// iconCentring after this fragment (iconActionStyles does so itself), which drops the line box so
// no baseline gap moves the glyph off centre. The hit-area floor still pads a short glyph.
export const iconAction = css`
  font: inherit; line-height: var(--lr-line-height-none); display: inline-flex; align-items: center; justify-content: center; padding: 0; border: var(--lr-icon-button-border, var(--_lr-icon-button-border-default, 0)); border-radius: var(--lr-icon-button-radius, var(--_lr-icon-button-radius-default, var(--lr-radius))); background: var(--lr-icon-button-bg, var(--_lr-icon-button-background-default, transparent)); color: var(--lr-icon-button-color, var(--_lr-icon-button-color-default, inherit)); cursor: pointer; text-decoration: none;
  ${interactiveTransition}
`;

export const iconActionHover = css`
  border: var(--lr-icon-button-hover-border, var(--_lr-icon-button-border-hover-default, var(--lr-icon-button-border, var(--_lr-icon-button-border-default, 0)))); background: var(--lr-icon-button-hover-bg, var(--_lr-icon-button-background-hover-default, ${hoverFill(restingFill)})); color: var(--lr-icon-button-hover-color, var(--_lr-icon-button-color-hover-default, var(--lr-icon-button-color, var(--_lr-icon-button-color-default, inherit))));
  @media (forced-colors: active) { background: Highlight; color: HighlightText; }
`;

export const iconActionActive = css`
  border: var(--lr-icon-button-active-border, var(--_lr-icon-button-border-active-default, var(--lr-icon-button-hover-border, var(--_lr-icon-button-border-hover-default, var(--lr-icon-button-border, var(--_lr-icon-button-border-default, 0)))))); background: var(--lr-icon-button-active-bg, var(--_lr-icon-button-background-active-default, ${activeFill(activeBaseFill)})); color: var(--lr-icon-button-active-color, var(--_lr-icon-button-color-active-default, var(--lr-icon-button-hover-color, var(--_lr-icon-button-color-hover-default, var(--lr-icon-button-color, var(--_lr-icon-button-color-default, inherit))))));
  @media (forced-colors: active) { background: Highlight; color: HighlightText; }
`;

/**
 * The private defaults that give a hand-rendered icon action a bordered, surface-filled resting
 * look: a thin border, surface fill and text colour at rest, the same border held through hover and
 * press, and a hover fill given by `hoverBackground` (the component's own public hover token with its
 * fallback, written as a `var()` expression) with the press fill mixed from the effective hover fill. Compose
 * beside {@link iconAction}.
 */
export function outlinedIconActionDefaults(hoverBackground: string): CSSResult {
  return unsafeCSS(`--_lr-icon-button-border-default: var(--lr-border-width-thin) solid var(--lr-color-border);
    --_lr-icon-button-background-default: var(--lr-color-surface);
    --_lr-icon-button-color-default: var(--lr-color-text);
    --_lr-icon-button-border-hover-default: var(--lr-icon-button-border, var(--_lr-icon-button-border-default));
    --_lr-icon-button-border-active-default: var(--lr-icon-button-hover-border, var(--_lr-icon-button-border-hover-default));
    --_lr-icon-button-background-hover-default: ${hoverBackground};
    --_lr-icon-button-background-active-default: ${activeFill('var(--lr-icon-button-hover-bg, var(--_lr-icon-button-background-hover-default))').cssText};`);
}

/** Per-control fallbacks for {@link iconActionStyles}; each yields to the public
 *  `--lr-icon-button-*` token of the same state. */
export interface IconActionFallbacks {
  readonly background?: string;
  readonly color?: string;
  readonly hoverBackground?: string;
  readonly hoverColor?: string;
  readonly activeBackground?: string;
  readonly activeColor?: string;
}

const ICON_ACTION_DEFAULTS: ReadonlyArray<readonly [keyof IconActionFallbacks, string]> = [
  ['background', '--_lr-icon-button-background-default'],
  ['color', '--_lr-icon-button-color-default'],
  ['hoverBackground', '--_lr-icon-button-background-hover-default'],
  ['hoverColor', '--_lr-icon-button-color-hover-default'],
  ['activeBackground', '--_lr-icon-button-background-active-default'],
  ['activeColor', '--_lr-icon-button-color-active-default'],
];

/**
 * The complete hand-rendered icon-only action recipe for `selector`: shared hit area, the
 * `--lr-icon-button-*` resting/hover/press tokens (the fragments above), the shared icon
 * centring, focus ring and disabled state, with optional per-control fallbacks written to the private default tier. Hover
 * and press skip disabled controls. `selector` and fallbacks are author-controlled CSS.
 */
export function iconActionStyles(selector: string, fallbacks: IconActionFallbacks = {}): CSSResult {
  const defaults = ICON_ACTION_DEFAULTS
    .filter(([key]) => fallbacks[key] !== undefined)
    .map(([key, property]) => `${property}: ${fallbacks[key]};`)
    .join(' ');
  const enabled = `${selector}:where(:not(:disabled):not([aria-disabled='true']))`;
  return unsafeCSS(`${selector} { ${defaults} ${iconHitTarget.cssText} ${iconAction.cssText} ${iconCentring.cssText} }
  ${enabled}:hover { ${iconActionHover.cssText} }
  ${enabled}:active { ${iconActionActive.cssText} }
  ${selector}:focus-visible { ${focusRing.cssText} }
  ${selector}:disabled, ${selector}[aria-disabled='true'] { ${disabledControl.cssText} }`);
}

/**
 * The complete bordered, surface-filled icon-action recipe for one or more comma-separated
 * `selector`s, combining {@link outlinedIconActionDefaults}, {@link iconAction}, hit-target floor,
 * optional {@link iconCentring} (on by default), hover/press states, focus ring, and disabled state.
 */
export function outlinedIconActionStyles(
  selector: string,
  hoverBackground: string,
  options: { readonly iconOnly?: boolean } = {},
): CSSResult {
  const parts = selector.split(',').map((part) => part.trim()).filter(Boolean);
  const joinWith = (suffix: string): string => parts.map((part) => `${part}${suffix}`).join(', ');
  const enabledHover = joinWith(":where(:not(:disabled):not([aria-disabled='true'])):hover");
  const enabledActive = joinWith(":where(:not(:disabled):not([aria-disabled='true'])):active");
  const focused = joinWith(':focus-visible');
  const disabled = parts.map((part) => `${part}:disabled, ${part}[aria-disabled='true']`).join(', ');
  const centring = options.iconOnly === false ? '' : iconCentring.cssText;
  return unsafeCSS(`${parts.join(', ')} { ${outlinedIconActionDefaults(hoverBackground).cssText} ${iconHitTarget.cssText} ${iconAction.cssText} ${centring} }
  ${enabledHover} { ${iconActionHover.cssText} }
  ${enabledActive} { ${iconActionActive.cssText} }
  ${focused} { ${focusRing.cssText} }
  ${disabled} { ${disabledControl.cssText} }`);
}

/** Options for {@link outlinedActionStyles}; all are author-controlled CSS. */
export interface OutlinedActionOptions {
  /** Padding of the action (default: the compact text-action padding); `false` leaves the native padding. */
  readonly padding?: string | false;
  /** Extra declarations for the resting rule, for example a one-axis padding. */
  readonly extra?: string;
  /** Corner radius (default: `var(--lr-radius)`). */
  readonly radius?: string;
  /** Hover fill (default: the surface mixed toward the theme partner). */
  readonly hoverBackground?: string;
  /** Pressed fill (default: the surface mixed toward the theme partner by the press step). */
  readonly activeBackground?: string;
  /** Hover text and border colours. Pass them here rather than in a later rule of the same
   *  specificity, so the forced-colors pair below still wins. */
  readonly hoverColor?: string;
  readonly hoverBorderColor?: string;
  /** Pressed text and border colours; see `hoverColor`. */
  readonly activeColor?: string;
  readonly activeBorderColor?: string;
}

/**
 * The bordered, surface-filled text or glyph action for `selector` (pagination, clear, navigator
 * and reset controls): shared hit area, thin border, surface fill, the shared hover/press mix,
 * focus ring and disabled state, each with a system-colour equivalent under forced colors. Hover
 * and press skip disabled controls. Unlike
 * {@link iconActionStyles} it does not follow the `--lr-icon-button-*` tokens, because these are
 * labelled text actions, not icon buttons. `selector` and the options are author-controlled CSS.
 */
export function outlinedActionStyles(selector: string, options: OutlinedActionOptions = {}): CSSResult {
  const {
    padding = 'var(--lr-space-2xs) var(--lr-space-xs)',
    radius = 'var(--lr-radius)',
    extra = '',
    hoverBackground = hoverFill('var(--lr-color-surface)').cssText,
    activeBackground = activeFill('var(--lr-color-surface)').cssText,
    hoverColor, hoverBorderColor, activeColor, activeBorderColor,
  } = options;
  const paint = (color: string | undefined, border: string | undefined): string =>
    `${color === undefined ? '' : `color: ${color};`} ${border === undefined ? '' : `border-color: ${border};`}`;
  const enabled = `${selector}:where(:not(:disabled):not([aria-disabled='true']))`;
  return unsafeCSS(`${selector} { ${iconHitTarget.cssText} ${padding === false ? '' : `padding: ${padding};`} border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: ${radius}; background: var(--lr-color-surface); color: var(--lr-color-text); font: inherit; cursor: pointer; ${interactiveTransition.cssText} ${extra} }
  ${enabled}:hover { background: ${hoverBackground}; ${paint(hoverColor, hoverBorderColor)} }
  ${enabled}:active { background: ${activeBackground}; ${paint(activeColor, activeBorderColor)} }
  ${selector}:focus-visible { ${focusRing.cssText} }
  ${selector}:disabled, ${selector}[aria-disabled='true'] { ${disabledControl.cssText} }
  @media (forced-colors: active) {
    ${enabled}:hover { background: Highlight; color: HighlightText; border-color: Highlight; }
    ${enabled}:active { background: Highlight; color: HighlightText; border-color: HighlightText; }
    ${selector}:disabled, ${selector}[aria-disabled='true'] { color: GrayText; border-color: GrayText; }
  }`);
}
