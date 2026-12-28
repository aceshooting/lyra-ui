import { css, unsafeCSS, type CSSResult } from 'lit';
import { focusRingOffsetInset } from './interactive-control.styles.js';

/**
 * Forced-colors fallbacks for state and data paint. Under `(forced-colors: active)` the browser
 * replaces author fills with the system palette, so a selected, current or active state that is
 * told apart from its siblings only by a tinted fill, and a data fill that is the only carrier of
 * a value, collapse into the page background. These fragments give each such state a system-colour
 * fill, border or outline. Highlight-filled selected states also set `forced-color-adjust: none`
 * alongside explicit system-colour keywords (`Highlight`/`HighlightText`), preventing Chromium's
 * forced-colors text backplate (`Canvas`) from painting over `HighlightText` labels in dark
 * contrast themes; data fills likewise opt out to preserve their authored colour and add a border.
 *
 * Interpolate at the top level of a component's stylesheet, AFTER the rules that paint the state:
 * the selectors carry ordinary specificity, so a later declaration wins over the tinted fill a
 * component's own rule sets for the same element. Not inside another rule.
 */

const TRAILING_NOT_FOCUS_VISIBLE = /:not\(\s*:focus-visible\s*\)$/i;
const TRAILING_FOCUS_VISIBLE = /:focus-visible$/i;

function splitTopLevelSelectors(selector: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let parens = 0;
  let brackets = 0;
  let quote = '';
  for (let index = 0; index < selector.length; index += 1) {
    const ch = selector[index]!;
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '\'' || ch === '"') {
      quote = ch;
    } else if (ch === '(') {
      parens += 1;
    } else if (ch === ')') {
      if (parens > 0) parens -= 1;
    } else if (ch === '[') {
      brackets += 1;
    } else if (ch === ']') {
      if (brackets > 0) brackets -= 1;
    } else if (ch === ',' && parens === 0 && brackets === 0) {
      const part = selector.slice(start, index).trim();
      if (part) parts.push(part);
      start = index + 1;
    }
  }
  const tail = selector.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function isStandaloneHostFunction(selector: string): boolean {
  if (!/^:host\(/i.test(selector) || !selector.endsWith(')')) return false;
  let parens = 0;
  let brackets = 0;
  let quote = '';
  for (let index = 5; index < selector.length; index += 1) {
    const ch = selector[index]!;
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '\'' || ch === '"') {
      quote = ch;
    } else if (ch === '[') {
      brackets += 1;
    } else if (ch === ']') {
      if (brackets > 0) brackets -= 1;
    } else if (ch === '(') {
      parens += 1;
    } else if (ch === ')') {
      parens -= 1;
      if (parens === 0) return index === selector.length - 1;
    }
  }
  return false;
}

function appendPseudo(selector: string, pseudo: string, trailingRe: RegExp): string {
  return splitTopLevelSelectors(selector)
    .map((part) => {
      if (trailingRe.test(part)) return part;
      if (/^:host$/i.test(part)) return `:host(${pseudo})`;
      if (isStandaloneHostFunction(part)) {
        const inner = part.slice(6, -1).trim();
        if (!inner) return `:host(${pseudo})`;
        if (trailingRe.test(inner)) return part;
        return `:host(${inner}${pseudo})`;
      }
      return `${part}${pseudo}`;
    })
    .join(', ');
}

function appendNotFocusVisible(selector: string): string {
  return appendPseudo(selector, ':not(:focus-visible)', TRAILING_NOT_FOCUS_VISIBLE);
}

function appendFocusVisible(selector: string): string {
  return appendPseudo(selector, ':focus-visible', TRAILING_FOCUS_VISIBLE);
}

function appendStateUnfocused(selector: string, state: ':hover' | ':active'): string {
  return splitTopLevelSelectors(selector)
    .map((part) => appendNotFocusVisible(
      isStandaloneHostFunction(part) || /^:host$/i.test(part)
        ? `:host(${/^:host$/i.test(part) ? '' : part.slice(6, -1).trim()}${state})`
        : `${part}${state}`,
    ))
    .join(', ');
}

/** Selected, current, pressed and checked states, matched by their standard attributes. */
export const forcedColorsSelected = css`
  @media (forced-colors: active) {
    [aria-selected='true']:where(:not(:disabled):not([aria-disabled='true'])),
    [aria-current]:not([aria-current='false']):where(:not(:disabled):not([aria-disabled='true'])),
    [aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])),
    [aria-checked='true']:where(:not(:disabled):not([aria-disabled='true'])),
    [data-selected]:where(:not(:disabled):not([aria-disabled='true'])),
    [data-current]:where(:not(:disabled):not([aria-disabled='true'])),
    [data-active]:where(:not(:disabled):not([aria-disabled='true'])) {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
    [aria-selected='true']:where(:not(:disabled):not([aria-disabled='true'])):not(:focus-visible),
    [aria-current]:not([aria-current='false']):where(:not(:disabled):not([aria-disabled='true'])):not(:focus-visible),
    [aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):not(:focus-visible),
    [aria-checked='true']:where(:not(:disabled):not([aria-disabled='true'])):not(:focus-visible),
    [data-selected]:where(:not(:disabled):not([aria-disabled='true'])):not(:focus-visible),
    [data-current]:where(:not(:disabled):not([aria-disabled='true'])):not(:focus-visible),
    [data-active]:where(:not(:disabled):not([aria-disabled='true'])):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;

/**
 * Data-bearing fills (a bar, meter or progress fill): keeps the authored fill when a component
 * passes it as `--_lr-forced-data-fill`, else paints Highlight, and always draws a CanvasText edge.
 */
export const forcedColorsDataFill = css`
  @media (forced-colors: active) {
    [data-fill],
    [part~='fill'] {
      forced-color-adjust: none;
      background-color: var(--_lr-forced-data-fill, Highlight);
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`;

/**
 * Switches an inset focus ring from `Highlight` to `HighlightText` on a `Highlight`-filled
 * selected surface under forced colors, so the keyboard focus ring stays visible inside the fill.
 */
export function forcedColorsInsetFocus(selector: string): CSSResult {
  const focused = appendFocusVisible(selector);
  if (!focused) return css``;
  return css`
    @media (forced-colors: active) {
      ${unsafeCSS(focused)} {
        outline-color: HighlightText;
      }
    }
  `;
}

/**
 * The same state treatment as `forcedColorsSelected` for one component-specific selector.
 * Pass `{ insetFocus: true }` when the targeted element draws an inset focus ring so the ring
 * switches to `HighlightText` on `:focus-visible` instead of disappearing inside the `Highlight` fill.
 */
export function forcedColorsPart(
  selector: string,
  options: { readonly insetFocus?: boolean } = {},
): CSSResult {
  const unfocused = appendNotFocusVisible(selector);
  const outlineRule = unfocused
    ? `${unfocused} {
        outline: var(--lr-border-width-thin) solid CanvasText;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }`
    : '';
  const focused = options.insetFocus ? appendFocusVisible(selector) : '';
  const insetFocusRule = focused
    ? `${focused} {
        outline-color: HighlightText;
      }`
    : '';
  return css`
    @media (forced-colors: active) {
      ${unsafeCSS(selector)} {
        forced-color-adjust: none;
        background-color: Highlight;
        color: HighlightText;
      }
      ${unsafeCSS(outlineRule)}
      ${unsafeCSS(insetFocusRule)}
    }
  `;
}

/**
 * Hairlines, splitters and resize handles painted only by `background`, which forced colors
 * replace with the page background. `rest` names the element that draws the line at rest (empty
 * for a handle that is transparent until engaged); `engaged` names its hover, drag and focus
 * states. Engaged `Highlight` fills opt out of forced-color backplate adjustment so they render
 * uniformly across light and dark high-contrast themes.
 */
export function forcedColorsDivider(rest: string, engaged = ''): CSSResult {
  const restRule = rest === '' ? '' : `${rest} { background-color: CanvasText; }`;
  const engagedRule = engaged === '' ? '' : `${engaged} { forced-color-adjust: none; background-color: Highlight; }`;
  return css`
    @media (forced-colors: active) {
      ${unsafeCSS(restRule)}
      ${unsafeCSS(engagedRule)}
    }
  `;
}

/**
 * Hover outline for a control whose hover is otherwise only a fill, which forced colors drop. A
 * focused part is skipped so the keyboard focus ring always wins. `selector` names the hoverable
 * parts without `:hover` (exclude disabled ones in it). The outline is drawn inside the edge, so
 * an `overflow` ancestor never clips it; `outset` places it outside instead.
 */
export function forcedColorsHoverOutline(selector: string, options: { readonly outset?: boolean } = {}): CSSResult {
  const hovered = appendStateUnfocused(selector, ':hover');
  return css`
    @media (forced-colors: active) {
      ${unsafeCSS(hovered)} {
        outline: var(--lr-border-width-thin) solid Highlight;
        outline-offset: ${unsafeCSS(options.outset ? '0' : 'calc(-1 * var(--lr-border-width-thin))')};
      }
    }
  `;
}

/**
 * Paired hover and active outlines for a control whose pointer states are otherwise only fills,
 * which forced colors drop. Focused parts are skipped so the keyboard focus ring always wins.
 */
export function forcedColorsInteractiveOutline(
  selector: string,
  options: { readonly outset?: boolean } = {},
): CSSResult {
  const hovered = appendStateUnfocused(selector, ':hover');
  const active = appendStateUnfocused(selector, ':active');
  return css`
    @media (forced-colors: active) {
      ${unsafeCSS(hovered)} {
        outline: var(--lr-border-width-thin) solid Highlight;
        outline-offset: ${unsafeCSS(options.outset ? '0' : 'calc(-1 * var(--lr-border-width-thin))')};
      }
      ${unsafeCSS(active)} {
        outline: var(--lr-border-width-medium) double Highlight;
        outline-offset: ${unsafeCSS(options.outset ? '0' : 'calc(-1 * var(--lr-border-width-medium))')};
      }
    }
  `;
}

/**
 * Hover, press and keyboard focus outlines for a control that is already filled with `Highlight`
 * because it is selected, pressed or the main action: drawn in `HighlightText`, inside the fill. The unselected
 * siblings take `forcedColorsInteractiveOutline`.
 */
export function forcedColorsSelectedOutline(selector: string): CSSResult {
  return css`
    @media (forced-colors: active) {
      ${unsafeCSS(appendStateUnfocused(selector, ':hover'))} {
        outline: var(--lr-border-width-thin) solid HighlightText;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      ${unsafeCSS(appendStateUnfocused(selector, ':active'))} {
        outline: var(--lr-border-width-medium) double HighlightText;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      ${unsafeCSS(appendFocusVisible(selector))} {
        outline-color: HighlightText;
        ${focusRingOffsetInset}
      }
    }
  `;
}
