import { anchoredPopupReveal, anchoredPopupOpen } from '../../../internal/overlay-surface.styles.js';
import { forcedColorsInsetFocus, forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, focusRingInsetOffset, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import {
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlLabelDisplay,
  formControlLabelTypography,
  formControlRequiredMarker,
  formControlRowActionFill,
  formControlSupportingText,
} from '../../../internal/form-control.styles.js';
import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

const rowActionFill = formControlRowActionFill(css`--lr-time-input-control-height`);

export const styles: CSSResultGroup = [css`
  :host {
    ${blockHost}
    --_lr-time-input-border-color-default: var(--_lr-form-control-border-color);
    --_lr-time-input-fill-default: var(--_lr-form-control-fill);
    --_lr-time-input-color-default: var(--lr-color-text);
    --_lr-time-input-control-min-height-default: var(--lr-form-control-height);
    /* --lr-time-input-control-height is deliberately NOT declared here: it is read only through
       the two var() fallbacks on [part~='time-input'] below, and declaring any value (even 'auto')
       would make those arms unreachable, turning --lr-time-input-control-min-height into dead
       code. Same contract as lr-input/lr-date-input, whose pair this mirrors. */
    /* The shared field focus halo (internal/form-control.styles.ts). Only this private copy is
       declared; the PUBLIC name stays undeclared, so a value set on :root or any ancestor still
       reaches this row while the halo itself is painted in one place for every field. */
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
  }

  [part~='form-control-label'] {
    ${formControlLabelTypography()}
    ${blockHost}
    margin-block-end: var(--lr-form-control-label-gap, var(--lr-space-xs));
    overflow-wrap: anywhere;
  }
`,
  formControlRequiredMarker,
  formControlLabelDisplay,
  css`
  [part~='time-input'] {
    display: flex;
    align-items: center;
    inline-size: 100%;
    min-block-size: var(
      --lr-time-input-control-height,
      var(
        --lr-time-input-control-min-height,
        var(--_lr-time-input-control-min-height-default)
      )
    );
    /* Pinned only when --lr-time-input-control-height is set; 'auto' otherwise, so the row keeps
       growing to fit its own segments. */
    block-size: var(--lr-time-input-control-height, auto);
    gap: var(--lr-time-input-gap, var(--lr-form-control-gap));
    padding-inline-start: var(--lr-time-input-padding-inline-start, var(--lr-form-control-padding-inline));
    padding-inline-end: var(--lr-time-input-padding-inline-end, var(--lr-form-control-padding-inline));
    border: var(--lr-border-width-thin) solid
      var(--lr-time-input-border-color, var(--_lr-time-input-border-color-default));
    border-radius: var(--lr-time-input-radius, var(--lr-form-control-radius));
    background: var(--lr-time-input-fill, var(--_lr-time-input-fill-default));
    color: var(--lr-time-input-color, var(--_lr-time-input-color-default));
    font: inherit;
    font-size: var(--_lr-field-font-size, var(--lr-form-control-font-size));
  }
`,
  formControlAppearance,
  css`  :host([pill]) [part~='time-input'] {
    border-radius: var(--lr-time-input-radius, var(--lr-radius-pill));
  }
  :host([open]) [part~='time-input'],
  [part~='time-input']:focus-within {
    border-color: var(--lr-time-input-focus-border-color, var(--lr-color-brand));
    /* Transparent until forced colours paint it: there the brand border alone is too thin a
       focus cue, as in lr-combobox. */
    outline: var(--lr-border-width-medium) solid transparent;
    /* Additive: the brand border above is the accessibility answer to focus and stays exactly as it
       was. Unset, the halo resolves to none, so this paints nothing by default. */
    ${formControlFocusHalo}
  }
  :host(:disabled) [part~='time-input'] {
    ${disabledControl}
  }

  [part='start'],
  [part='end'] {
    flex: 0 1 auto;
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 50%;
    overflow: hidden;
    color: var(--lr-color-text-quiet);
  }
  /* Icon or image adornments keep their size: only text content shrinks and ellipsizes, so an
     icon is never clipped by a long neighbouring adornment. */
  [part='start']:where([data-textless]),
  [part='end']:where([data-textless]) {
    flex-shrink: 0;
  }
  [part='start'] slot,
  [part='end'] slot,
  [part='start'] slot::slotted(*),
  [part='end'] slot::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part='input'] {
    flex: 1 1 auto;
    display: inline-flex;
    align-items: baseline;
    /* Time segments always read left-to-right (hour:minute, then period) even in RTL layouts;
       under RTL the whole segment cluster aligns to the inline-start (right) edge below. */
    direction: ltr;
    min-inline-size: 0;
    outline: none;
  }
  :host(:dir(rtl)) [part='input'] {
    justify-content: flex-end;
  }
  [part='segment'] {
    display: inline-flex;
    justify-content: center;
    min-inline-size: var(--lr-size-2-5ch);
    padding-block: var(--lr-space-2xs);
    padding-inline: var(--lr-space-2xs);
    border-radius: var(--lr-radius-xs);
    color: inherit;
    cursor: text;
    font-variant-numeric: tabular-nums;
    ${interactiveTransition}
    user-select: none;
  }
  /* :host(:not(:disabled)), not [part='segment']:not(:disabled) -- a segment is
     <span part="segment" role="spinbutton">, which can never itself match :disabled. As a
     form-associated custom element (static formAssociated = true), the host's :disabled/:enabled
     state comes from its own disabled content attribute *or* an ancestor <fieldset disabled>'s
     cascade -- the same gating as lr-time-range's [part^='handle']:hover. */
  :host(:not(:disabled)) [part='segment']:hover:where(:not(:focus-visible)) {
    background: var(--lr-time-input-segment-hover-bg, var(--lr-color-brand-quiet));
  }
  :host(:not(:disabled)) [part='segment']:active {
    background: var(
      --lr-time-input-segment-active-bg,
      ${activeFill('var(--lr-time-input-segment-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part='segment']:focus-visible {
    ${focusRing}
    background: var(--lr-time-input-segment-focus-bg, var(--lr-time-input-segment-hover-bg, var(--lr-color-brand-quiet)));
  }
  [part='segment'][data-empty] {
    color: var(--lr-time-input-placeholder-color, var(--lr-time-input-action-color, var(--lr-color-text-quiet)));
  }
  :host(:disabled) [part='segment'] {
    cursor: not-allowed;
  }
  [part='segment-literal'] {
    color: var(--lr-color-text-quiet);
    user-select: none;
  }

  [part='clear-button'],
  [part='expand-button'] {
    flex: 0 0 auto;
    display: inline-flex;
    /* Fit both actions between the row borders, as in the adjacent date field. */
    --_lr-time-input-action-size: max(var(--lr-size-24px), min(var(--lr-icon-button-size), calc(var(--lr-form-control-height) - 2 * var(--lr-border-width-thin))));
    min-inline-size: var(--lr-time-input-action-inline-size, var(--_lr-time-input-action-size));
    min-block-size: var(--_lr-time-input-action-size);
    ${rowActionFill}
    padding: var(--lr-space-2xs);
    border: none;
    border-radius: var(--lr-form-control-radius);
    background: transparent;
    color: var(--lr-time-input-action-color, var(--lr-color-text-quiet));
    cursor: pointer;
    font: inherit;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='expand-button'] {
    min-inline-size: var(
      --lr-time-input-expand-button-size,
      var(--lr-time-input-action-inline-size, var(--_lr-time-input-action-size))
    );
    min-block-size: var(--lr-time-input-expand-button-size, var(--_lr-time-input-action-size));
  }
  [part='clear-button']:not(:disabled):hover,
  [part='expand-button']:not(:disabled):hover {
    color: var(--lr-time-input-action-hover-color, var(--lr-color-text));
    background: var(--lr-time-input-action-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='clear-button']:not(:disabled):active,
  [part='expand-button']:not(:disabled):active {
    background: var(
      --lr-time-input-action-active-bg,
      ${activeFill('var(--lr-time-input-action-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part='clear-button']:focus-visible,
  [part='expand-button']:focus-visible {
    ${focusRing}
  }
  [part='clear-button']:disabled,
  [part='expand-button']:disabled {
    ${disabledControl}
  }
  /* The disabled row is dimmed as a whole; only a readonly one leaves this to the buttons. */
  :host(:disabled) [part='clear-button']:disabled,
  :host(:disabled) [part='expand-button']:disabled {
    opacity: 1;
  }
  [part='expand-icon'] {
    display: inline-flex;
    transform: rotate(90deg);
    transition: transform var(--lr-transition-fast);
  }
  :host([open]) [part='expand-icon'] {
    transform: rotate(-90deg);
  }

  /* Retain layout during the outgoing [data-hidden] transition. Once it settles, [hidden]
     removes the closed popup from layout so its stale fixed-position box cannot enlarge an
     ancestor's scrollable overflow. */
  [part='popup'] {
    position: fixed;
    --_lr-time-input-popup-surface: var(--lr-overlay-surface, var(--lr-color-surface-raised));
    --_lr-glass-surface-fill: var(--_lr-time-input-popup-surface);
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    inline-size: max-content;
    max-inline-size: var(--lr-positioner-available-inline-size);
    max-block-size: var(--lr-positioner-available-block-size);
    overflow: auto;
    padding: var(--lr-time-input-popup-padding, var(--lr-space-s));
    /* Anchored overlay: a positioner-placed picker panel floating over page content, not a modal
       layer. It reads the shared overlay-surface family (internal/overlay-surface.styles.ts), so
       one ancestor declaration retints this panel along with every other popup. Its UNSET fill
       deliberately stays --lr-color-surface-raised instead of the family default
       --lr-color-surface-overlay: the panel is a dense grid of time cells dropped from a field,
       and the raised tone is what separates it from the field's own fill, while
       --lr-color-surface-overlay resolves to the plain page surface in light mode and would erase
       that separation. The dark-mode defect the family exists to fix does not reach here either --
       the raised tone is already distinct from the dark page surface, so this panel never read as
       a hole. Radius and elevation take the family's own defaults unchanged; the edge keeps the
       control tier, as every form control's own popup does (overlay-surface.styles.ts). */
    border: var(--lr-border-width-thin) solid
      var(--lr-overlay-border, var(--lr-color-border));
    border-radius: var(--lr-overlay-radius, var(--lr-radius-container));
    background: var(--_lr-time-input-popup-surface);
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    color: var(--lr-color-text);
    ${anchoredPopupReveal}
    pointer-events: none;
    transition-duration: var(--_lr-motion-duration, var(--hide-duration, var(--lr-duration-fast)));
  }
  [part='popup']:not([data-hidden]) {
    ${anchoredPopupOpen}
    pointer-events: auto;
    transition-duration: var(--_lr-motion-duration, var(--show-duration, var(--lr-duration-fast)));
  }
  [part='columns'] {
    display: flex;
    align-items: stretch;
    inline-size: max-content;
    gap: var(--lr-space-xs);
  }
  /* Keep picker columns aligned with the left-to-right segment order under RTL without flipping
     the popup scrollport's overflow direction. */
  :host(:dir(rtl)) [part='columns'] {
    flex-direction: row-reverse;
  }
  [part='column'] {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: none;
    inline-size: var(--column-width, calc(var(--lr-size-1em) * 3));
    max-block-size: calc(var(--column-item-height, calc(var(--lr-size-1em) * 2.25)) * 6);
    overflow-block: auto;
    overflow-inline: hidden;
    overscroll-behavior: contain;
    /* Opt-in theme-level scrollbar hooks (see internal/tokens.styles.ts) -- each reads
       --lr-theme-scrollbar-* directly, with this column's own previous literal as the fallback, so
       nothing changes for a consumer who never sets the theme input. */
    scrollbar-width: var(--lr-theme-scrollbar-width, thin);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }
  [part~='column-item'] {
    flex: 0 0 var(--column-item-height, calc(var(--lr-size-1em) * 2.25));
    display: flex;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--column-width, var(--lr-icon-button-size));
    min-block-size: var(--column-item-height, var(--lr-icon-button-size));
    padding-inline: var(--lr-space-xs);
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-variant-numeric: tabular-nums;
    ${interactiveTransition}
  }
  :where([part~='column-item']):hover {
    background: var(--lr-time-input-column-hover-bg, var(--lr-color-brand-quiet));
  }
  :where([part~='column-item']):active {
    background: var(
      --lr-time-input-column-active-bg,
      ${activeFill('var(--lr-time-input-column-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  :where([part~='column-item']):focus-visible {
    /* Column scrollports clip an outward ring; preserve its full width inside the option. */
    ${focusRingInsetOffset}
  }
  [part~='column-item-selected'] {
    background: var(--lr-time-input-column-selected-bg, var(--lr-color-brand));
    color: var(--lr-time-input-column-selected-color, var(--lr-color-on-brand));
    font-weight: var(--lr-time-input-column-selected-font-weight, var(--lr-font-weight-semibold));
  }
  :where([part~='column-item-selected']):hover {
    background: var(
      --lr-time-input-column-selected-hover-bg,
      ${hoverFill('var(--lr-time-input-column-selected-bg, var(--lr-color-brand))')}
    );
  }
  :where([part~='column-item-selected']):active {
    background: var(
      --lr-time-input-column-selected-active-bg,
      ${activeFill('var(--lr-time-input-column-selected-bg, var(--lr-color-brand))')}
    );
  }
  /* Forced colours flatten the selected fill into the column; the system selection pair keeps the
     selected option distinguishable. It follows the pointer rules above so a hovered or pressed
     selected option keeps the pair instead of an author mix. */
  @media (forced-colors: active) {
    [part~='column-item-selected'],
    [part~='column-item-selected']:hover,
    [part~='column-item-selected']:active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
    [part~='column-item-selected']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
  ${forcedColorsInsetFocus("[part~='column-item-selected']")}
  [part='now-button'] {
    inline-size: 100%;
    min-block-size: var(--lr-icon-button-size);
    margin-block-start: var(--lr-space-s);
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: transparent;
    color: inherit;
    cursor: pointer;
    font: inherit;
    ${interactiveTransition}
  }
  [part='now-button']:not(:disabled):hover {
    background: var(--lr-time-input-action-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='now-button']:not(:disabled):active {
    background: var(
      --lr-time-input-action-active-bg,
      ${activeFill('var(--lr-time-input-action-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part='now-button']:focus-visible {
    ${focusRing}
  }
  [part='now-button']:disabled {
    ${disabledControl}
  }
`,
  formControlSupportingText,
  glassScrollLayerStyles, glassIndependentRootStyles, ...glassSurfaceFor('[part~="popup"]', true), css`
  ${formControlInvalidBorder(css`[part~='time-input']`)}
  ${forcedColorsInteractiveOutline("[part='clear-button']:not(:disabled), [part='expand-button']:not(:disabled), [part='now-button']:not(:disabled), :host(:not(:disabled)) [part='segment'], [part~='column-item']:not([part~='column-item-selected'])")}
  @media (forced-colors: active) {
    :host(:disabled) [part~='time-input'] {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
    [part='clear-button']:disabled,
    [part='expand-button']:disabled,
    [part='now-button']:disabled {
      opacity: 1;
      color: GrayText;
    }
    [part='now-button']:disabled {
      border-color: GrayText;
    }
  }
`,
  formControlLabelPlacement];
