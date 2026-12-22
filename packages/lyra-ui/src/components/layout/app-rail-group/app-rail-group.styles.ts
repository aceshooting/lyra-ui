import { activeFill, disclosureChevron, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    inline-size: 100%;
  }
  [part="base"] {
    display: flex;
    flex-direction: column;
    row-gap: var(--lr-app-rail-group-heading-gap, var(--lr-app-rail-group-gap, var(--lr-space-xs)));
    padding-block: var(--lr-app-rail-group-padding-block, var(--lr-space-xs));
    min-inline-size: 0;
  }
  [part="header"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part="heading"] {
    flex: 1 1 auto;
    min-inline-size: 0;
    color: var(--lr-app-rail-group-heading-color, var(--lr-color-text-quiet));
    font-size: var(--lr-app-rail-group-heading-font-size, var(--lr-font-size-sm));
    font-weight: var(--lr-app-rail-group-heading-font-weight, var(--lr-font-weight-semibold));
  }
  /* Blockified explicitly. Without collapsible the span is a plain inline child of the heading
     div, and inline boxes ignore inline-size, block-size and overflow -- so both the ellipsis
     truncation here and the icon-only clip below were inert for the DEFAULT (non-collapsible)
     group. With collapsible it is a flex item of the toggle and was already blockified, which is
     why only one of the two paths ever looked right. */
  [part="heading-text"] {
    display: block;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* The heading's text IS the collapse control (the accordion pattern), so the button inherits the
     heading's own typography instead of the user-agent button font. */
  [part="toggle"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    inline-size: 100%;
    /* Shared WCAG 2.5.8 floor on BOTH axes, as every other interactive part in this family takes. */
    ${iconHitTarget}
    padding-inline: var(--lr-space-xs);
    border: 0;
    border-radius: var(--lr-radius);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="toggle"]:hover {
    background: var(--lr-app-rail-group-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-app-rail-group-hover-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  /* Pressed travels further along hover's own axis -- the same brand-quiet fill mixed toward
     --lr-color-mix-partner, which follows the text colour, so it deepens on a light theme and
     lightens on a dark one. */
  [part="toggle"]:active {
    background: var(
      --lr-app-rail-group-active-bg,
      ${activeFill('var(--lr-app-rail-group-hover-bg, var(--lr-color-brand-quiet))')}
    );
    color: var(--lr-app-rail-group-active-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  [part="toggle"]:focus-visible {
    ${focusRing}
  }
  /* icons.ts ships one right-pointing chevron and asks callers to transform the WRAPPING element.
     Open points down (the content below it), closed points along the reading direction. */
  ${disclosureChevron({
    glyph: '[part="toggle-icon"]',
    expanded: '[part="toggle"][aria-expanded="true"] [part="toggle-icon"]',
    collapsedRtl: ':host(:dir(rtl)) [part="toggle"][aria-expanded="false"] [part="toggle-icon"]',
  })}
  [part="header-actions"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
  }
  [part="header-actions"][hidden] {
    display: none;
  }
  [part="content"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-app-rail-group-gap, var(--lr-space-xs));
    min-inline-size: 0;
  }
  [part="content"][hidden] {
    display: none;
  }
  /* The narrow rail has no room for a section title, but the group still has to keep its name:
     clipped out of layout, left in the accessibility tree, exactly as the item's own label is. */
  :host([icon-only]) [part="heading-text"] {
    ${visuallyHidden}
  }
  :host([icon-only]) [part="toggle"] {
    justify-content: center;
    padding-inline: 0;
    /* Matches <lr-app-rail-item>'s own icon-only square hit target instead of stretching across
       the header row: inline-size: auto lets aspect-ratio resolve the now-auto inline axis from
       the WCAG 2.5.8 min-block-size floor above. */
    flex: 0 0 auto;
    inline-size: auto;
    aspect-ratio: 1;
  }
  /* The toggle sits inside [part="heading"], the actual flex item of [part="header"]: shrinking
     the heading to the square lets the header's own centering place it in the icon column. */
  :host([icon-only]) [part="heading"] {
    flex: 0 0 auto;
  }
  :host([icon-only]) [part="header"] {
    justify-content: center;
  }

  /* highlight="header": the header row paints the fill behind the collapse control and the
     header actions together, and the control itself stays clear. */
  :host([collapsible][highlight="header"]) [part="header"] {
    border-radius: var(--lr-radius);
    ${interactiveTransition}
  }
  :host([collapsible][highlight="header"]) [part="header"]:is(:hover, :focus-within) {
    background: var(
      --lr-app-rail-group-header-hover-bg,
      var(--lr-app-rail-group-hover-bg, var(--lr-color-brand-quiet))
    );
  }
  /* Not while pressed, so the toggle's own pressed foreground wins over the header hover one. */
  :host([collapsible][highlight="header"]) [part="header"]:is(:hover, :focus-within) [part="toggle"]:not(:active) {
    color: var(--lr-app-rail-group-hover-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  :host([collapsible][highlight="header"]) [part="header"]:has([part="toggle"]:active) {
    background: var(
      --lr-app-rail-group-header-active-bg,
      var(--lr-app-rail-group-active-bg, ${activeFill('var(--lr-app-rail-group-header-hover-bg, var(--lr-app-rail-group-hover-bg, var(--lr-color-brand-quiet)))')})
    );
  }
  :host([collapsible][highlight="header"]) [part="header"] [part="toggle"]:is(:hover, :active) {
    background: transparent;
  }
  /* header-actions-reveal="hover": faded out (never removed, so it keeps its space and its place
     in the focus order) until the header is hovered or holds focus. */
  @media (hover: hover) {
    :host([header-actions-reveal="hover"]) [part="header-actions"] {
      opacity: 0;
      transition: opacity var(--lr-transition-fast);
    }
    :host([header-actions-reveal="hover"]) [part="header"]:is(:hover, :focus-within) [part="header-actions"] {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part="toggle"],
    [part="toggle-icon"],
    [part="header"],
    [part="header-actions"] {
      transition: none !important;
    }
  }
  ${forcedColorsInteractiveOutline(':host(:not([highlight="header"])) [part="toggle"]')}
  @media (forced-colors: active) {
    :host([collapsible][highlight="header"]) [part="header"]:hover:not(:has(:focus-visible)) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host([collapsible][highlight="header"]) [part="header"]:has([part="toggle"]:active):not(:has(:focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
