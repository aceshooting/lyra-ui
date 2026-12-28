import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disclosureChevron, focusRingInset, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
  }
  /* On the parts, so that a token set with ::part() on one of them applies. */
  [part="select-all-control"],
  [part="checkbox"] {
    --_lr-source-picker-checked-border: var(--lr-source-picker-checked-border-color, var(--lr-color-brand));
    --_lr-source-picker-mixed-bg: var(--lr-source-picker-mixed-bg, color-mix(in srgb, var(--lr-color-brand) 50%, var(--lr-color-surface)));
  }
  [part="base"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  /* no-hover-state: the root takes focus only by script, when the focused row, search or
     select-all control disappears with nothing left to receive it, and is not a pointer target. */
  [part="base"]:focus-visible {
    ${focusRingInset}
  }
  /* The summary drops below the select-all control instead of overflowing a narrow sidebar. */
  [part="select-all"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    padding-block: var(--lr-space-xs);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part="select-all-control"] {
    --lr-checkbox-checked-bg: var(
      --lr-source-picker-checked-bg,
      var(--lr-color-brand-quiet)
    );
    --lr-checkbox-checked-border-color: var(--_lr-source-picker-checked-border);
  }
  [part="select-all-control"][indeterminate] {
    --lr-checkbox-checked-bg: var(--_lr-source-picker-mixed-bg);
  }
  [part="summary"] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }
  [part="item"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    ${iconHitTarget}
    padding: var(--lr-size-4px) var(--lr-space-xs);
    /* Per-level indent computed in CSS from the plain depth number the component writes inline,
       not a pre-formatted dimension: that keeps the step a retheme-able token and lets the indent
       be capped, so a deeply nested tree cannot push its labels off-screen. Same shape as
       lr-tree-item. */
    padding-inline-start: calc(
      var(--lr-space-xs) +
        min(
          var(--lr-source-picker-depth, 0) *
            var(--lr-source-picker-indent-size, var(--lr-size-1-25rem)),
          var(--lr-size-8rem)
        )
    );
    border-radius: var(--lr-radius-xs);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="disclosure"] {
    display: inline-grid;
    place-items: center;
    flex: 0 0 auto;
    inline-size: var(--lr-icon-button-size);
    ${iconHitTarget}
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }
  /* The turn and the RTL mirror go on the wrapping part, so a replaced glyph turns too. */
  ${disclosureChevron({
    glyph: "[part='disclosure']",
    expanded: "[aria-expanded='true'] > [part='disclosure']",
    collapsedRtl: ":host(:dir(rtl)) [aria-expanded='false'] > [part='disclosure']",
  })}
  [part='disclosure'] {
    display: inline-grid;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive), transform var(--lr-transition-fast));
  }
  /* The shared hover and press steps, so the rows follow --lr-color-mix-hover/-active like every
     other row; the item rows also take public tokens. */
  [part="disclosure"]:hover {
    background: ${hoverFill('transparent')};
  }
  [part="disclosure"]:active {
    background: ${activeFill('transparent')};
  }
  :host(:not([readonly])) [part="item"]:hover {
    background: var(--lr-source-picker-item-hover-bg, ${hoverFill('transparent')});
  }
  /* The row itself is the control -- clicking anywhere in it toggles the source, and the
     [part='checkbox'] inside is a painted div, not a focusable target -- so the row earns its own
     pressed state rather than deferring to something nested. */
  :host(:not([readonly])) [part="item"]:active {
    background: var(--lr-source-picker-item-active-bg, ${activeFill('var(--lr-source-picker-item-hover-bg, transparent)')});
  }
  :host([readonly]) [part="item"] {
    cursor: default;
  }
  :host([readonly]) [part="checkbox"],
  :host([readonly]) [part="select-all-control"]::part(box) {
    opacity: var(--_lr-source-picker-readonly-opacity);
  }
  /* Read-only is not unavailable: like the rows, select-all dims its box and keeps its label at full
     contrast, so the composed checkbox must not fade as a whole. */
  :host([readonly]) [part="base"] {
    --_lr-source-picker-readonly-opacity: var(--lr-opacity-disabled);
  }
  /* The checkbox fades its whole row while disabled; the outer part rule wins over that shadow rule,
     without redeclaring the document-layer opacity token for the composed control. */
  :host([readonly]) [part="select-all-control"]::part(row) {
    opacity: 1;
  }
  [part="item"]:focus-visible {
    ${focusRingInset}
  }
  [part="checkbox"] {
    display: grid;
    place-items: center;
    flex: 0 0 auto;
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    color: var(--lr-color-on-brand);
  }
  /* A check and a dash give checked and mixed a shape; their borders survive forced colors. */
  [part="checkbox"]:is([data-state="true"], [data-state="mixed"])::after {
    content: '';
    border: solid currentColor;
  }
  [part="checkbox"][data-state="true"]::after {
    inline-size: 30%;
    block-size: 60%;
    border-width: 0 var(--lr-border-width-medium) var(--lr-border-width-medium) 0;
    transform: translateY(-10%) rotate(45deg);
  }
  [part="checkbox"][data-state="mixed"]::after {
    inline-size: 60%;
    border-width: var(--lr-border-width-medium) 0 0;
  }
  [part="checkbox"][data-state="true"] {
    background: var(--lr-source-picker-checked-bg, var(--lr-color-brand));
    border-color: var(--_lr-source-picker-checked-border);
  }
  [part="checkbox"][data-state="mixed"] {
    background: var(--_lr-source-picker-mixed-bg);
    border-color: var(--_lr-source-picker-checked-border);
  }
  [part="label"] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="empty"] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part="error"] {
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  [part="limit"] {
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  ${forcedColorsInteractiveOutline('[part="disclosure"], :host(:not([readonly])) [part="item"]')}
  @media (forced-colors: active) {
    [part="checkbox"]:is([data-state="true"], [data-state="mixed"]) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    :host([readonly]) [part="base"] {
      --_lr-source-picker-readonly-opacity: 1;
    }
    :host([readonly]) [part="checkbox"] {
      border-color: GrayText;
    }
    :host([readonly]) [part="checkbox"]:is([data-state="true"], [data-state="mixed"]) {
      background: GrayText;
      border-color: GrayText;
      color: Canvas;
    }
  }
`;
