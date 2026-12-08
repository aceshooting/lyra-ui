import { iconActionStyles } from '../../../internal/icon-action.styles.js';
import { css } from 'lit';
import { activeFill } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: inline-flex;
    max-inline-size: 100%;
    min-inline-size: 0;
  }
  [part='base'] {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    max-inline-size: 100%;
    min-inline-size: 0;
    gap: var(--lr-space-2xs);
    font: inherit;
    color: var(--lr-color-text-quiet);
  }
  ${iconActionStyles(":where([part='previous-button'], [part='next-button'])", {
    color: 'inherit',
    hoverBackground: 'var(--lr-color-brand-quiet)',
    hoverColor: 'var(--lr-color-brand)',
    activeBackground: activeFill('var(--lr-icon-button-hover-bg, var(--lr-color-brand-quiet))').cssText,
    activeColor: 'var(--lr-icon-button-hover-color, var(--lr-color-brand))',
  })}
  :where([part='previous-button'], [part='next-button']) {
    --_lr-icon-button-radius-default: var(--lr-radius-xs);
  }
  [part='previous-glyph'],
  [part='next-glyph'] {
    display: inline-flex;
    line-height: var(--lr-line-height-none);
  }
  [part='previous-glyph'] {
    transform: rotate(180deg);
  }
  [part='next-glyph'] {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) [part='previous-glyph'] {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) [part='next-glyph'] {
    transform: rotate(180deg);
  }
  [part='position'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-xs);
    font-variant-numeric: tabular-nums;
  }
`;
