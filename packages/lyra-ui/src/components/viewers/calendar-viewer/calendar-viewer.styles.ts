import { css, type CSSResultGroup } from 'lit';
import { focusRingShorthandInset } from '../../../internal/interactive-control.styles.js';
import { viewerEmptyNoteStyles, viewerErrorStyles } from '../viewer-frame.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
  }
  [part="body"] {
    max-block-size: var(--lr-calendar-viewer-max-height, none);
    overflow: auto;
  }
  /* no-hover-state: a scroll region is not a pointer target; the inset ring marks keyboard focus
     only, drawn inside the body so the clipping frame cannot cut it off. */
  [part="body"]:focus-visible {
    ${focusRingShorthandInset}
  }
  [part="event-list"] {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  [part="event"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    overflow-wrap: anywhere;
    padding: var(--lr-space-m);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part="event"]:last-child {
    border-block-end: none;
  }
  [part="event-summary"] {
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-m);
  }
  [part="event-time"],
  [part="event-location"] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part="event-description"] {
    margin: 0;
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-md-sm);
    line-height: var(--lr-line-height-normal);
    white-space: pre-wrap;
  }
`,
  viewerEmptyNoteStyles,
  viewerErrorStyles,
];
