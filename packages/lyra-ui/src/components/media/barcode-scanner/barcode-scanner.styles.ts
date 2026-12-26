import { css } from 'lit';
import { compactContainerQuery, mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsSelected } from '../../../internal/forced-colors.styles.js';
import { iconActionStyles, outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  hoverFill,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { containerHost, wrapGuard } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
  }

  :host([size='2xs']),
  :host([size='xs']) {
    --_lr-scanner-min-height: var(--lr-size-10rem);
  }

  :host([size='s']),
  :host([size='small']) {
    --_lr-scanner-min-height: var(--lr-size-12rem);
  }

  :host([size='l']),
  :host([size='large']) {
    --_lr-scanner-min-height: var(--lr-size-16rem);
  }

  :host([size='xl']) {
    --_lr-scanner-min-height: var(--lr-size-18rem);
  }

  [part='base'] {
    display: grid;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
    white-space: normal;
  }

  [part='viewport'] {
    position: relative;
    display: grid;
    place-items: center;
    overflow: hidden;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--lr-barcode-scanner-min-height, var(--_lr-scanner-min-height, var(--lr-size-14rem)));
    aspect-ratio: var(--lr-barcode-scanner-aspect-ratio, 4 / 3);
    border-radius: var(--lr-barcode-scanner-radius, var(--lr-radius-container));
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    background-color: var(--lr-barcode-scanner-bg, var(--lr-color-overlay-strong));
    color: var(--lr-color-on-strong-overlay);
  }

  :host(:state(dragging)) [part='viewport'],
  [part='viewport'][data-dragging] {
    outline: var(--lr-border-width-medium) dashed var(--lr-color-brand);
    outline-offset: calc(-1 * var(--lr-border-width-medium));
  }

  [part='video'] {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }

  [part='reticle'] {
    position: relative;
    grid-area: 1 / 1;
    z-index: var(--lr-layer-content);
    pointer-events: none;
    inline-size: var(--lr-barcode-scanner-reticle-size, min(68%, var(--lr-size-14rem)));
    aspect-ratio: 4 / 3;
    border: var(--lr-border-width-medium) solid var(--lr-barcode-scanner-reticle-color, var(--lr-color-brand));
    border-radius: var(--lr-radius-xs);
    overflow: hidden;
    opacity: var(--lr-opacity-disabled);
  }

  [part='viewport'][data-state='scanning'] [part='reticle'] {
    opacity: 1;
  }

  [part='scan-line'] {
    position: absolute;
    inset-inline: var(--lr-space-xs);
    inset-block-start: 50%;
    block-size: var(--lr-border-width-medium);
    background-color: var(--lr-barcode-scanner-reticle-color, var(--lr-color-brand));
    opacity: 0;
  }

  [part='viewport'][data-state='scanning'] [part='scan-line'] {
    opacity: 1;
    animation: var(
      --_lr-motion-animation,
      lr-barcode-scanner-sweep var(--lr-barcode-scanner-scan-duration, var(--lr-duration-ambient))
        var(--lr-easing-emphasized) infinite alternate
    );
  }

  @keyframes lr-barcode-scanner-sweep {
    from {
      inset-block-start: var(--lr-space-xs);
    }

    to {
      inset-block-start: calc(100% - var(--lr-space-xs) - var(--lr-border-width-medium));
    }
  }

  .overlay-slot {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-content);
    display: grid;
    place-items: center;
    pointer-events: none;
  }

  .overlay-slot ::slotted(*) {
    pointer-events: auto;
  }

  .viewport-message {
    position: relative;
    grid-area: 1 / 1;
    z-index: var(--lr-layer-content);
    display: grid;
    gap: var(--lr-space-xs);
    justify-items: center;
    max-inline-size: 100%;
    padding: var(--lr-space-m);
    text-align: center;
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-normal);
    color: var(--lr-color-on-strong-overlay);
    ${wrapGuard}
  }

  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  ${outlinedActionStyles(":is([part='start-button'], [part='upload-button'])", {
    padding: 'var(--lr-space-xs) var(--lr-space-s)',
    extra:
      'display: inline-flex; align-items: center; justify-content: center; gap: var(--lr-space-xs); font-size: var(--lr-form-control-font-size); line-height: var(--lr-line-height-compact);',
  })}

  [part='pause-button'],
  [part='switch-camera-button'],
  [part='torch-button'] {
    --_lr-icon-button-border-default: var(--lr-border-width-thin) solid var(--lr-color-border);
  }

  ${iconActionStyles(":where([part='pause-button'], [part='switch-camera-button'], [part='torch-button'])", {
    background: 'var(--lr-color-surface)',
    color: 'var(--lr-color-text)',
    hoverBackground: hoverFill('var(--lr-color-surface)').cssText,
    activeBackground: activeFill('var(--lr-color-surface)').cssText,
  })}

  [part='pause-button'][aria-pressed='true'],
  [part='torch-button'][aria-pressed='true'] {
    background: var(--lr-color-brand-quiet);
    color: var(--lr-color-brand);
    border: var(--lr-border-width-thin) solid var(--lr-color-brand);
  }

  [part='pause-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):hover,
  [part='torch-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):hover {
    background: ${hoverFill('var(--lr-color-brand-quiet)')};
  }

  [part='pause-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):active,
  [part='torch-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):active {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }

  [part='camera-select'] {
    flex: 1 1 var(--lr-size-10rem);
    min-inline-size: 0;
    max-inline-size: 100%;
    min-block-size: var(--lr-icon-button-size);
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background-color: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-form-control-font-size);
    line-height: var(--lr-line-height-compact);
    cursor: pointer;
    ${interactiveTransition}
  }

  [part='camera-select']:where(:not(:disabled)):hover {
    background-color: ${hoverFill('var(--lr-color-surface)')};
  }

  [part='camera-select']:where(:not(:disabled)):active {
    background-color: ${activeFill('var(--lr-color-surface)')};
  }

  [part='camera-select']:focus-visible {
    ${focusRing}
  }

  [part='camera-select']:disabled {
    ${disabledControl}
  }

  [part='status'],
  [part='error'] {
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    border-radius: var(--lr-radius-xs);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-normal);
    text-align: start;
    ${wrapGuard}
  }

  [part='status'] {
    color: var(--lr-color-text-quiet);
    background-color: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  [part='error'] {
    color: var(--lr-color-danger);
    background-color: var(--lr-color-danger-quiet);
    border: var(--lr-border-width-thin) solid var(--lr-color-danger);
  }

  .button-icon {
    display: inline-flex;
    flex: none;
    line-height: 0;
  }

  @container ${mediumContainerQuery} {
    [part='camera-select'] {
      flex-basis: 100%;
    }
  }

  @container ${compactContainerQuery} {
    [part='viewport'] {
      min-block-size: var(--lr-barcode-scanner-min-height, var(--lr-size-10rem));
    }

    [part='start-button'],
    [part='upload-button'] {
      flex: 1 1 auto;
    }
  }

  ${forcedColorsSelected}

  @media (forced-colors: active) {
    [part='viewport'] {
      background-color: Canvas;
      color: CanvasText;
      border-color: CanvasText;
    }

    .viewport-message {
      color: CanvasText;
    }

    [part='reticle'] {
      border-color: Highlight;
    }

    [part='scan-line'] {
      forced-color-adjust: none;
      background-color: Highlight;
    }

    [part='status'],
    [part='error'] {
      background-color: Canvas;
      color: CanvasText;
      border-color: CanvasText;
    }

    [part='camera-select']:where(:not(:disabled)):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }

    [part='camera-select']:where(:not(:disabled)):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }

    [part='pause-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])),
    [part='torch-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])),
    [part='pause-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):hover,
    [part='torch-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):hover,
    [part='pause-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):active,
    [part='torch-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    [part='pause-button'][aria-pressed='true']:focus-visible,
    [part='torch-button'][aria-pressed='true']:focus-visible {
      outline-color: HighlightText;
    }

    [part='pause-button']:disabled,
    [part='switch-camera-button']:disabled,
    [part='torch-button']:disabled,
    [part='camera-select']:disabled {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }
  }
`;
