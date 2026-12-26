import { css } from 'lit';

export const styles = css`
  :host {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    min-inline-size: 0;
    color: var(--lr-color-text);
    font-family: var(--lr-font);
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
  }
  :host([hidden]) { display: none; }

  [part='base'] {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    min-block-size: 0;
    border: var(--lr-xlsx-editor-border, var(--lr-border-width-thin) solid var(--lr-color-border));
    border-radius: var(--lr-xlsx-editor-radius, var(--lr-radius));
    background: var(--lr-xlsx-editor-bg, var(--lr-color-surface));
    overflow: hidden;
  }

  /* no-hover-state: [part='base'] is a non-interactive programmatic focus container; every interactive child is a composed Lyra control with its own hover state. */
  [part='base']:focus:not(:focus-visible) { outline: none; }

  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-xlsx-editor-toolbar-padding, var(--lr-space-xs) var(--lr-space-s));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  [part='toolbar']:not(:has([part~='tool'])) { display: none; }
  .glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--lr-font-size-lg);
    block-size: var(--lr-font-size-lg);
    --lr-icon-size: var(--lr-font-size-lg);
  }
  .glyph ::slotted(*) { inline-size: 100%; block-size: 100%; }
  :host(:dir(rtl)) .directional { transform: scaleX(-1); }

  [part='file-input'] { display: none; }

  [part='confirm'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }

  [part='formula-bar'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  [part='cell-address'] {
    flex: none;
    min-inline-size: var(--lr-size-4rem);
    font-variant-numeric: tabular-nums;
    text-align: center;
    color: var(--lr-color-text-quiet);
  }
  [part='formula-input'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    --lr-textarea-max-block-size: var(--lr-size-6rem);
  }

  [part='grid'] {
    flex: 1 1 auto;
    min-block-size: 0;
    min-inline-size: 0;
  }
  [part='grid']::part(body) { max-block-size: var(--lr-xlsx-editor-grid-max-block-size, var(--lr-size-30rem)); }
  /* A number that does not fit goes on in the next line: a part of it would look like another number. */
  [part='grid']::part(cell) {
    /* The row has the height; the cell fills it, so the line below the row stays visible. */
    min-block-size: 0;
    overflow-wrap: anywhere;
  }
  /* Numbers, dates and formulas keep their own direction. */
  :host(:dir(rtl)) [part='grid']::part(cell), :host(:dir(rtl)) [part='grid']::part(cell-editor),
  :host(:dir(rtl)) [part='formula-input']::part(textarea) { unicode-bidi: plaintext; }
  :host(:dir(rtl)) [part='grid']::part(cell-editor),
  :host(:dir(rtl)) [part='formula-input']::part(textarea) { text-align: right; }
  :host(:dir(rtl)) [part='grid']::part(cell) { display: block; align-content: center; }
  [part='sheets'] {
    flex: none;
    min-inline-size: 0;
    padding-inline: var(--lr-space-s);
  }
  [part='sheets']::part(body) { display: none; }

  [part='empty'], [part='error'], [part='edit-error'] {
    margin: 0;
    padding: var(--lr-space-m);
    overflow-wrap: anywhere;
  }
  [part='empty'] {
    padding-block: var(--lr-space-2xl);
    text-align: center;
    color: var(--lr-color-text-quiet);
  }
  [part='error'], [part='edit-error'] {
    color: var(--lr-color-danger);
    border-inline-start: var(--lr-border-width-thick) solid var(--lr-color-danger);
  }
  [part='edit-error'] { padding-block: var(--lr-space-xs); }

  @media (forced-colors: active) {
    [part='error'], [part='edit-error'] {
      border: var(--lr-border-width-thin) solid CanvasText;
      border-inline-start-width: var(--lr-border-width-thick);
    }
  }

  [part='status'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs) var(--lr-space-m);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-xlsx-editor-status-font-size, var(--lr-font-size-sm));
  }
  [part='status'] > * { min-inline-size: 0; overflow-wrap: anywhere; }
  [part='note'] { color: var(--lr-color-text); }
  [part='state'] { margin-inline-start: auto; }

  @container (max-width: 24rem) {
    [part='formula-bar'] { padding-inline: var(--lr-space-xs); gap: var(--lr-space-xs); }
    [part='cell-address'] { min-inline-size: var(--lr-size-2-5rem); }
    [part='state'] { margin-inline-start: 0; }
  }
`;
