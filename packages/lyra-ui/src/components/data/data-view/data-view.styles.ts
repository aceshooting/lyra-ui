import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }

  :host([hidden]) {
    display: none;
  }

  [part~='base'] {
    display: block;
    min-inline-size: 0;
  }

  [part='view'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }

  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }

  [part='column-picker'] {
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='table'],
  [part='chart'] {
    min-inline-size: 0;
  }

  lr-table[hidden],
  lr-lite-chart[hidden] {
    display: none;
  }
`;
