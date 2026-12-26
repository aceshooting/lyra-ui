import { activeFill, activeFillTowardText, disabledControl, focusRing, focusRingInset, hoverFill, hoverFillTowardText, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import {
  formControlTextDirection,
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import {
  overlaySurfaceFill,
  overlaySurfaceControlEdge,
  anchoredPopupOpen,
  anchoredPopupReveal,
} from '../../../internal/overlay-surface.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles: CSSResultGroup = [css`
  ${formControlTextDirection}
  [part='limit'] {
    margin: 0;
    padding: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  :host {
    ${blockHost}
    --_lr-locale-picker-trigger-padding-default: var(--lr-space-xs) var(--lr-space-s);
    /* Height and text size come from the ONE shared form-control ladder
       (internal/sizes.styles.ts), not a private copy. It matches both spellings of every tier, so
       size='small' and size='s' resolve identically with no per-component alias rules. */
    --_lr-locale-picker-trigger-min-height-default: var(--lr-form-control-height);
    --_lr-locale-picker-font-size-default: var(--lr-form-control-font-size);
    --_lr-locale-picker-expand-size-default: var(--lr-size-1-75rem);
    --_lr-locale-picker-gap-default: var(--lr-space-xs);
    --_lr-locale-picker-radius-default: var(--lr-form-control-radius);
    /* The shared field focus halo (internal/form-control.styles.ts). Only this private copy is
       declared; the PUBLIC name stays undeclared, so a value set on :root or any ancestor still
       reaches this trigger. */
    --_lr-form-control-focus-shadow: var(
      --lr-form-control-focus-shadow,
      var(--lr-locale-picker-trigger-shadow, none)
    );
    /* --lr-locale-picker-trigger-height is intentionally NOT declared here (as in lr-select): a
       consumer escape hatch read only through the var() fallback on [part='trigger'] below, and
       declaring it would deaden that fallback arm. */
  }
  /* What remains per tier is this component's OWN geometry -- trigger density and the decorative
     expand glyph -- not a form-control height/text ladder. Each tier matches both spellings
     because the shared ladder accepts size='small', and a trigger whose density ignored it would
     be worse than one that never accepted it. */
  :host([size='2xs']) {
    --_lr-locale-picker-trigger-padding-default: var(--lr-size-0-0625rem) var(--lr-space-2xs);
    --_lr-locale-picker-expand-size-default: var(--lr-size-1rem);
  }
  :host([size='xs']) {
    --_lr-locale-picker-trigger-padding-default: var(--lr-size-0-125rem) var(--lr-space-xs);
    --_lr-locale-picker-expand-size-default: var(--lr-size-1rem);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-locale-picker-trigger-padding-default: var(--lr-space-xs) var(--lr-space-xs);
    --_lr-locale-picker-expand-size-default: var(--lr-size-1-25rem);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-locale-picker-trigger-padding-default: var(--lr-space-s) var(--lr-space-m);
  }
  :host([size='xl']) {
    --_lr-locale-picker-trigger-padding-default: var(--lr-space-m) var(--lr-space-l);
  }

  ${formControlChrome}
  ${formControlLabelPlacement}

  ${formControlRequiredMarker}

  [part='trigger'] {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-locale-picker-gap, var(--_lr-locale-picker-gap-default));
    inline-size: 100%;
    min-block-size: var(--lr-locale-picker-trigger-height, var(--lr-locale-picker-trigger-min-height, var(--_lr-locale-picker-trigger-min-height-default)));
    box-sizing: border-box;
    block-size: var(--lr-locale-picker-trigger-height, auto);
    padding: var(--lr-locale-picker-trigger-padding, var(--_lr-locale-picker-trigger-padding-default));
    /* Resting fill and edge as inline var() fallbacks, never :host declarations, so an ancestor or
       :root value still wins -- the same quartet lr-input/lr-textarea already publish. */
    border: var(--lr-border-width-thin) solid
      var(--lr-locale-picker-trigger-border-color, var(--lr-color-border));
    border-radius: var(
      --lr-locale-picker-trigger-radius,
      var(--lr-locale-picker-radius, var(--_lr-locale-picker-radius-default))
    );
    background: var(--lr-locale-picker-trigger-fill, var(--lr-color-surface));
    color: var(--lr-locale-picker-color, inherit);
    font: inherit;
    font-family: var(--lr-locale-picker-font-family, inherit);
    font-size: var(--lr-locale-picker-font-size, var(--_lr-locale-picker-font-size-default));
    box-shadow: var(--lr-locale-picker-trigger-shadow, none);
    text-align: start;
    cursor: pointer;
    /* Hover/active below repaint the fill, and hover also moves the edge whenever
       --lr-locale-picker-trigger-hover-border-color is set, so both channels ease. No local
       reduced-motion override needed -- tokens.styles.ts's shared reduced-motion block already
       flattens --lr-transition-fast under prefers-reduced-motion. */
    ${interactiveTransition}
  }
  [part='trigger']:focus-visible {
    ${focusRing}
  }
  /* The opt-in focus halo, on :focus rather than :focus-visible: the outline above is the
     accessibility answer to KEYBOARD focus and is untouched, while a halo a consumer deliberately
     configured should read on a pointer focus too. Unset it resolves to none. */
  [part='trigger']:focus {
    ${formControlFocusHalo}
  }
  [part='trigger']:where(.flag-only) {
    --_lr-locale-picker-compact-size: max(var(--lr-size-24px), var(--lr-locale-picker-trigger-height, var(--lr-locale-picker-trigger-min-height, var(--_lr-locale-picker-trigger-min-height-default))));
    inline-size: var(--_lr-locale-picker-compact-size);
    block-size: var(--_lr-locale-picker-compact-size);
    min-inline-size: min(var(--lr-icon-button-size), var(--_lr-locale-picker-compact-size));
    min-block-size: min(var(--lr-icon-button-size), var(--_lr-locale-picker-compact-size));
    justify-content: center;
    padding: var(--lr-locale-picker-trigger-padding, 0);
  }
  /* :where() keeps this at (0,1,0), the same weight as the pressed rule below, which therefore
     wins on source order while the trigger is held. Matches lr-select and lr-model-select. */
  :where([part='trigger']):hover:where(:not(:disabled)) {
    background: var(--lr-locale-picker-trigger-hover-bg, var(--lr-color-brand-quiet));
    /* Falls back to this trigger's own resting edge, so an unset hook leaves the hovered border
       exactly where it has always been -- hover has never moved it. */
    border-color: var(
      --lr-locale-picker-trigger-hover-border-color,
      var(--lr-locale-picker-trigger-border-color, var(--lr-color-border))
    );
  }
  /* The hover tint one shared step further toward the text colour, in the identical
     :where()/:not(:disabled) wrapping, so it ties with the hover rule above -- source order hands
     the press the win -- and never fires on a disabled trigger. */
  :where([part='trigger']):active:where(:not(:disabled)) {
    background: ${activeFill('var(--lr-locale-picker-trigger-hover-bg, var(--lr-color-brand-quiet))')};
  }
  /* Appearance treatments. outlined is the base rule above, so the others restate only what
     changes: same box, border width and radius; only fill, edge and (for accent) text colour move.
     They sit before the open and disabled rules, which tie on specificity and win on source order. */
  :host([appearance='filled']) [part='trigger'] {
    background: var(--lr-locale-picker-trigger-fill, var(--lr-color-surface-raised));
    border-color: var(--lr-locale-picker-trigger-border-color, transparent);
  }
  :host([appearance='filled-outlined']) [part='trigger'] {
    background: var(--lr-locale-picker-trigger-fill, var(--lr-color-surface-raised));
  }
  :host([appearance='accent']) [part='trigger'] {
    background: var(--lr-locale-picker-trigger-fill, var(--lr-color-brand));
    border-color: var(--lr-locale-picker-trigger-border-color, transparent);
    color: var(--lr-locale-picker-color, var(--lr-color-on-brand));
  }
  :host([appearance='accent']) [part='trigger'] [part='expand-icon'] {
    color: inherit;
  }
  /* plain is lr-icon-button's plain action: no fill and no edge at rest, and hover/press mixed
     from the same resting surface lr-icon-button mixes from, through the same theme inputs. Each
     state resolves its own private var (the public hooks folded inside it) and the rules below read
     it bare. The base of the mix is this trigger's own resting fill when a theme sets one, so a
     retuned fill keeps its identity under the pointer, exactly as icon-action.styles.ts does. */
  :host([appearance='plain']) {
    --_lr-locale-picker-plain-base: var(--lr-locale-picker-trigger-fill, var(--lr-icon-button-bg, var(--lr-color-surface)));
    --_lr-locale-picker-plain-fill: var(--lr-locale-picker-trigger-fill, var(--lr-icon-button-bg, transparent));
    --_lr-locale-picker-plain-edge: var(--lr-locale-picker-trigger-border-color, transparent);
    --_lr-locale-picker-plain-hover-fill: var(
      --lr-locale-picker-trigger-hover-bg,
      var(--lr-icon-button-hover-bg, ${hoverFill('var(--_lr-locale-picker-plain-base)')})
    );
    --_lr-locale-picker-plain-hover-edge: var(
      --lr-locale-picker-trigger-hover-border-color,
      var(--_lr-locale-picker-plain-edge)
    );
    --_lr-locale-picker-plain-active-fill: var(
      --lr-icon-button-active-bg,
      ${activeFill('var(--lr-locale-picker-trigger-hover-bg, var(--_lr-locale-picker-plain-base))')}
    );
  }
  :host([appearance='plain']) [part='trigger'] {
    background: var(--_lr-locale-picker-plain-fill);
    border-color: var(--_lr-locale-picker-plain-edge);
  }
  /* Every appearance restates the pointer feedback: the treatments above out-specify the shared
     (0,1,0) hover and press rules, so otherwise only outlined would keep a pointer affordance. */
  :host([appearance='filled']) :where([part='trigger']):hover:where(:not(:disabled)),
  :host([appearance='filled-outlined']) :where([part='trigger']):hover:where(:not(:disabled)) {
    background: var(--lr-locale-picker-trigger-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-locale-picker-trigger-hover-border-color,
      var(--lr-locale-picker-trigger-border-color, transparent)
    );
  }
  /* filled-outlined repeats after the group: its resting edge is the shared border token rather
     than transparent, so its unset hover fallback has to be that token. */
  :host([appearance='filled-outlined']) :where([part='trigger']):hover:where(:not(:disabled)) {
    border-color: var(
      --lr-locale-picker-trigger-hover-border-color,
      var(--lr-locale-picker-trigger-border-color, var(--lr-color-border))
    );
  }
  :host([appearance='filled']) :where([part='trigger']):active:where(:not(:disabled)),
  :host([appearance='filled-outlined']) :where([part='trigger']):active:where(:not(:disabled)) {
    background: ${activeFill('var(--lr-locale-picker-trigger-hover-bg, var(--lr-color-brand-quiet))')};
  }
  /* The loud fill has no quieter tint to move to, so it shifts toward the theme mix partner. */
  :host([appearance='accent']) :where([part='trigger']):hover:where(:not(:disabled)) {
    background: var(--lr-locale-picker-trigger-hover-bg, ${hoverFill('var(--lr-locale-picker-trigger-fill, var(--lr-color-brand))')});
    border-color: var(
      --lr-locale-picker-trigger-hover-border-color,
      var(--lr-locale-picker-trigger-border-color, transparent)
    );
  }
  :host([appearance='accent']) :where([part='trigger']):active:where(:not(:disabled)) {
    background: ${activeFill('var(--lr-locale-picker-trigger-hover-bg, var(--lr-locale-picker-trigger-fill, var(--lr-color-brand)))')};
  }
  :host([appearance='plain']) :where([part='trigger']):hover:where(:not(:disabled)) {
    background: var(--_lr-locale-picker-plain-hover-fill);
    border-color: var(--_lr-locale-picker-plain-hover-edge);
  }
  :host([appearance='plain']) :where([part='trigger']):active:where(:not(:disabled)) {
    background: var(--_lr-locale-picker-plain-active-fill);
  }
  :host([open]) [part='trigger'] {
    border-color: var(--lr-locale-picker-open-border-color, var(--lr-color-brand));
    ${formControlFocusHalo}
  }
  :host(:disabled) [part='trigger'] {
    ${disabledControl}
  }

  [part='trigger-flag'] {
    flex: 0 0 auto;
    font-size: var(--lr-locale-picker-trigger-flag-size, inherit);
  }

  .trigger-label {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part='expand-icon'] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--lr-color-text-quiet);
    min-inline-size: min(var(--lr-icon-button-size), var(--lr-locale-picker-expand-size, var(--_lr-locale-picker-expand-size-default)));
    min-block-size: min(var(--lr-icon-button-size), var(--lr-locale-picker-expand-size, var(--_lr-locale-picker-expand-size-default)));
    line-height: var(--lr-line-height-none);
  }
  [part='expand-icon'] svg {
    transform: rotate(90deg);
  }

  /* Retain layout during the outgoing transition. Once it settles, [hidden] removes the closed
     listbox from layout so its stale fixed-position box cannot enlarge an ancestor's scrollable
     overflow. */
  [part='listbox'][hidden] {
    display: none;
  }
  [part='listbox'] {
    position: fixed;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    box-sizing: border-box;
    max-block-size: min(var(--lr-size-18rem), var(--lr-positioner-available-block-size, var(--lr-size-18rem)));
    overflow-block: auto;
    overflow-inline: hidden;
    inline-size: max-content;
    min-inline-size: min(var(--lr-locale-picker-listbox-min-inline-size, var(--lr-size-12rem)), var(--lr-popover-viewport-clamp), var(--lr-positioner-available-inline-size, var(--lr-size-28rem)), var(--lr-size-28rem));
    max-inline-size: min(var(--lr-popover-viewport-clamp), var(--lr-positioner-available-inline-size, var(--lr-size-28rem)), var(--lr-size-28rem));
    padding: var(--lr-locale-picker-listbox-padding, var(--lr-space-xs));
    /* Fill and edge from the shared overlay-surface family
       (internal/overlay-surface.styles.ts). The radius arm stays this component's own hook, with
       the family only as its middle fallback: a component-scoped override still wins over the
       shared name, which is the alias-not-rename rule applied to Lyra's own prior spelling. */
    ${overlaySurfaceFill}
    ${overlaySurfaceControlEdge}
    background: var(--lr-locale-picker-listbox-bg, var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high))));
    --_lr-glass-surface-fill: var(--lr-locale-picker-listbox-bg, var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high))));
    border-color: var(--lr-locale-picker-listbox-border-color, var(--lr-overlay-border, var(--_lr-overlay-edge, var(--lr-color-border))));
    border-radius: var(
      --lr-locale-picker-radius,
      var(--lr-overlay-radius, var(--_lr-locale-picker-radius-default))
    );
    /* Anchored overlay: a positioner-placed listbox floating over page content, not a modal layer. */
    box-shadow: var(--lr-locale-picker-shadow, var(--lr-overlay-shadow-anchored, var(--lr-shadow-m)));
    font-family: var(--lr-locale-picker-font-family, inherit);
    ${anchoredPopupReveal}
  }
  :host([open]) [part='listbox'] {
    ${anchoredPopupOpen}
  }
  @media (prefers-reduced-motion: reduce) {
    [part='listbox'] {
      transition: none !important;
    }
  }

  [part='search-input'] {
    position: sticky;
    inset-block-start: 0;
    z-index: var(--lr-layer-content);
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: max(var(--lr-icon-button-size), var(--lr-form-control-height));
    margin-block-end: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-locale-picker-radius, var(--_lr-locale-picker-radius-default));
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    text-align: start;
    ${interactiveTransition}
  }
  /* no-pressed-state: pressing this text filter places a caret or selects text; it does not
     activate an option. Keyboard engagement is shown by the focus ring below. */
  [part='search-input']:where(:hover:not(:disabled)) {
    border-color: var(--lr-color-brand);
  }
  [part='search-input']:focus-visible {
    ${focusRingInset}
  }
  [part='empty'] {
    padding: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
  }

  [part='option'] {
    display: flex;
    align-items: center;
    gap: var(--lr-locale-picker-gap, var(--_lr-locale-picker-gap-default));
    inline-size: 100%;
    box-sizing: border-box;
    min-block-size: max(var(--lr-size-3rem), var(--lr-form-control-height-m), var(--lr-form-control-height));
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-locale-picker-radius, var(--_lr-locale-picker-radius-default));
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
    /* Hover/active/data-active below only ever repaint background, so background-color is all
       this needs; without it this option's fill snaps while lr-button/lr-copy-button/
       lr-icon-button ease. No local reduced-motion override needed -- tokens.styles.ts's shared
       reduced-motion block already flattens --lr-transition-fast to 0.001ms under prefers-reduced-motion. */
    ${interactiveTransition}
  }
  [part='option']:hover {
    background: var(
      --lr-locale-picker-option-active-bg,
      var(--lr-color-brand-quiet)
    );
  }
  [part='option'][data-active] {
    background: var(--lr-locale-picker-option-active-bg, var(--lr-color-brand-quiet));
  }
  /* Mixing the hover tint itself (not the bare token) keeps a consumer who retinted
     --lr-locale-picker-option-active-bg in charge of both states. */
  [part='option']:active {
    background: ${activeFill('var(--lr-locale-picker-option-active-bg, var(--lr-color-brand-quiet))')};
  }
  [part='option'][aria-selected='true'] {
    border-color: var(--lr-locale-picker-option-selected-border-color, var(--lr-color-brand));
    color: var(--lr-locale-picker-option-selected-color, var(--lr-color-brand));
    font-weight: var(--lr-locale-picker-option-selected-font-weight, var(--lr-font-weight-semibold));
  }
  @media (forced-colors: active) {
    :where([part='trigger']):hover:where(:not(:disabled, :focus-visible)) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    /* Complete on its own, and repeated over the focus ring: a keyboard press is not hovered, so
       nothing else supplies the colour, and the ring's own rule outranks a bare :active. */
    :where([part="trigger"]):active:where(:not(:disabled)),
    [part='trigger']:focus-visible:active:where(:not(:disabled)) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    /* Forced colors flatten the option and Retry hover and press fills, so each gets an outline. */
    [part="option"]:hover:where(:not(:focus-visible)),
    [part="option"][data-active] {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part="option"]:active:where(:not(:focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='load-retry']:hover:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='load-retry']:active:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part="option"][aria-selected="true"] {
      border-color: Highlight;
      border-style: double;
    }
  }
  [part='option-flag'] {
    flex: 0 0 auto;
  }
  [part='option-label'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    overflow: hidden;
  }
  [part='option-label'] span:first-child {
    overflow-wrap: anywhere;
    white-space: normal;
  }
  [part='option-tag'] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  /* Elevate quiet locale tags over the tinted brand-quiet ground to preserve WCAG AA contrast. */
  [part='option']:is(:hover, :active, [data-active]) [part='option-tag'] {
    color: var(--lr-color-text);
  }

  [part='load-status'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    margin-block-start: var(--lr-space-xs);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  /* A failed load is an error, not a neutral notice, so it takes the danger foreground -- as
     lr-emoji-picker's load-error does. The retry button keeps its own text colour. */
  [part='load-status'][data-failed] {
    color: var(--lr-color-danger);
  }
  [part='load-retry'] {
    ${iconHitTarget}
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='load-retry']:where(:hover:not(:disabled)) {
    background: ${hoverFillTowardText('var(--lr-color-surface)')};
  }
  [part='load-retry']:where(:active:not(:disabled)) {
    background: ${activeFillTowardText('var(--lr-color-surface)')};
  }
  [part='load-retry']:focus-visible {
    ${focusRing}
  }
  [part='load-retry']:where(:disabled) {
    ${disabledControl}
  }

  [part='form-control'],
  [part='form-control-label'],
  [part='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }

  ${formControlInvalidBorder(css`[part='trigger']`)}
  ${formControlTouchFontFloor(css`[part='search-input']`)}
`, glassScrollLayerStyles, glassIndependentRootStyles, ...glassSurfaceFor('[part="listbox"]', true)];
