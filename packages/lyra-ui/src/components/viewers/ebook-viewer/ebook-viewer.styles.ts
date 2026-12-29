import { css } from 'lit';
import { noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
  }
  [part="base"] {
    gap: var(--lr-space-s);
    /* Fills a definite host height so the reading area can use it; an auto-height host is unchanged. */
    block-size: 100%;
    min-block-size: 0;
  }
  [part="toolbar"] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part="mount"] {
    flex: 1 1 auto;
    /* A lower cap wins over the minimum. */
    min-block-size: min(var(--lr-size-10rem), var(--lr-ebook-viewer-max-height, var(--lr-size-10rem)));
    max-block-size: var(--lr-ebook-viewer-max-height, none);
    overflow: hidden;
  }
  [part="mount"] iframe {
    display: block;
    border: none;
  }
  .status-note {
    margin: 0;
    padding: var(--lr-space-l);
    text-align: center;
    color: var(--lr-color-text-quiet);
  }
  [part='limit'] {
    ${noticeText}
  }
`;
