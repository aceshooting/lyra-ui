import { css } from 'lit';

/** Shared frame for document viewers with a bordered surface. */
export const viewerFrameStyles = css`
  [part="base"] {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    overflow: hidden;
  }
`;

/** Shared visible error text for document viewers' `[part="error"]`. */
export const viewerErrorStyles = css`
  [part="error"] {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }
`;
