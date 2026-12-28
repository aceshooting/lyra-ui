import { css, type CSSResultGroup } from 'lit';
import { limitNoticeStyles } from '../../../internal/data-state-renderer.styles.js';
import { disclosurePanelChromeStyles } from '../../../internal/disclosure-panel.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { disclosureChevron } from '../../../internal/interactive-control.styles.js';

export const styles: CSSResultGroup = [
  disclosurePanelChromeStyles,
  limitNoticeStyles,
  disclosureChevron({
    glyph: "[part='toggle']",
    expanded: ":host([expanded]) [part='toggle']",
    collapsedRtl: ":host(:not([expanded]):dir(rtl)) [part='toggle']",
  }),
  css`
    :host {
      --_lr-activity-feed-max-height: var(--lr-size-16rem);
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="base"],
    [part~="header"],
    [part~="body"] {
      --_lr-panel-border-color: var(--lr-activity-feed-border-color, var(--lr-color-border-subtle));
      --_lr-panel-radius: var(--lr-activity-feed-radius);
      --_lr-panel-bg: var(--lr-activity-feed-bg);
      --_lr-panel-compact-header-padding: var(--lr-activity-feed-compact-header-padding);
      --_lr-panel-compact-header-gap: var(--lr-activity-feed-compact-header-gap);
      /* Not inherit: a surrounding panel sets this value for its own header. */
      --_lr-panel-compact-header-font-size: initial;
      --_lr-panel-header-hover-bg: var(--lr-activity-feed-header-hover-bg);
      --_lr-panel-header-active-bg: var(--lr-activity-feed-header-active-bg);
    }
  [part='load-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
    :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='entry'],
    :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) lr-virtual-list::part(entry) {
      padding: var(
        --lr-activity-feed-compact-entry-padding,
        var(--lr-space-2xs) var(--lr-space-s)
      );
      gap: var(--lr-activity-feed-compact-entry-gap, var(--lr-space-2xs));
    }
    [part='status-dot'] {
      flex: 0 0 auto;
      inline-size: var(--lr-size-0-5rem);
      block-size: var(--lr-size-0-5rem);
      border-radius: var(--lr-radius-pill);
      background: var(--lr-color-text-quiet);
    }
    :host([mode='live']) [part='status-dot'] {
      background: var(--lr-activity-feed-live-status-color, var(--lr-color-brand));
      animation: var(--_lr-motion-animation, lr-activity-feed-pulse var(--lr-transition-ambient) infinite);
    }
    [part='label'] {
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 50%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: var(--lr-font-weight-semibold);
    }
    [part='summary'] {
      flex: 1 1 auto;
      min-inline-size: var(--lr-size-3ch);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--lr-font-size-sm);
      color: var(--lr-color-text-quiet);
      text-align: start;
    }
    [part='body'] {
      display: flex;
      flex-direction: column;
      max-block-size: var(--lr-activity-feed-max-height, var(--_lr-activity-feed-max-height));
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    /* The nested virtual list is the scroller and is sized to the same cap the body is, so the body's
       own border would push it 1px past the body and add a second scroll region. */
    [part='body'][data-virtualized] {
      overflow-y: hidden;
    }
    /* On the parts too, so a token set through ::part() counts there. */
    lr-virtual-list,
    lr-virtual-list::part(entry),
    lr-virtual-list::part(entry-text) {
      --lr-virtual-list-row-link-color: var(--lr-activity-feed-entry-text-link-color, var(--lr-color-brand));
    }
    lr-virtual-list {
      display: block;
      inline-size: 100%;
      /* The body's border-box cap includes its divider, so the list takes the cap less that border. */
      block-size: calc(
        var(--lr-activity-feed-max-height, var(--_lr-activity-feed-max-height)) -
          var(--lr-border-width-thin)
      );
    }
    /* Every entry rule below is paired with an lr-virtual-list::part(x) twin because entries render
       through two paths. Below virtualize-at, entryTemplate() commits into this shadow root and the
       plain [part=] selector matches; at or above it the same template becomes <lr-virtual-list>'s
       .renderItem and commits inside ITS shadow root, which a [part=] selector scoped here can never
       reach -- ::part() crosses that one boundary. Dropping either selector unstyles one path. */
    [part='entry'],
    lr-virtual-list::part(entry) {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--lr-space-xs);
      padding: var(--lr-space-2xs) var(--lr-space-m);
    }
    [part='entry-icon'],
    lr-virtual-list::part(entry-icon) {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      inline-size: var(--lr-size-1em);
    }
    [part~='variant-dot'],
    lr-virtual-list::part(variant-dot) {
      display: block;
      inline-size: var(--lr-size-0-5rem);
      block-size: var(--lr-size-0-5rem);
      border-radius: var(--lr-radius-pill);
    }
    [part~='variant-dot-neutral'],
    lr-virtual-list::part(variant-dot-neutral) {
      background: var(--lr-color-text-quiet);
    }
    [part~='variant-dot-brand'],
    lr-virtual-list::part(variant-dot-brand) {
      background: var(--lr-color-brand);
    }
    [part~='variant-dot-success'],
    lr-virtual-list::part(variant-dot-success) {
      background: var(--lr-color-success);
    }
    [part~='variant-dot-warning'],
    lr-virtual-list::part(variant-dot-warning) {
      background: var(--lr-color-warning);
    }
    [part~='variant-dot-danger'],
    lr-virtual-list::part(variant-dot-danger) {
      background: var(--lr-color-danger);
    }
    [part='entry-text'],
    lr-virtual-list::part(entry-text) {
      flex: 1 1 auto;
      min-inline-size: var(--lr-size-3ch);
      overflow-wrap: anywhere;
      font-size: var(--lr-font-size-sm);
    }
    [part='entry-text'] a:where(:any-link) {
      color: var(--lr-activity-feed-entry-text-link-color, var(--lr-color-brand));
    }
    [part='entry-timestamp'],
    lr-virtual-list::part(entry-timestamp) {
      flex: 0 0 auto;
      font-size: var(--lr-font-size-xs);
      color: var(--lr-color-text-quiet);
    }
    @keyframes lr-activity-feed-pulse {
      0%,
      100% {
        opacity: 1;
      }
      50% {
        opacity: 0.35;
      }
    }
    @media (forced-colors: active) {
      [part='status-dot'],
      [part~='variant-dot'],
      lr-virtual-list::part(variant-dot) {
        forced-color-adjust: none;
        border: var(--lr-border-width-thin) solid CanvasText;
        background: Canvas;
      }
      :host([mode='live']) [part='status-dot'],
      [part~='variant-dot-success'],
      lr-virtual-list::part(variant-dot-success) {
        background: Highlight;
      }
      [part~='variant-dot-brand'],
      lr-virtual-list::part(variant-dot-brand) {
        border-radius: 0;
        background: CanvasText;
      }
      [part~='variant-dot-warning'],
      lr-virtual-list::part(variant-dot-warning) {
        border-style: dashed;
      }
      [part~='variant-dot-danger'],
      lr-virtual-list::part(variant-dot-danger) {
        border: var(--lr-size-3px) double CanvasText;
      }
    }
  `,
  forcedColorsPart("[part='header']:is(:hover, :active)"),
  /* The shared header outline has the color of this fill. */
  css`
    @media (forced-colors: active) {
      button[part='header']:not(:disabled):is(:hover, :active):not(:focus-visible) {
        outline-color: HighlightText;
      }
    }
  `,
];
