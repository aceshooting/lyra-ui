import { activityRow } from '../activity-row.styles.js';
import { toolStatusKeyframes } from '../tool-status.styles.js';
import { containerHost, disclosureHeader, plainFrameSurface } from '../../../internal/layout-fragments.styles.js';
import { activeFill, disclosureChevron, focusRingInset } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';

// The disclosure shape (chevron first, rotated when expanded, mirrored only while collapsed under
// RTL, brand hover) follows lr-thinking-panel, the sibling disclosure in the same message. The
// pressed colour, the focus-ring inset and the header transition deliberately diverge from it:
// the pressed text stays readable on the deeper mix, the ring stays inside the card's clip, and
// the hover repaint animates like every other pointer target.
export const styles: CSSResultGroup = [css`
  :host {
    ${containerHost}
    min-inline-size: 0;
    --_lr-tool-call-block-accent: var(--lr-color-text-quiet);
  }
  [part='load-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  :host(:where([status='running'])) {
    --_lr-tool-call-block-accent: var(--lr-color-brand);
  }
  :host(:where([status='success'])) {
    --_lr-tool-call-block-accent: var(--lr-color-success);
  }
  :host(:where([status='error'])) {
    --_lr-tool-call-block-accent: var(--lr-color-danger);
  }
  /* A denial is a policy rejection, not a runtime failure: the warning tone keeps it distinct. */
  :host(:where([status='denied'])) {
    --_lr-tool-call-block-accent: var(--lr-color-warning);
  }
  /* An incomplete call (ended without a result) keeps the neutral accent: no outcome to colour. */

  /* The clip only rounds the corners of the header's hover fill; every inline-overflowing
     descendant is contained by a section scroller below. */
  [part='base'] {
    border: var(--lr-border-width-thin) solid
      var(--lr-tool-call-block-border-color, var(--lr-color-border));
    border-radius: var(--lr-tool-call-block-radius, var(--lr-radius));
    background: var(--lr-tool-call-block-bg, var(--lr-color-surface));
    overflow: clip;
  }
  :host([frame='plain']) [part='base'] {
    ${plainFrameSurface}
  }

  [part='header'] {
    ${disclosureHeader}
    ${activityRow}
    transition: var(--lr-transition-interactive);
  }

  [part='status-text'],
  [part='duration'] {
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-normal);
    color: var(--lr-color-text-quiet);
  }
  [part='duration'] {
    font-variant-numeric: tabular-nums;
  }
  [part='label'] {
    flex: 1 1 auto;
    min-inline-size: var(--lr-size-6ch);
    overflow-wrap: anywhere;
  }

  /* All header text turns brand on hover: the quiet text colour fails contrast on the brand tint. */
  :where([part='header']):hover {
    background: var(--lr-tool-call-block-header-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-brand);
  }
  :where([part='header']):hover :is([part='status-text'], [part='duration']) {
    color: inherit;
  }
  /* Pressed text returns to the body colour: brand text on the deeper mix fails contrast. */
  :where([part='header']):active {
    background: var(--lr-tool-call-block-header-active-bg, ${activeFill('var(--lr-tool-call-block-header-hover-bg, var(--lr-color-brand-quiet))')});
    color: var(--lr-color-text);
  }
  :where([part='header']):active :is([part='status-text'], [part='duration']) {
    color: inherit;
  }
  /* Inset by the ring's own width so the card's clip can never cut it. */
  :where([part='header']):focus-visible,
  :where([part='result']):focus-visible {
    ${focusRingInset}
  }

  [part='icon'] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    color: var(--lr-tool-call-block-accent, var(--_lr-tool-call-block-accent));
  }
  [part='icon'] svg {
    display: block;
  }
  /* A three-quarter arc spins; a full ring would look identical at every frame. */
  :host(:where([status='running'])) [part='icon'] svg {
    animation: var(--_lr-motion-animation, lr-tool-status-spin var(--lr-duration-ambient) var(--lr-easing-linear) infinite);
  }
  :host(:where([status='pending'])) [part='icon'] svg {
    animation: var(--_lr-motion-animation, lr-tool-status-pulse var(--lr-transition-ambient) infinite);
  }

  ${disclosureChevron({
    glyph: "[part='toggle']",
    expanded: ":host(:where([expanded])) [part='toggle']",
    collapsedRtl: ":host(:where(:not([expanded]):dir(rtl))) [part='toggle']",
  })}

  [part='body'] {
    border-block-start: var(--lr-border-width-thin) solid
      var(--lr-tool-call-block-border-color, var(--lr-color-border));
    padding: var(--lr-space-s) var(--lr-space-m);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='error'] p, [part='empty'], [part$='-label'] {
    overflow-wrap: anywhere;
  }

  [part='args'],
  [part='result'],
  [part='error'] {
    min-inline-size: 0;
  }
  /* A wide registered renderer scrolls inside its own section instead of being clipped. */
  [part='args'],
  [part='result'] {
    overflow-inline: auto;
  }

  [part='args-label'],
  [part='result-label'],
  [part='error-label'] {
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-medium);
    color: var(--lr-color-text-quiet);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-03em);
  }

  [part='error'] {
    color: var(--lr-tool-call-block-error-color, var(--lr-color-danger));
  }
  [part='error'] p,
  [part='empty'] {
    margin: 0;
  }

  @container ${compactContainerQuery} {
    /* A plain header keeps the row box it shares with the entries around it. */
    :host(:not([frame='plain'])) [part='header'],
    [part='body'] {
      padding: var(--lr-space-xs) var(--lr-space-s);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='icon'] svg {
      animation: none !important;
    }  }

  @media (forced-colors: active) {
    :where([part='header']):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  `, toolStatusKeyframes];
