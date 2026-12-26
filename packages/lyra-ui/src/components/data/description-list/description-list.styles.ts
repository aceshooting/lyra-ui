import { css, type CSSResultGroup } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsDataFill } from '../../../internal/forced-colors.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: block;
    container: lr-description-list / inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    min-inline-size: 0;
    --_lr-description-list-row-gap: var(--lr-space-xs);
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) {
    --_lr-description-list-row-gap: var(--lr-space-2xs);
  }
  :host(:is([size='l'], [size='large'], [size='xl'])) {
    --_lr-description-list-row-gap: var(--lr-space-s);
  }
  [part='base'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    row-gap: var(--lr-description-list-row-gap, var(--_lr-description-list-row-gap));
    column-gap: var(--lr-description-list-column-gap, var(--lr-space-m));
    margin: 0;
    font-size: var(--lr-description-list-font-size, var(--lr-font-size-sm));
    --_lr-description-list-value-column: 2;
  }
  slot {
    display: contents;
  }
  [part='label'],
  ::slotted(dt) {
    grid-column: 1;
    color: var(--lr-description-list-label-color, var(--lr-color-text-quiet));
    font-weight: var(--lr-description-list-label-font-weight, var(--lr-font-weight-medium));
    overflow-wrap: anywhere;
  }
  [part='label'][data-lead] {
    display: flex;
    align-items: center;
    gap: var(--lr-description-list-lead-gap, var(--lr-space-xs));
  }
  [part~='lead'] {
    flex: none;
    --_lr-description-list-lead-inline: var(--lr-description-list-lead-inline-size, var(--lr-icon-size, calc(var(--lr-size-1em) * 1.25)));
    inline-size: var(--_lr-description-list-lead-inline);
    color: var(--lr-description-list-lead-color, inherit);
  }
  [part~='swatch'] {
    --_lr-description-list-swatch-size: var(--lr-description-list-swatch-size, var(--lr-size-0-75em));
    inline-size: var(--_lr-description-list-swatch-size);
    block-size: var(--_lr-description-list-swatch-size);
    margin-inline: max(0px, calc((var(--_lr-description-list-lead-inline) - var(--_lr-description-list-swatch-size)) / 2));
    border-radius: var(--lr-description-list-swatch-radius, var(--lr-radius-xs));
    background: var(--_lr-description-list-swatch);
    box-shadow: inset 0 0 0 var(--lr-border-width-thin) color-mix(in srgb, currentColor 25%, transparent);
    /* Forced colours would replace the chip's only paint with the page background; the shared data
       fill rule below keeps this colour there and draws a system-colour edge around it. */
    --_lr-forced-data-fill: var(--_lr-description-list-swatch);
  }
  [part='value'],
  ::slotted(dd) {
    grid-column: var(--_lr-description-list-value-column);
    margin: 0;
    color: var(--lr-description-list-value-color, inherit);
    font-weight: var(--lr-description-list-value-font-weight, inherit);
    font-family: var(--lr-description-list-value-font-family, inherit);
    overflow-wrap: anywhere;
  }
  [part='value'][data-align='end'],
  ::slotted(dd[data-align='end']) {
    text-align: end;
    font-variant-numeric: tabular-nums;
  }
  :host([columns='1']) [part='base'] {
    grid-template-columns: minmax(0, 1fr);
    --_lr-description-list-value-column: 1;
  }
  @container lr-description-list ${compactContainerQuery} {
    :host(:not([columns='1'], [columns='2'])) [part='base'] {
      grid-template-columns: minmax(0, 1fr);
      --_lr-description-list-value-column: 1;
    }
  }
  `, forcedColorsDataFill];
