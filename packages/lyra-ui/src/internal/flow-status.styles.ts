import { css } from 'lit';

/** Maps `[data-status]` to `--_lr-flow-status-paint`, the one status palette every flow surface
 *  reads. A host-defined variant sets `--_lr-flow-status-variant-paint` inline on the same element
 *  (see `flowStatusVariantPaint()`); it wins while its consumer color is set, otherwise the
 *  built-in status color shows. An element without a variant resets an inherited one. */
export const flowStatusPaint = css`
  [data-status] {
    --_lr-flow-status-paint: var(--_lr-flow-status-variant-paint, var(--_lr-flow-status-base-paint));
  }
  [data-status]:not([data-status-variant]) {
    --_lr-flow-status-variant-paint: initial;
  }
  [data-status='pending'] {
    --_lr-flow-status-base-paint: var(--lr-flow-status-pending-color, var(--lr-color-border-strong));
  }
  [data-status='running'] {
    --_lr-flow-status-base-paint: var(--lr-flow-status-running-color, var(--lr-color-brand));
  }
  [data-status='success'] {
    --_lr-flow-status-base-paint: var(--lr-flow-status-success-color, var(--lr-color-success));
  }
  [data-status='error'] {
    --_lr-flow-status-base-paint: var(--lr-flow-status-error-color, var(--lr-color-danger));
  }
  [data-status='denied'] {
    --_lr-flow-status-base-paint: var(--lr-flow-status-denied-color, var(--lr-color-warning));
  }
`;
