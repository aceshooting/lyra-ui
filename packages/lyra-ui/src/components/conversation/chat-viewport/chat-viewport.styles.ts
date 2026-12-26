import { forcedColorsDivider } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, focusRingInwardMax, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    min-block-size: 0;
    position: relative;
    ${inlineSizeContainer}
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-block-size: 0;
    position: relative;
  }
  [part='scroll'] {
    flex: 1 1 auto;
    min-block-size: 0;
    /* overflow-x pinned explicitly, not left implicit: per the CSS overflow spec, once one axis is
       set to a non-'visible' value the other axis's used value is forced to 'auto' too (it never
       stays 'visible') -- an implicit overflow-x here would risk a phantom horizontal scrollbar
       from a wide inline code span or a fractional-width bubble under zoom, even though this
       transcript is only ever meant to scroll vertically. Same fix lr-tab-group already applies for the
       identical reason. */
    overflow-x: hidden;
    overflow-y: auto;
    padding: var(--lr-chat-viewport-padding, var(--lr-space-m));
  }
  [part='scroll']:focus-visible {
    ${focusRingInwardMax}
  }
  /* Virtual mode. Keyed off [part='base']'s data-virtual marker, not :host(:has(> lr-virtual-list)):
     :has() is invalid inside :host() (Chromium reports CSS.supports('selector(:host(:has(> em)))')
     as false), which silently dropped every one of these rules. */
  [part='base'][data-virtual] [part='scroll'] {
    overflow: visible;
    block-size: auto;
    padding: 0;
  }
  /* Deliberately no padding here -- this box is the coordinate system the unread divider's pixel
   * position is measured against; breathing room around the transcript belongs on
   * [part="scroll"] instead, one level up. The opt-in inter-message gap is safe: the divider is
   * positioned from measured row rectangles (centred in the space above the first unread row), not
   * from a row index times a fixed pitch. The gap defaults to 0, so slotted content keeps owning
   * its own spacing unless a consumer sets the token. */
  [part='content'] {
    position: relative;
    min-block-size: 100%;
    max-inline-size: var(--lr-chat-viewport-content-max-inline-size, none);
    margin-inline: auto;
  }
  [part='base']:not([data-virtual]) [part='content'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-chat-viewport-gap, 0);
  }
  /* The hidden semantic unread boundary is an empty light-DOM sibling of the rows; taking it out of
     flow keeps it from contributing a second gap between the two rows it separates. */
  ::slotted([data-lr-chat-viewport-unread-boundary]) {
    position: absolute;
  }
  [part='base'][data-virtual] [part='content'] {
    block-size: 100%;
    min-block-size: 0;
  }
  /* Virtual mode: [part='scroll'] has stepped aside above, so the slotted list's own viewport is
     the real scroller and has to be this component's full height -- otherwise it scrolls inside
     lr-virtual-list's 24rem --lr-virtual-list-height default no matter how tall this viewport is.
     The explicit block-size is what makes the inherited 100% resolvable: without it the list host
     is auto-height, its own [part='base'] percentage chains to auto, and the two size each other
     circularly. lr-thread-list solves the same problem by turning the internal list's shipped
     24rem into a flex-basis via ::part(base) -- unavailable here, because that list lives in the
     consumer's light DOM and ::slotted() cannot be followed by ::part(). Virtual mode therefore
     inherits this component's existing requirement of a height-bounded parent, exactly as slotted
     mode's own [part='scroll'] already does. A document-tree declaration on the list (a consumer's
     own rule or inline style) still wins over this. */
  [part='base'][data-virtual] ::slotted(*) {
    block-size: 100%;
    --lr-virtual-list-height: 100%;
  }
  [part='unread-divider'] {
    position: absolute;
    inset-inline: 0;
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
    transform: translateY(-50%);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    text-align: center;
    pointer-events: none;
  }
  [part='unread-divider']::before,
  [part='unread-divider']::after {
    content: '';
    flex: 1 1 auto;
    block-size: var(--lr-border-width-thin);
    background: var(--lr-color-border-subtle);
  }
  /* The pill floats over the transcript it scrolls, so it stacks above positioned message content
     (content-layer boxes and their one-step raises, which would otherwise paint over it and take
     its clicks) while staying in the content tier, below a page's sticky bars and every overlay. */
  [part='jump-pill'] {
    font: inherit;
    position: absolute;
    z-index: calc(var(--lr-layer-content) + 2);
    inset-block-end: var(--lr-space-m);
    inset-inline-start: 50%;
    transform: translateX(-50%);
    max-inline-size: calc(100% - 2 * var(--lr-space-m));
    padding-inline: var(--lr-space-m);
    padding-block: var(--lr-space-xs);
    /* The labelled pill keeps the shared minimum hit area too, like lr-transcript-feed's jump button. */
    ${iconHitTarget}
    border: var(--lr-chat-viewport-jump-border, var(--lr-border-width-thin) solid var(--lr-color-border));
    border-radius: var(--lr-chat-viewport-jump-radius, var(--lr-radius-pill));
    background: var(--lr-chat-viewport-jump-bg, var(--lr-color-surface));
    color: var(--lr-chat-viewport-jump-color, var(--lr-color-text));
    /* Overlay step: the pill floats over the transcript it scrolls, so it is an anchored layer
       rather than resting chrome. */
    box-shadow: var(--lr-chat-viewport-jump-shadow, var(--lr-shadow-m));
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: var(--lr-transition-interactive);
  }
  [part='jump-pill']:where([data-icon-only]) {
    display: grid;
    box-sizing: border-box;
    inline-size: var(--lr-icon-button-size);
    block-size: var(--lr-icon-button-size);
    padding: 0;
    ${iconHitTarget}
    ${iconCentring}
  }
  .jump-icon {
    display: inline-flex;
    transform: rotate(90deg);
  }
  /* inset-inline-start: 50% anchors the pill's *start* edge -- the physical right edge under RTL
   * -- to the horizontal center, so the fixed translateX(-50%) above would push the whole pill
   * start-of-center there. Flip the sign to keep it centered (translateX is physical; logical
   * properties don't cover transforms). */
  :host(:dir(rtl)) [part='jump-pill'] {
    transform: translateX(50%);
  }
  @media (prefers-reduced-motion: reduce) {
    [part='jump-pill'] {
      transition: none;
    }
  }
  [part='jump-pill']:focus-visible {
    ${focusRing}
  }
  [part='jump-pill']:hover {
    background: var(--lr-chat-viewport-jump-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='jump-pill']:active {
    background: ${activeFill('var(--lr-chat-viewport-jump-hover-bg, var(--lr-color-brand-quiet))')};
  }
  @container ${compactContainerQuery} {
    [part='jump-pill'] {
      max-inline-size: calc(100% - 2 * var(--lr-space-s));
    }
  }
  ${forcedColorsDivider("[part='unread-divider']::before, [part='unread-divider']::after")}
  @media (forced-colors: active) {
    [part='jump-pill']:hover {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    [part='jump-pill']:active {
      forced-color-adjust: none;
      background: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
  }
`;
