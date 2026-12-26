import { css } from 'lit';

/** The plain-text arguments an approval surface shows while the JSON viewer is missing. */
export const approvalArgumentsStyles = css`
  .arguments-text,
  .arguments-error {
    min-inline-size: 0;
    margin: 0;
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  .arguments-text {
    /* JSON is left-to-right notation whatever the surrounding direction. */
    direction: ltr;
    text-align: start;
    white-space: pre-wrap;
    font-family: var(--lr-font-mono);
  }
  .arguments-error {
    color: var(--lr-color-danger);
  }
`;
