import { css } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRingRoom, focusRingShorthand, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';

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
    position: sticky;
    inset-block-start: var(--lr-openapi-viewer-scroll-offset, 0);
    min-inline-size: 0;
  }
  [part='navigation-list'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
    max-block-size: calc(var(--lr-openapi-viewer-navigation-max-block-size, 100dvh) - var(--lr-openapi-viewer-scroll-offset, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: ${focusRingRoom};
    padding-inline-end: var(--lr-space-s);
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part='navigation-list'] > * { flex: none; }
  [part='navigation-list'] ul { display: grid; gap: var(--lr-space-2xs); margin: 0; padding: 0; padding-inline-start: var(--lr-space-s); list-style: none; }
  .nav-row { display: flex; gap: var(--lr-space-2xs); }
  [part='nav-item'] {
    flex: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='nav-toggle'] {
    display: inline-flex;
    flex: none;
    padding: 0;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    ${iconCentring}
  }
  [part='nav-operation'] { inline-size: 100%; overflow-wrap: anywhere; }
  [part='navigation-toggle'] { display: none; inline-size: 100%; }
  .current { color: var(--lr-color-text-quiet); }
  .entry { scroll-margin-block-start: var(--lr-openapi-viewer-scroll-offset, 0); }
  [part='tag-link'] { color: inherit; ${interactiveTransition} }
  [part='tag-link']:hover { color: var(--lr-color-brand); }
  [part='tag-link']:active { color: var(--lr-color-text-quiet); }
  [part='tag-link']:focus-visible { ${focusRingShorthand} }
  .schema-part:focus-visible { ${focusRingShorthand} }
  [part='content'],
  .tag-section,
  div.entry {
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
  [part='limit'] { color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm); }
  article { padding-inline-start: var(--lr-space-m); min-inline-size: 0; }
  h2, h3, h4, p { margin-block: var(--lr-space-xs); }
  code { direction: ltr; unicode-bidi: isolate; }
  form, form label { display: grid; gap: var(--lr-space-xs); }
  form { margin-block: var(--lr-space-s); }
  fieldset { display: grid; gap: var(--lr-space-xs); min-inline-size: 0; margin: 0; border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle); border-radius: var(--lr-radius); }
  [part='response'] { display: grid; gap: var(--lr-space-xs); min-inline-size: 0; }
  [part='response-headers'] { display: grid; gap: var(--lr-space-2xs); margin: 0; }
  [part='response-headers'] > div { display: flex; flex-wrap: wrap; column-gap: var(--lr-space-s); }
  [part='response-headers'] dd { margin: 0; min-inline-size: 0; }
  [part='response-headers'] dt { color: var(--lr-color-text-quiet); }
  [part='schema-more'], [part='response-save'] { justify-self: start; }
  textarea { resize: vertical; }
  input[type='file'] { padding-block: var(--lr-space-2xs); }
  input, textarea, select, button { font: inherit; color: inherit; background: var(--lr-color-surface); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius); min-block-size: var(--lr-icon-button-size); max-inline-size: 100%; padding-inline: var(--lr-space-s); ${interactiveTransition} }
  button { text-align: start; min-inline-size: var(--lr-icon-button-size); cursor: pointer; }
  button:hover:not(:disabled), input:hover, textarea:hover, select:hover { border-color: var(--lr-color-brand); }
  button:active:not(:disabled) { background: ${activeFill('var(--lr-color-surface)')}; }
  button:disabled { ${disabledControl} }
  button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible { ${focusRingShorthand} }
  button:is([part='nav-item'], [part='nav-operation']):where([aria-current='true']) {
    background: var(--lr-color-brand-quiet);
    border-color: var(--lr-color-brand);
    font-weight: var(--lr-font-weight-semibold);
  }
  button:is([part='nav-item'], [part='nav-operation']):where([aria-current='true']):hover:not(:disabled) {
    background: ${hoverFill('var(--lr-color-brand-quiet)')};
  }
  button:is([part='nav-item'], [part='nav-operation']):where([aria-current='true']):active:not(:disabled) {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  /* As specific as the hover and press rules above, so the system highlight also wins over them. */
  ${forcedColorsPart("button[part='nav-item'][aria-current='true']:not(:disabled), button[part='nav-operation'][aria-current='true']:not(:disabled)")}
  ${forcedColorsInteractiveOutline("button:not(:disabled, [aria-current='true'])")}
  @media (forced-colors: active) {
    button:disabled { opacity: 1; color: GrayText; border-color: GrayText; }
  }
  @container ${mediumContainerQuery} {
    :host([with-navigation]) [part='base'] {
      grid-template-columns: minmax(0, 1fr);
    }
    [part='navigation'] { position: static; }
    [part='navigation-toggle'] { display: block; }
    [part='navigation-list']:not([data-open]) { display: none; }
    [part='navigation-list'] {
      max-block-size: min(60dvh, var(--lr-openapi-viewer-navigation-max-block-size, 60dvh));
      margin-block-start: var(--lr-space-2xs);
      padding-inline-end: ${focusRingRoom};
      border-inline-end: 0;
      border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    }
  }
`;
