import { css } from 'lit';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { focusRingInwardMax } from '../../../internal/interactive-control.styles.js';
import { blockHost, inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    ${inlineSizeContainer}
  }
  :host([placement='floating']) {
    position: fixed;
    inset-inline-end: var(--lr-space-m);
    inset-block-end: var(--lr-space-m);
    inline-size: min(var(--lr-size-28rem), calc(100% - 2 * var(--lr-space-m)));
    z-index: var(--lr-transfer-manager-z-index, var(--lr-layer-popover));
  }
  [part='base'] {
    min-inline-size: 0;
    max-block-size: inherit;
    overflow-wrap: anywhere;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  :host([placement='floating']) [part='base'] {
    max-block-size: calc(100dvb - 2 * var(--lr-space-m));
    overflow: auto;
    box-shadow: var(--lr-shadow-l);
  }
  :host([embedded]) [part='base'] {
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  [part='header'], [part='summary'], [part='limit'], [part='load-error'], [part='panel'] {
    padding: var(--lr-space-xs) var(--lr-space-s);
  }
  [part='summary'], [part='metrics'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs) var(--lr-space-s);
    min-inline-size: 0;
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  progress {
    display: block;
    inline-size: 100%;
    max-inline-size: 100%;
    min-inline-size: 0;
    accent-color: var(--lr-color-brand);
  }
  [part='overall-progress'], [part='progress'] {
    flex-basis: 100%;
  }
  [part='panel'] {
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  :host([embedded]) [part='panel'] {
    padding: 0;
    border-block-start: 0;
  }
  [part='limit'] {
    margin: 0;
    font-size: var(--lr-font-size-sm);
  }
  :host([embedded]) :is([part='limit'], [part='load-error']) { padding-inline: 0; }
  [part='list'] {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  [part='item'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--lr-space-2xs) var(--lr-space-s);
    padding-block: var(--lr-space-s);
  }
  [part='item'] + [part='item'] {
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  .title {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  .title ::slotted(*) { flex: 0 0 auto; }
  [part='name'] { flex: 1 1 auto; min-inline-size: 0; }
  [part='name'] { font-weight: var(--lr-font-weight-semibold); }
  /* no-hover-state: a row or the region only receives focus from script after a removal; neither is a control. */
  [part='item']:focus-visible, [part='base']:focus-visible { ${focusRingInwardMax} }
  [part='status'] { font-size: var(--lr-font-size-sm); }
  [part='status'][data-status-variant='brand'] { color: var(--lr-color-brand); }
  [part='status'][data-status-variant='success'] { color: var(--lr-color-success); }
  [part='status'][data-status-variant='warning'] { color: var(--lr-color-warning); }
  [part='status'][data-status-variant='danger'] { color: var(--lr-color-danger); }
  [part='detail'] {
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  /* Keep <bdi> grid items aligned with the row's inline-start edge under RTL. */
  :host(:dir(ltr)) :is([part='name'], [part='detail']) { text-align: left; }
  :host(:dir(rtl)) :is([part='name'], [part='detail']) { text-align: right; }
  [part='item'] [part='progress'], [part='detail'], [part='metrics'], [part='item-actions'], [part='content'], ::slotted(*) {
    grid-column: 1 / -1;
    min-inline-size: 0;
  }
  [part='bulk-actions'], [part='item-actions'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
  }
  [part='pagination'] { padding-block-start: var(--lr-space-s); }
  [part='empty'] {
    margin: 0;
    padding-block: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
  }
  ${outlinedActionStyles('[part="action"]', {
    extra: 'display: inline-flex; align-items: center; gap: var(--lr-space-2xs);',
  })}
  ${outlinedActionStyles('[part="disclosure"]', {
    extra: 'display: inline-flex; align-items: center; gap: var(--lr-space-xs); font-weight: var(--lr-font-weight-semibold);',
  })}
  .chevron { display: inline-flex; flex: none; transform: rotate(-90deg); }
  [aria-expanded='false'] > .chevron { transform: rotate(90deg); }
  [part='action'][data-icon-only] {
    padding: 0;
    ${iconCentring}
  }
  [part='action-icon'] {
    display: inline-flex;
    align-items: center;
    flex: 0 0 auto;
  }
  [part='action'], [part='disclosure'] {
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    text-align: start;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  @container ${mediumContainerQuery} {
    [part='item'] { grid-template-columns: minmax(0, 1fr); }
  }
`;
