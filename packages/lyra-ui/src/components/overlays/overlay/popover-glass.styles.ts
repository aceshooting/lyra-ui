import { css, type CSSResultGroup } from 'lit';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';

// Keep popover-only material initialization outside the module also consumed by tooltips.
export const glassPopoverStyles: CSSResultGroup = [
  css`
    [part~="popup"] {
      --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)));
    }
  `,
  glassIndependentRootStyles,
  glassScrollLayerStyles,
  ...glassSurfaceFor('[part~="popup"]', true),
];
