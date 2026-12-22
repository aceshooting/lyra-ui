import { css } from 'lit';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRingShorthand, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    min-inline-size: 0;
    color: var(--lr-color-text);
  }
  [part='base'] { display: grid; gap: var(--lr-space-s); overflow-wrap: anywhere; min-inline-size: 0; }
  :host([with-navigation]) [part='base'] {
    grid-template-columns: minmax(var(--lr-size-10rem), var(--lr-size-14rem)) minmax(0, 1fr);
    align-items: start;
  }
  [part='navigation'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
    padding-inline-end: var(--lr-space-s);
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part='nav-item'] {
    inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part='content'],
  .tag-section {
    display: grid;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='overview'] {
    min-inline-size: 0;
    padding-block-end: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part='error'] { color: var(--lr-color-danger); }
  article { padding-inline-start: var(--lr-space-m); min-inline-size: 0; }
  h2, h3, p { margin-block: var(--lr-space-xs); }
  code { direction: ltr; unicode-bidi: isolate; }
  form, form label { display: grid; gap: var(--lr-space-xs); }
  form { margin-block: var(--lr-space-s); }
  textarea { resize: vertical; }
  input, textarea, button { font: inherit; color: inherit; background: var(--lr-color-surface); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius); min-block-size: var(--lr-icon-button-size); max-inline-size: 100%; box-sizing: border-box; padding-inline: var(--lr-space-s); ${interactiveTransition} }
  button { text-align: start; min-inline-size: var(--lr-icon-button-size); cursor: pointer; }
  button:hover:not(:disabled), input:hover, textarea:hover { border-color: var(--lr-color-brand); }
  button:active:not(:disabled) { background: ${activeFill('var(--lr-color-surface)')}; }
  button:disabled { ${disabledControl} }
  button:focus-visible, input:focus-visible, textarea:focus-visible { ${focusRingShorthand} }
  button[part='nav-item']:where([aria-current='true']) {
    background: var(--lr-color-brand-quiet);
    border-color: var(--lr-color-brand);
    font-weight: var(--lr-font-weight-semibold);
  }
  button[part='nav-item']:where([aria-current='true']):hover:not(:disabled) {
    background: ${hoverFill('var(--lr-color-brand-quiet)')};
  }
  button[part='nav-item']:where([aria-current='true']):active:not(:disabled) {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  ${forcedColorsPart("button[part='nav-item'][aria-current='true']")}
  @container ${mediumContainerQuery} {
    :host([with-navigation]) [part='base'] {
      grid-template-columns: minmax(0, 1fr);
    }
    [part='navigation'] {
      flex-direction: row;
      flex-wrap: wrap;
      padding-inline-end: 0;
      padding-block-end: var(--lr-space-s);
      border-inline-end: 0;
      border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    }
    [part='nav-item'] {
      inline-size: auto;
    }
  }
`;
