import { css } from 'lit';

/** The notice that a part of a component could not be loaded, shared by every host that shows one. */
export const loadErrorStyles = css`
  [part='load-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
`;
