import { css, type CSSResultGroup } from 'lit';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';

export const styles: CSSResultGroup = [css`
  :host { display: block; min-inline-size: 0; }
  /* The shared ladder writes a unitless 0 block padding at these tiers. The item row subtracts the
     padding from the control height inside calc(), where a unitless number cannot mix with a
     length, so the whole min-block-size would drop. Restate the same zero as a length. */
  :host([size='2xs']),
  :host([size='xs']) {
    --lr-form-control-padding-block: calc(var(--lr-space-2xs) * 0);
  }
  [part='base'] {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-menubar-gap, var(--lr-space-xs));
    box-sizing: border-box;
    padding: var(--lr-menubar-padding, var(--lr-form-control-padding-block));
    min-block-size: var(--lr-form-control-height);
    background: var(--lr-menubar-bg, var(--lr-color-surface));
    --_lr-glass-surface-fill: var(--lr-menubar-bg, var(--lr-color-surface));
    border: var(--lr-menubar-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle));
    border-radius: var(--lr-menubar-radius, var(--lr-radius));
    box-shadow: var(--lr-menubar-shadow, var(--lr-shadow-xs));
  }
  :host([frame='plain']) [part='base'] {
    background: transparent;
    border-color: transparent;
    box-shadow: none;
  }
`, ...glassSurfaceSheet];
