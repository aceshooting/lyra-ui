import { css } from 'lit';

/**
 * The colours of the document page. A Word page is white paper in every theme, so these stay fixed
 * instead of following the library's light and dark tokens. This is the one reviewed source of the
 * raw values; the editor stylesheet reads them through the private properties.
 */
export const docxPaperTokens = css`
  :host {
    --_lr-docx-paper: white;
    --_lr-docx-paper-ink: black;
    --_lr-docx-paper-grid: #d9d9d9;
    --_lr-docx-paper-tick: #595959;
  }
`;
