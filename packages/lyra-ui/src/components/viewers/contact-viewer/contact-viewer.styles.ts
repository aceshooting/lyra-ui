import { css, type CSSResultGroup } from 'lit';
import { focusRingShorthandInset } from '../../../internal/interactive-control.styles.js';
import { viewerEmptyNoteStyles, viewerErrorStyles } from '../viewer-frame.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
  }
  [part="body"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
    overflow: auto;
    max-block-size: var(--lr-contact-viewer-max-height, none);
    padding: var(--lr-space-m);
  }
  /* no-hover-state: a scroll region is not a pointer target; the inset ring marks keyboard focus
     only, drawn inside the body so the clipping frame cannot cut it off. */
  [part="body"]:focus-visible {
    ${focusRingShorthandInset}
  }
  [part="contact"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    overflow-wrap: anywhere;
    padding: var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
  }
  [part="contact-name"] {
    margin: 0;
    font-size: var(--lr-font-size-m);
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text);
  }
  [part="contact-org"] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part="contact-tel"],
  [part="contact-email"],
  [part="contact-adr"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text);
  }
  [part="contact-adr"] li {
    white-space: pre-line;
  }
  [part="contact-org"],
  [part="contact-tel"] li,
  [part="contact-email"] li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs);
  }
`,
  viewerEmptyNoteStyles,
  viewerErrorStyles,
  css`  /* The body's own padding insets these notes, so they add none of their own. */
  .empty-note,
  [part="error"] {
    padding: 0;
  }
`,
];
