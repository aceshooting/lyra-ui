import { focusRing } from '../../../internal/interactive-control.styles.js';
import { panelFrame, panelFrameLegend, panelFramePlain } from '../../../internal/panel-frame.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    ${blockHost}
  }

  [part='base'] {
    ${panelFrame}
  }

  `, panelFrameLegend, css`

  [part='description'] {
    margin-block: var(--lr-space-xs) var(--lr-space-s);
    overflow-wrap: anywhere;
  }

  [part='scope-row'] {
    display: grid;
    min-inline-size: 0;
    max-inline-size: 100%;
    grid-template-columns: minmax(0, auto) minmax(0, 1fr);
    gap: var(--lr-space-xs);
    padding-block: var(--lr-space-xs);
    border-block: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  [part='scope-label'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-medium);
    overflow-wrap: anywhere;
  }

  [part='scope'] {
    min-inline-size: 0;
    unicode-bidi: isolate;
    overflow-wrap: anywhere;
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
  }

  [part='status'] {
    margin-block: var(--lr-space-s);
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-medium);
  }

  [part='status']:where([data-status='denied']) {
    color: var(--lr-decision-negative-color, var(--lr-color-danger));
  }
  [part='status']:where([data-status='granted'], [data-status='approved']) {
    color: var(--lr-decision-positive-color, var(--lr-color-success));
  }
  /* no-hover-state: a read-only status that only takes focus by script. */
  [part='status']:focus-visible {
    ${focusRing}
  }

  [part='actions'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
  }

  `, panelFramePlain];
