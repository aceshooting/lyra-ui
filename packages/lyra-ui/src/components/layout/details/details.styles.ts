import { css } from 'lit';
import { opaqueContentBorders } from '../../../internal/opaque-content-border.styles.js';
import { activeFill, disabledControl, focusRingInset } from '../../../internal/interactive-control.styles.js';
import { tintedQuietText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  ${opaqueContentBorders(":host(:not([appearance='plain']):not([appearance='filled']):not([appearance='filled-outlined'])) [part='content']")}
  :host {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    max-block-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    /* Natural document flow stays content-sized. A bounded containing block caps the flex column;
       explicit host sizing or grid/flex stretch can allocate the full available block size. */
    /* The disclosure's density knobs, both on the shared size ladder so the tiers live in one
       place. Spacing reads the ladder's INLINE padding knob: a stacked panel's block rhythm is as
       generous as a control's inline padding, while the ladder's block padding exists to fit text
       in a fixed control height. The 'm' tier is the
       --lr-space-m this panel always used, so an un-sized disclosure is unchanged. */
    --_lr-details-font-size: var(--lr-form-control-font-size);
    --_lr-details-spacing: var(--lr-form-control-padding-inline);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"],
  [part~="summary"],
  [part~="header"],
  [part~="content"] {
    --_lr-det-spacing: var(--lr-details-spacing, var(--_lr-details-spacing));
    --_lr-det-radius: var(--lr-details-radius, var(--lr-radius-container));
    --_lr-det-gap: var(--lr-details-gap, var(--lr-space-s));
    --_lr-det-summary-color: var(--lr-details-summary-color, var(--lr-color-text));
    --_lr-det-summary-hover-color: var(--lr-details-summary-hover-color, var(--_lr-det-summary-color));
  }
  [part~='base'] {
    display: flex;
    flex-direction: column;
    /* The frame border belongs inside an explicitly allocated host size. */
    /* Control tier, not the decorative --lr-color-border-subtle: the summary is a borderless
       disclosure button, so collapsed this frame is that control's only visible boundary
       (WCAG 2.2 SC 1.4.11) -- the same classification as lr-thinking-panel's card edge. */
    border: var(--lr-border-width-thin) solid
      var(--lr-details-outlined-border-color, var(--lr-color-border));
    border-radius: var(--_lr-det-radius);
    background: var(--lr-details-outlined-bg, var(--lr-color-surface));
    min-inline-size: 0;
    max-inline-size: 100%;
    flex: 1 1 auto;
    min-block-size: 0;
    font-size: var(--lr-details-font-size, var(--_lr-details-font-size));
    overflow: clip;
  }
  :host(:is([appearance='filled'], [appearance='filled-outlined'])) [part~='base'] {
    ${tintedQuietText}
  }
  :host([appearance='filled']) [part~='base'] {
    border-color: var(--lr-details-filled-border-color, transparent);
    background: var(--lr-details-filled-bg, var(--lr-color-brand-quiet));
  }
  :host([appearance='filled-outlined']) [part~='base'] {
    border-color: var(
      --lr-details-filled-outlined-border-color,
      var(--lr-color-border)
    );
    background: var(
      --lr-details-filled-outlined-bg,
      var(--lr-color-brand-quiet)
    );
  }
  :host([appearance='plain']) [part~='base'] {
    border-color: transparent;
    background: transparent;
  }
  [part='header'] {
    --_lr-det-header-border: var(--lr-details-header-border, none);
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--_lr-det-gap);
    background: var(--lr-details-header-bg, transparent);
    border: var(--_lr-det-header-border);
    border-block-start: var(--lr-details-header-border-block-start, var(--_lr-det-header-border));
    border-block-end: var(--lr-details-header-border-block-end, var(--_lr-det-header-border));
    border-inline-start: var(--lr-details-header-border-inline-start, var(--_lr-det-header-border));
    border-inline-end: var(--lr-details-header-border-inline-end, var(--_lr-det-header-border));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  .native-details {
    display: block;
    flex: var(--lr-details-summary-flex, 1 1 auto);
    margin-inline-start: var(--lr-details-summary-margin-inline-start, 0);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='summary'] {
    display: flex;
    margin-block-end: var(--lr-details-summary-margin-block-end, 0);
    border-radius: var(--lr-details-summary-radius, var(--_lr-det-radius));
    align-items: center;
    gap: var(--_lr-det-gap);
    /* Yields to a smaller size tier's own control height instead of forcing every tier open to the
       same flat --lr-icon-button-size floor, but never below the 24px WCAG 2.5.8 minimum itself --
       same shape as lr-input's clear-button floor. The public hook replaces only the inner term,
       so no value can take the summary below that minimum. */
    min-block-size: max(
      var(--lr-size-24px),
      var(
        --lr-details-summary-min-block-size,
        min(var(--lr-icon-button-size), var(--lr-form-control-height))
      )
    );
    padding-block: var(--spacing, var(--lr-details-summary-padding-block, var(--_lr-det-spacing)));
    padding-inline: var(--spacing, var(--lr-details-summary-padding-inline, var(--_lr-det-spacing)));
    background: var(--lr-details-summary-bg, transparent);
    color: var(--_lr-det-summary-color);
    cursor: pointer;
    font-family: var(--lr-details-summary-font-family, inherit);
    font-size: var(--lr-details-summary-font-size, inherit);
    font-weight: var(--lr-details-summary-font-weight, var(--lr-font-weight-semibold));
    list-style: none;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: clip;
    overflow-wrap: anywhere;
    transition: var(--lr-transition-interactive);
  }
  .summary-content {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='summary']::marker,
  [part='summary']::-webkit-details-marker {
    display: none;
  }
  :host(:where(:not([disabled]))) [part='summary']:hover {
    background: var(--lr-details-summary-hover-bg, var(--lr-color-brand-quiet));
    color: var(--_lr-det-summary-hover-color);
  }
  :host(:where(:not([disabled]))) [part='summary']:active {
    background: var(
      --lr-details-summary-active-bg,
      ${activeFill('var(--lr-details-summary-hover-bg, var(--lr-color-brand-quiet))')}
    );
    color: var(--_lr-det-summary-hover-color);
  }
  [part='summary']:focus-visible {
    ${focusRingInset}
  }
  [part~='icon'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    color: var(--lr-details-icon-color, inherit);
  }
  :host([icon-placement='start']) [part~='icon'] {
    order: -1;
  }
  .icon-fallback {
    display: inline-flex;
    transform: rotate(90deg);
    transition: transform
      var(--_lr-motion-duration, var(--hide-duration, var(--lr-duration-base)))
      var(--lr-easing-standard);
  }
  :host([open]) .icon-fallback {
    transform: rotate(-90deg);
    transition-duration: var(--_lr-motion-duration, var(--show-duration, var(--lr-duration-base)));
  }
  .icon-fallback svg {
    --_lr-det-icon-size: var(--lr-details-icon-size, var(--lr-size-1rem));
    inline-size: var(--_lr-det-icon-size);
    block-size: var(--_lr-det-icon-size);
  }
  :host([disabled]) .native-details {
    display: var(--lr-details-disabled-summary-display, block);
  }
  :host([disabled]) [part='summary'] {
    display: var(--lr-details-disabled-summary-display, flex);
    ${disabledControl}
  }
  [part~='header-actions']:where(:not([hidden])) {
    display: flex;
    flex: var(--lr-details-header-actions-flex, 0 1 auto);
    order: var(--lr-details-header-actions-order, 0);
    align-items: var(--lr-details-header-actions-align, center);
    justify-content: var(--lr-details-header-actions-justify, normal);
    padding-inline: var(--lr-details-header-actions-padding-inline, 0);
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
  /* Only the open gate participates in flex sizing. The ordinary hidden fallback must retain
     native display:none; the separate until-found gate below preserves find-in-page behavior. */
  .content-gate:not([hidden]) {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: 0;
  }
  .content-gate:where([hidden='until-found']) {
    /* This private, layout-contained block preserves find-in-page eligibility while keeping
       consumer styling on the public content part from changing a closed disclosure's geometry. */
    display: block;
    block-size: 0;
    min-block-size: 0;
    max-block-size: 0;
    margin-block: 0;
    margin-inline: 0;
    border: 0;
    padding-block: 0;
    padding-inline: 0;
    contain: layout;
    overflow: clip;
    pointer-events: none;
  }
  [part='content'] {
    padding-block-start: var(--lr-details-content-padding-block-start, 0);
    padding-block-end: var(--spacing, var(--lr-details-content-padding-block-end, var(--_lr-det-spacing)));
    padding-inline: var(--spacing, var(--lr-details-content-padding-inline, var(--_lr-det-spacing)));
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
    /* A shrinkable flex child owns the scrollport once the host reaches its size limit. */
    flex: 1 1 auto;
    min-block-size: 0;
    overflow: var(--lr-details-content-overflow, auto);
    display: var(--lr-details-content-display, block);
    flex-direction: column;
    gap: var(--lr-details-content-gap, normal);
  }
  [part='content']:focus-visible {
    ${focusRingInset}
  }
  [part='content'] ::slotted(*) {
    max-inline-size: 100%;
    box-sizing: border-box;
  }
  @media (forced-colors: active) {
    :host([appearance='filled']) [part~='base'] {
      border-color: CanvasText;
    }
    /* Forced colors replace the hover and pressed fills with the page background, so pointer
       feedback becomes a system-colour edge that the keyboard focus ring still outranks. */
    :host(:where(:not([disabled]))) [part='summary']:is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
