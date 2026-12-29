import { css } from 'lit';
import { noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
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

  [part='limit'] {
    ${noticeText}
  }
`;
