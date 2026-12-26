import { css } from 'lit';
import {
  forcedColorsInteractiveOutline,
  forcedColorsPart,
} from '../../../internal/forced-colors.styles.js';
import {
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import {
  formControlChrome,
  formControlLabelPlacement,
} from '../../../internal/form-control/chrome.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  focusRingInset,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }

  ${formControlChrome}
  ${formControlLabelPlacement}
  ${formControlRequiredMarker}

  [part='form-control'] {
    inline-size: 100%;
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
  }

  [part='form-control'],
  [part~='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }

  [part='base'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: stretch;
    gap: var(--lr-transfer-list-gap, var(--lr-space-s));
    inline-size: 100%;
    min-inline-size: 0;
  }

  [part~='pane'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: 100%;
    border: var(--lr-border-width-thin) solid
      var(--lr-transfer-list-pane-border-color, var(--lr-color-border));
    border-radius: var(--lr-transfer-list-radius, var(--lr-radius-container));
    background: var(--lr-transfer-list-pane-bg, var(--lr-color-surface));
    overflow: hidden;
  }

  :host(:disabled) [part~='pane'] {
    opacity: var(--lr-opacity-disabled);
  }

  [part='pane-header'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-2xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid
      var(--lr-transfer-list-pane-border-color, var(--lr-color-border));
    background: var(--lr-transfer-list-header-bg, var(--lr-color-surface-raised));
  }

  [part='select-all'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    cursor: pointer;
    border-radius: var(--lr-radius-xs);
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  [part='select-all']:hover:where(:not(:has(:disabled))) {
    color: var(--lr-color-brand);
  }
  [part='select-all']:active:where(:not(:has(:disabled))) {
    color: var(--lr-color-text);
  }

  [part='select-all-checkbox'] {
    flex: 0 0 auto;
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    margin: 0;
    accent-color: var(--lr-color-brand);
    cursor: pointer;
  }
  [part='select-all-checkbox']:focus-visible {
    ${focusRing}
  }
  [part='select-all-checkbox']:disabled {
    ${disabledControl}
  }

  [part='pane-title'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='pane-count'] {
    flex: 0 0 auto;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part='reorder-actions'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs);
    flex: 0 0 auto;
  }

  [part~='reorder-button'] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: var(--lr-border-width-thin) solid
      var(--lr-transfer-list-action-border-color, var(--lr-color-border));
    border-radius: var(--lr-radius-xs);
    background: var(--lr-transfer-list-action-bg, var(--lr-color-surface));
    color: var(--lr-color-text);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part~='reorder-button']:hover:where(:not(:disabled)) {
    background: var(--lr-transfer-list-action-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(--lr-transfer-list-action-hover-border-color, var(--lr-color-brand));
  }
  [part~='reorder-button']:active:where(:not(:disabled)) {
    background: var(
      --lr-transfer-list-action-active-bg,
      ${activeFill('var(--lr-transfer-list-action-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part~='reorder-button']:focus-visible {
    ${focusRing}
  }
  [part~='reorder-button']:disabled {
    ${disabledControl}
  }

  [part='reorder-icon'] {
    display: inline-flex;
  }
  .reorder-icon--up {
    transform: rotate(-90deg);
  }
  .reorder-icon--down {
    transform: rotate(90deg);
  }

  [part='search'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border-block-end: var(--lr-border-width-thin) solid
      var(--lr-transfer-list-pane-border-color, var(--lr-color-border));
    background: var(--lr-transfer-list-pane-bg, var(--lr-color-surface));
  }

  [part='search-icon'] {
    display: inline-flex;
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    margin-inline-start: var(--lr-space-2xs);
  }

  [part='search-input'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: var(--lr-form-control-height, var(--lr-size-2-5rem));
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--lr-font-size-sm);
    outline: none;
  }
  [part='search-input']:focus-visible {
    ${focusRing}
    border-radius: var(--lr-radius-xs);
  }
  [part='search-input']:disabled {
    ${disabledControl}
  }

  [part='search-clear'] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part='search-clear']:hover:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: var(--lr-transfer-list-search-clear-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='search-clear']:active:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: ${activeFill(
      'var(--lr-transfer-list-search-clear-hover-bg, var(--lr-color-brand-quiet))',
    )};
  }
  [part='search-clear']:focus-visible {
    ${focusRing}
  }

  [part='list-viewport'] {
    position: relative;
    flex: 1 1 auto;
    box-sizing: border-box;
    block-size: var(--lr-transfer-list-pane-height, var(--lr-size-18rem));
    min-block-size: var(--lr-icon-button-size);
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }
  [part='list-viewport'][hidden] {
    display: none;
  }
  [part='list-viewport']:has([part~='list']:focus-visible) {
    ${focusRingInset}
  }

  [part~='list'] {
    box-sizing: border-box;
    min-block-size: 100%;
    padding: var(--lr-space-2xs);
    outline: none;
  }
  [part~='list'][data-virtualized] {
    padding-inline: var(--lr-space-2xs);
  }
  [part~='list']:focus-visible {
    outline: none;
  }

  [part='group'] {
    display: block;
    min-inline-size: 0;
  }

  [part='group-label'] {
    padding: var(--lr-space-xs) var(--lr-space-s) var(--lr-space-2xs);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text-quiet);
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  [part='item'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
    text-align: start;
    cursor: pointer;
    user-select: none;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  [part='item'][data-virtualized] {
    block-size: var(--_lr-transfer-list-virtual-row-height, var(--lr-size-2-5rem));
    min-block-size: var(--_lr-transfer-list-virtual-row-height, var(--lr-size-2-5rem));
  }
  [part='item'][aria-selected='true'] {
    background: var(--lr-transfer-list-item-selected-bg, var(--lr-color-brand-quiet));
    border-color: var(--lr-transfer-list-item-selected-border-color, var(--lr-color-brand));
    color: var(--lr-color-text);
  }
  [part='item'][data-active] {
    border-color: var(--lr-transfer-list-item-active-border-color, var(--lr-color-brand));
  }
  [part='item']:where(:not([aria-disabled='true'])):hover {
    background: var(--lr-transfer-list-item-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='item']:where(:not([aria-disabled='true'])):active {
    background: var(
      --lr-transfer-list-item-active-bg,
      ${activeFill('var(--lr-transfer-list-item-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part='item'][aria-disabled='true'] {
    ${disabledControl}
  }
  :host([readonly]) [part='item'] {
    cursor: default;
  }

  [part~='item-checkbox'] {
    display: inline-flex;
    flex: 0 0 auto;
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    color: var(--lr-color-on-brand);
    box-sizing: border-box;
    ${iconCentring}
  }
  [part~='item-checkbox-checked'] {
    border-color: var(--lr-color-brand);
    background: var(--lr-color-brand);
  }
  [part='item-checkbox-icon'] {
    display: inline-flex;
    font-size: var(--lr-font-size-xs);
  }

  [part='item-content'] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
  }

  [part='item-label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='item'][data-virtualized] [part='item-label'] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part='item-description'] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='item'][aria-selected='true'] [part='item-description'],
  [part='item']:where(:not([aria-disabled='true'])):hover [part='item-description'],
  [part='item']:where(:not([aria-disabled='true'])):active [part='item-description'] {
    color: var(--lr-color-text);
  }

  [part='item-group'] {
    flex: 0 1 auto;
    max-inline-size: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  [part='item'][aria-selected='true'] [part='item-group'],
  [part='item']:where(:not([aria-disabled='true'])):hover [part='item-group'],
  [part='item']:where(:not([aria-disabled='true'])):active [part='item-group'] {
    color: var(--lr-color-text);
  }

  [part='empty'] {
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    block-size: var(--lr-transfer-list-pane-height, var(--lr-size-18rem));
    padding: var(--lr-space-m);
    text-align: center;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  [part='actions'] {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: var(--lr-space-xs);
    flex: 0 0 auto;
  }

  [part~='action-button'] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: var(--lr-border-width-thin) solid
      var(--lr-transfer-list-action-border-color, var(--lr-color-border));
    border-radius: var(--lr-radius);
    background: var(--lr-transfer-list-action-bg, var(--lr-color-surface));
    color: var(--lr-color-text);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part~='action-button']:hover:where(:not(:disabled)) {
    background: var(--lr-transfer-list-action-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(--lr-transfer-list-action-hover-border-color, var(--lr-color-brand));
  }
  [part~='action-button']:active:where(:not(:disabled)) {
    background: var(
      --lr-transfer-list-action-active-bg,
      ${activeFill('var(--lr-transfer-list-action-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part~='action-button']:focus-visible {
    ${focusRing}
  }
  [part~='action-button']:disabled {
    ${disabledControl}
  }

  [part='action-icon'] {
    display: inline-flex;
    transition: var(--_lr-motion-animation, transform var(--lr-transition-fast));
  }
  .action-icon--left {
    transform: rotate(180deg);
  }
  :host(:dir(rtl)) .action-icon--right {
    transform: scaleX(-1);
  }
  :host(:dir(rtl)) .action-icon--left {
    transform: scaleX(-1) rotate(180deg);
  }

  @container (max-width: 34rem) {
    [part='base'] {
      grid-template-columns: minmax(0, 1fr);
    }
    [part='actions'] {
      flex-direction: row;
      flex-wrap: wrap;
    }
    [part='actions'] .action-icon--right,
    :host(:dir(rtl)) [part='actions'] .action-icon--right {
      transform: rotate(90deg);
    }
    [part='actions'] .action-icon--left,
    :host(:dir(rtl)) [part='actions'] .action-icon--left {
      transform: rotate(-90deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='select-all'],
    [part='item'],
    [part~='action-button'],
    [part~='reorder-button'],
    [part='search-clear'],
    [part='action-icon'] {
      transition: none;
    }
  }

  ${formControlInvalidBorder(css`[part~='pane']`)}
  ${formControlTouchFontFloor(css`[part='search-input']`, css`var(--lr-font-size-sm)`)}

  @media (hover: none), (pointer: coarse) {
    [part='search-input'] {
      min-block-size: max(
        var(--lr-form-control-height, var(--lr-size-2-5rem)),
        var(--_lr-touch-target-min)
      );
    }
    [part='item'][data-virtualized] {
      --_lr-transfer-list-virtual-row-height: max(
        var(--lr-size-2-5rem),
        var(--_lr-touch-target-min)
      );
    }
  }

  ${forcedColorsPart(
    "[part='item']:not([aria-disabled='true']):is([aria-selected='true'], [data-active]), [part='item']:where(:not([aria-disabled='true'])):is(:hover, :active)",
  )}
  ${forcedColorsInteractiveOutline(
    "[part~='action-button']:not(:disabled), [part~='reorder-button']:not(:disabled), [part='search-clear']:not(:disabled)",
  )}

  @media (forced-colors: active) {
    [part~='pane'] {
      border-color: ButtonText;
    }
    :host(:disabled) [part~='pane'] {
      border-color: GrayText;
    }
    [part='item'][aria-disabled='true'] {
      opacity: 1;
      background-color: Canvas;
      color: GrayText;
      border-color: GrayText;
    }
    [part='item']:not([aria-disabled='true']):is([aria-selected='true'], [data-active]) [part='item-description'],
    [part='item']:not([aria-disabled='true']):is([aria-selected='true'], [data-active]) [part='item-group'],
    [part='item']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='item-description'],
    [part='item']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='item-group'] {
      color: HighlightText;
    }
    [part~='item-checkbox'] {
      background-color: Canvas;
      border-color: CanvasText;
      color: CanvasText;
    }
    [part='item']:not([aria-disabled='true']):is([aria-selected='true'], [data-active]) [part~='item-checkbox'],
    [part='item']:where(:not([aria-disabled='true'])):is(:hover, :active) [part~='item-checkbox'] {
      background-color: Canvas;
      border-color: HighlightText;
      color: CanvasText;
    }
    [part~='item-checkbox-checked'],
    [part='item']:not([aria-disabled='true']):is([aria-selected='true'], [data-active]) [part~='item-checkbox-checked'],
    [part='item']:where(:not([aria-disabled='true'])):is(:hover, :active)
      [part~='item-checkbox-checked'] {
      forced-color-adjust: none;
      background-color: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
  }
`;
