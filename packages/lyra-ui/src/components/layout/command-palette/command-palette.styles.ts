import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, focusRingInset, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';
import { dataStateRetryStyles } from '../../../internal/data-state-renderer.styles.js';
export const styles: CSSResultGroup = [css`
  :host {
    display: contents;
    --_lr-command-palette-z-index: var(
      --lr-overlay-stack-index,
      var(--lr-layer-modal)
    );
    --_lr-command-palette-max-inline-size: var(--lr-size-48rem);
    --_lr-command-palette-max-block-size: 70vh;
    --_lr-command-palette-list-max-block-size: 50vh;
    --_lr-command-palette-offset-block-start: 12vh;
    --_lr-command-palette-row-height: var(--lr-size-3rem);
    --_lr-command-palette-group-height: var(--lr-size-2rem);
  }
  [part="backdrop"] {
    position: fixed;
    inset: 0;
    z-index: var(
      --lr-command-palette-z-index,
      var(--_lr-command-palette-z-index)
    );
    display: grid;
    place-items: start center;
    box-sizing: border-box;
    /* The offset still wins wherever it is larger than a device's safe-area inset. */
    padding-block-start: max(
      var(
        --lr-command-palette-offset-block-start,
        var(--_lr-command-palette-offset-block-start)
      ),
      var(--lr-safe-area-top)
    );
    padding-block-end: var(--lr-safe-area-bottom);
    padding-inline: var(--lr-safe-area-inline-start) var(--lr-safe-area-inline-end);
    background: var(--lr-color-overlay);
  }
  [part="dialog"] {
    position: relative;
    inline-size: min(
      var(
        --lr-command-palette-max-inline-size,
        var(--_lr-command-palette-max-inline-size)
      ),
      calc(100vw - 2 * var(--lr-space-l))
    );
    min-inline-size: 0;
    max-inline-size: 100%;
    max-block-size: var(
      --lr-command-palette-max-block-size,
      var(--_lr-command-palette-max-block-size)
    );
    /* A column, so the result list gives up height to the search row, limit notice and status
       instead of being clipped when the dialog is shorter than the list's own maximum. */
    display: flex;
    flex-direction: column;
    overflow: hidden;
    /* Modal-panel surface, not the page surface -- in dark mode the two are the same near-black
       and the palette would read as a scrim with a floating list on it. */
    --_lr-overlay-surface: var(--lr-color-surface-container-highest);
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-highest)));
    ${overlaySurface}
    /* Modal layer, top step: the palette floats free on all four edges over its own scrim,
       exactly like a centered lr-dialog. */
    box-shadow: var(--lr-overlay-shadow-modal, var(--lr-shadow-xl));
    color: var(--lr-color-text);
  }
  [part="search"] {
    flex: none;
    display: flex;
    align-items: center;
    min-inline-size: 0;
    gap: var(--lr-command-palette-search-gap, var(--lr-space-s));
    padding: var(--lr-command-palette-search-padding, var(--lr-space-m));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  [part="input"] {
    flex: 1;
    min-inline-size: 0;
    /* Both knobs resolve to the field's shipped behaviour when the consumer sets neither: an auto
       minimum height and the text size inherited through the font shorthand below. The shorthand
       stays first so it keeps pinning every other font longhand to the inherited value. */
    min-block-size: var(--lr-command-palette-search-min-height, auto);
    border: 0;
    outline: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--lr-command-palette-search-font-size, inherit);
  }
  [part="input"]:focus-visible {
    ${focusRing}
    border-radius: var(--lr-radius-xs);
  }
  [part="input"]::placeholder {
    color: var(--lr-color-text-quiet);
    opacity: 1;
  }
  [part="input"]::-webkit-search-cancel-button,
  [part="input"]::-webkit-search-decoration {
    -webkit-appearance: none;
    appearance: none;
    display: none;
  }
  /* Replaces the native ::-webkit-search-cancel-button suppressed above -- same "opt-out chrome
     needs a rendered replacement" contract lr-input's own [part='clear-button'] documents. */
  [part="clear-button"] {
    flex: 0 0 auto;
    display: inline-flex;
    ${iconHitTarget}
    border: 0;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    cursor: pointer;
    color: var(--lr-color-text-quiet);
    padding: var(--lr-space-xs);
    /* Anchors the 1em close-icon SVG to the ambient/inherited font size -- without it, a <button>'s
       UA stylesheet default font size (not the icon scale) wins, undersizing the glyph. */
    font: inherit;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
    ${iconCentring}
  }
  [part="clear-button"]:hover {
    color: var(--lr-color-text);
  }
  [part="clear-button"]:active {
    color: var(--lr-color-text);
    background: ${activeFill('var(--lr-color-surface)')};
  }
  [part="clear-button"]:focus-visible {
    ${focusRingInset}
  }
  [part="list"] {
    position: relative;
    flex: 1 1 auto;
    min-block-size: 0;
    max-block-size: var(
      --lr-command-palette-list-max-block-size,
      var(--_lr-command-palette-list-max-block-size)
    );
    overflow-x: hidden;
    overflow-y: auto;
    padding: var(--lr-space-xs);
  }
  [part="list-spacer"] {
    position: relative;
    min-inline-size: 0;
  }
  [part="command-group"] {
    display: contents;
  }
  [part="group"] {
    position: absolute;
    inset-inline: 0;
    block-size: var(
      --lr-command-palette-group-height,
      var(--_lr-command-palette-group-height)
    );
    box-sizing: border-box;
    overflow: hidden;
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="command"] {
    position: absolute;
    inset-inline: 0;
    display: flex;
    align-items: center;
    min-inline-size: 0;
    block-size: var(
      --lr-command-palette-row-height,
      var(--_lr-command-palette-row-height)
    );
    box-sizing: border-box;
    /* A shortcut takes at most 40%. Fit the icon and up to three gaps in the rest. */
    column-gap: clamp(0px, (60% - var(--lr-size-1-25rem)) / 3, var(--lr-space-s));
    inline-size: 100%;
    overflow: hidden;
    padding: var(--lr-space-s);
    border: 0;
    border-radius: var(--lr-radius);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    text-decoration: none;
    cursor: pointer;
    ${interactiveTransition}
  }
  :where([part="command"]):hover:where(:not(:disabled)) {
    background: var(
      --lr-command-palette-active-bg,
      var(--lr-color-brand-quiet)
    );
  }
  /* Same fill as hover, a consumer's own --lr-command-palette-active-bg included, mixed further
     toward --lr-color-mix-partner for a deeper step of the same highlight. Kept at the hover
     rule's zeroed specificity so the two tie and source order hands this one the press. */
  :where([part="command"]):active:where(:not(:disabled)) {
    background: ${activeFill('var(--lr-command-palette-active-bg, var(--lr-color-brand-quiet))')};
  }
  /* Inline var() fallback rather than a :host-declared property, so a consumer can set it on any
     ancestor without a :host declaration shadowing it. ::part(command)[data-active='true'] is
     invalid CSS (an attribute selector cannot follow ::part), so highlighting the active row used
     to mean hijacking the shared --lr-color-brand-quiet token and repainting every other reader.
     Unset, this falls back to that token, so the rendering is unchanged. */
  [part="command"][data-active="true"] {
    background: var(
      --lr-command-palette-active-bg,
      var(--lr-color-brand-quiet)
    );
  }
  /* The held fill takes precedence when the pointer presses the keyboard-active option. */
  [part="command"][data-active="true"]:active:where(:not(:disabled)) {
    background: ${activeFill('var(--lr-command-palette-active-bg, var(--lr-color-brand-quiet))')};
  }
  [part="command"]:disabled {
    ${disabledControl}
  }
  [part="icon"] {
    display: inline-flex;
    align-items: center;
    flex: none;
    block-size: var(--lr-size-1em);
    max-inline-size: var(--lr-size-1-25rem);
  }
  [part="label"],
  [part="description"],
  [part="shortcut"] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="description"] {
    flex: auto;
    color: inherit;
    font-size: var(--lr-font-size-sm);
  }
  [part="shortcut"] {
    /* Even fractional flex shrink can clip a short hint. Cap long hints independently. */
    flex: none;
    max-inline-size: 40%;
    color: inherit;
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
  }
  ${dataStateRetryStyles}
  [part="retry-button"] {
    ${iconHitTarget}
  }
  [part="retry-button"]:hover {
    text-decoration: underline;
    border-color: var(--lr-color-brand);
  }
  [part="retry-button"]:active {
    border-color: ${activeFill('var(--lr-color-brand)')};
  }
  [part="empty"], [part="status"] {
    flex: none;
    padding: var(--lr-space-l);
    color: var(--lr-color-text-quiet);
    text-align: center;
    overflow-wrap: anywhere;
  }
  [part="status"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-s);
  }

`, glassIndependentRootStyles, ...glassSurfaceFor('[part="dialog"]'), css`
  @media (forced-colors: active) {
    [part="command"][data-active="true"] {
      outline: var(--lr-border-width-medium) solid currentColor;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
      font-weight: var(--lr-font-weight-semibold);
    }
  }
  ${forcedColorsInteractiveOutline('[part="command"]:not(:disabled):not([data-active="true"]), [part="clear-button"]')}

  [part='limit'] {
    flex: none;
    margin: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  ${formControlTouchFontFloor(css`[part="input"]`, css`var(--lr-command-palette-search-font-size, 100%)`)}
`];
