import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { nativeControlSurface } from '../../../internal/native-control-surface.styles.js';
import { blockHost, panelListItem } from '../../../internal/layout-fragments.styles.js';
import { activeFill, disabledControl, focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { panelFrame, panelFrameLegend, panelFramePlain } from '../../../internal/panel-frame.styles.js';
import { css, type CSSResultGroup } from 'lit';

export const styles: CSSResultGroup = [css`
  :host {
    ${blockHost}
  }

  [part='base'] {
    ${panelFrame}
  }

  `, panelFrameLegend, css`

  [part='list'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    gap: var(--lr-space-2xs);
  }

  [part='rule'] {
    ${panelListItem}

    grid-template-columns: minmax(0, 1fr) minmax(var(--lr-size-8rem), auto);

  }

  [part='rule-copy'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    gap: var(--lr-space-2xs);
  }

  [part='rule-label'] {
    font-weight: var(--lr-font-weight-medium);
    overflow-wrap: anywhere;
  }

  [part='description'],
  [part='scope'] {
    max-inline-size: 100%;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  [part='decision'] {
    min-inline-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    min-block-size: max(var(--lr-icon-button-size), var(--lr-form-control-height, var(--lr-theme-form-control-height-m, var(--lr-size-2-25rem))));
    padding-inline: var(--lr-form-control-padding-inline, var(--lr-space-m));
    ${nativeControlSurface}
    border-radius: var(--lr-form-control-radius, var(--lr-theme-form-control-radius, var(--lr-radius)));
    color-scheme: inherit;
    ${interactiveTransition}
  }

  /* The browser paints the select's popup from these options; without an explicit surface/text
     pairing it falls back to UA colors -- a white panel in dark themes. */
  [part='decision'] option {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }

  [part='decision']:where(:not(:disabled):not([data-readonly])):hover {
    background: var(--lr-color-surface-raised);
  }

  [part='decision']:where(:not(:disabled):not([data-readonly])):active {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }

  /* no-hover-state: these focus fallbacks take focus only by script, when no decision remains operable. */
  [part='legend']:focus-visible,
  [part='base']:focus-visible,
  [part='list']:focus-visible,
  [part='empty']:focus-visible {
    ${focusRing}
  }

  [part='decision']:focus-visible {
    ${focusRing}
  }

  [part='decision']:where([data-readonly]) {
    display: inline-block;
    min-inline-size: 0;
    padding-block: var(--lr-space-2xs);
    padding-inline: 0;
    border: none;
    background: none;
    min-block-size: 0;
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='decision']:disabled {
    ${disabledControl}
  }

  [part='empty'],
  [part='limit'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  `, panelFramePlain, css`
  ${forcedColorsInteractiveOutline("[part='decision']:not(:disabled):not([data-readonly])")}
  @media (forced-colors: active) {
    [part='decision']:disabled {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
  }
`];
