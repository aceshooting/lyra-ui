import { css } from 'lit';
import { catalogPickerStyles } from '../catalog-picker-trigger.styles.js';

export const styles = catalogPickerStyles('model-select', css`inline-size: 100%;`, css`
  [part='listbox'] {
    padding: var(--lr-select-listbox-padding, var(--lr-space-xs));
  }
  [part='option'] {
    min-block-size: var(--lr-select-option-min-block-size, var(--_lr-sized-option-min-height, auto));
    padding: var(--lr-select-option-padding, var(--lr-space-xs) var(--lr-space-s));
    border-radius: var(--lr-select-option-radius, var(--lr-model-select-radius, var(--_lr-model-select-radius-default)));
  }
  [part='option-icon'] {
    flex: 0 0 auto;
    line-height: var(--lr-line-height-1-4);
  }
  [part='option-label'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`);
