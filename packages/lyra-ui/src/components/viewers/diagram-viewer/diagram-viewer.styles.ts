import { css, type CSSResultGroup } from 'lit';
import { forcedColorsSelected } from '../../../internal/forced-colors.styles.js';
import {
  iconAction,
  iconActionActive,
  iconActionHover,
  outlinedActionStyles,
  outlinedIconActionDefaults,
} from '../../../internal/icon-action.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  disabledControl,
  focusRingShorthand,
  focusRingShorthandInset,
  hoverFill,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
    min-inline-size: 0;
    max-inline-size: 100%;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
  }

  .source-slot {
    display: none;
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle, var(--lr-color-border));
    border-radius: var(--lr-radius-container);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font-family: var(--lr-font);
    overflow: hidden;
  }

  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle, var(--lr-color-border));
    background: var(--lr-color-surface-raised);
    min-inline-size: 0;
  }

  .toolbar-group {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }

  [part='zoom-out'],
  [part='zoom-in'] {
    ${iconHitTarget}
    ${outlinedIconActionDefaults('var(--lr-diagram-viewer-action-hover-bg, var(--lr-color-brand-quiet))')}
    ${iconAction}
    ${iconCentring}
  }

  [part='zoom-out']:where(:not(:disabled):not([aria-disabled='true'])):hover,
  [part='zoom-in']:where(:not(:disabled):not([aria-disabled='true'])):hover {
    ${iconActionHover}
  }

  [part='zoom-out']:where(:not(:disabled):not([aria-disabled='true'])):active,
  [part='zoom-in']:where(:not(:disabled):not([aria-disabled='true'])):active {
    ${iconActionActive}
  }

  [part='zoom-out']:disabled,
  [part='zoom-in']:disabled {
    ${disabledControl}
  }

  [part='zoom-out']:focus-visible,
  [part='zoom-in']:focus-visible {
    ${focusRingShorthand}
  }

  ${outlinedActionStyles("[part='zoom-reset']", {
    padding: 'var(--lr-space-2xs) var(--lr-space-s)',
    extra: 'display: inline-flex; align-items: center; justify-content: center; font-size: var(--lr-font-size-xs); font-variant-numeric: tabular-nums;',
    hoverBackground: 'var(--lr-diagram-viewer-action-hover-bg, var(--lr-color-brand-quiet))',
    activeBackground: activeFill('var(--lr-diagram-viewer-action-hover-bg, var(--lr-color-brand-quiet))').cssText,
  })}

  ${outlinedActionStyles("[part='copy-button']", {
    padding: 'var(--lr-space-2xs) var(--lr-space-s)',
    extra: 'display: inline-flex; align-items: center; justify-content: center; gap: var(--lr-space-2xs); font-size: var(--lr-font-size-xs);',
    hoverBackground: 'var(--lr-diagram-viewer-action-hover-bg, var(--lr-color-brand-quiet))',
    activeBackground: activeFill('var(--lr-diagram-viewer-action-hover-bg, var(--lr-color-brand-quiet))').cssText,
  })}

  ${outlinedActionStyles("[part='source-toggle']", {
    padding: 'var(--lr-space-2xs) var(--lr-space-s)',
    extra: 'display: inline-flex; align-items: center; justify-content: center; font-size: var(--lr-font-size-xs);',
    hoverBackground: 'var(--lr-diagram-viewer-action-hover-bg, var(--lr-color-brand-quiet))',
    activeBackground: activeFill('var(--lr-diagram-viewer-action-hover-bg, var(--lr-color-brand-quiet))').cssText,
  })}

  [part='source-toggle'][data-active] {
    --_lr-diagram-toggle-bg: var(--lr-diagram-viewer-toggle-active-bg, var(--lr-color-brand-quiet));
    background: var(--_lr-diagram-toggle-bg);
    border-color: var(--lr-color-brand);
    color: var(--lr-color-text);
  }

  [part='source-toggle'][data-active]:where(:not(:disabled):not([aria-disabled='true'])):hover {
    background: ${hoverFill('var(--_lr-diagram-toggle-bg)')};
    border-color: var(--lr-color-brand);
  }

  [part='source-toggle'][data-active]:where(:not(:disabled):not([aria-disabled='true'])):active {
    background: ${activeFill('var(--_lr-diagram-toggle-bg)')};
    border-color: var(--lr-color-brand);
  }

  @media (forced-colors: active) {
    [part='source-toggle'][data-active]:where(:not(:disabled):not([aria-disabled='true'])):hover {
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    [part='source-toggle'][data-active]:where(:not(:disabled):not([aria-disabled='true'])):active {
      background: Highlight;
      color: HighlightText;
      border-color: HighlightText;
    }
  }
`,
  forcedColorsSelected,
  css`
  @media (forced-colors: active) {
    [part='source-toggle'][data-active]:where(:not(:disabled):not([aria-disabled='true'])):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }

    [part='source-toggle'][data-active]:where(:not(:disabled):not([aria-disabled='true'])):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
  [part='viewport'] {
    position: relative;
    min-inline-size: 0;
    min-block-size: var(--lr-diagram-viewer-min-height, var(--lr-size-10rem));
    max-block-size: var(--lr-diagram-viewer-max-height, none);
    overflow: auto;
    padding: var(--lr-space-m);
    background: var(--lr-color-surface);
  }

  /* no-hover-state: a scroll viewport is not a button target; inset ring marks keyboard focus only. */
  [part='viewport']:focus-visible {
    ${focusRingShorthandInset}
  }

  .viewport-stage {
    position: relative;
    display: flex;
    align-items: flex-start;
    justify-content: safe center;
    min-inline-size: var(--_lr-diagram-stage-inline, 100%);
    min-block-size: var(--_lr-diagram-stage-block, auto);
  }

  .viewport-stage[data-pannable] {
    cursor: grab;
  }

  .viewport-stage[data-panning] {
    cursor: grabbing;
    user-select: none;
  }

  .svg-footprint {
    position: relative;
    flex: 0 0 auto;
    inline-size: var(--_lr-diagram-footprint-inline, auto);
    block-size: var(--_lr-diagram-footprint-block, auto);
  }

  .svg-footprint[data-sized] > [part='svg'] {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    inline-size: var(--_lr-diagram-intrinsic-inline);
    block-size: var(--_lr-diagram-intrinsic-block);
  }

  [part='svg'] {
    display: inline-block;
    transform: scale(var(--_lr-diagram-zoom, 1));
    transform-origin: 0 0;
    transition: var(--_lr-motion-animation, transform var(--lr-transition-fast));
  }

  :host(:dir(rtl)) [part='svg'] {
    transform-origin: 100% 0;
  }

  [part='svg'] svg {
    display: block;
    max-inline-size: none;
    direction: ltr;
  }

  [part='svg'] svg text {
    unicode-bidi: plaintext;
  }

  [part='source'] {
    margin: 0;
    padding: var(--lr-space-m);
    overflow: auto;
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-normal);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part='error'] {
    display: flex;
    align-items: flex-start;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-s) var(--lr-space-m);
    background: var(--lr-color-danger-quiet);
    color: var(--lr-color-text);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-normal);
  }

  .error-icon {
    display: inline-flex;
    flex: 0 0 auto;
    margin-block-start: var(--lr-size-0-125rem);
    color: var(--lr-color-danger);
  }

  [part='empty'] {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    text-align: center;
  }

  @container (max-inline-size: 22rem) {
    [part='toolbar'] {
      padding: var(--lr-space-xs);
      gap: var(--lr-space-2xs);
    }

    [part='viewport'] {
      padding: var(--lr-space-s);
    }
  }

  @media (forced-colors: active) {
    .error-icon {
      color: CanvasText;
    }

    [part='error'] {
      border-color: CanvasText;
    }

    [part='svg'] svg rect,
    [part='svg'] svg polygon,
    [part='svg'] svg circle,
    [part='svg'] svg ellipse {
      fill: Canvas;
      stroke: CanvasText;
    }

    [part='svg'] svg path,
    [part='svg'] svg line,
    [part='svg'] svg polyline {
      stroke: CanvasText;
    }

    [part='svg'] svg marker path,
    [part='svg'] svg marker polygon {
      fill: CanvasText;
      stroke: CanvasText;
    }

    [part='svg'] svg text,
    [part='svg'] svg tspan {
      fill: CanvasText;
    }
  }
`,
];
