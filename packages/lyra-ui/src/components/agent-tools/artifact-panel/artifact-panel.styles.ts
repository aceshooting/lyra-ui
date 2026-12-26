import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, focusRingInset, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    overflow: hidden;
    block-size: 100%;
  }
  [part='header'] {
    display: flex;
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part='label'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='kind'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-pill);
    padding: 0 var(--lr-space-xs);
  }
  [part='view-toggle'] {
    display: flex;
    flex-wrap: wrap;
    max-inline-size: 100%;
    gap: var(--lr-border-width-thin);
  }
  [part='view-button'] {
    box-sizing: border-box;
    min-block-size: var(--lr-size-1-5rem);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    padding: var(--lr-space-2xs) var(--lr-space-s);
    cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  [part='view-button'][aria-pressed='true'] {
    background: var(--lr-artifact-panel-view-active-bg, var(--lr-color-brand-quiet));
    color: var(--lr-artifact-panel-view-active-color, var(--lr-color-brand));
  }
  /* [data-agent-action] outranks the shared action sheet's font: inherit, which is adopted later. */
  [part='restore-button'][data-agent-action],
  [part='copy-button'][data-agent-action],
  [part='download-button'][data-agent-action] {
    font-size: var(--lr-font-size-xs);
  }
  [part='view-button']:hover:where(:not(:disabled, [aria-pressed='true'])) {
    background: var(--lr-color-brand-quiet);
    color: var(--lr-color-brand);
  }
  /* Pressed pushes the hovered tint a further --lr-color-mix-active toward --lr-color-mix-partner,
     which follows the text colour, so it reads as a distinctly deeper step than hover in both
     themes. */
  [part='view-button']:active:where(:not(:disabled, [aria-pressed='true'])) {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  [part='view-button']:where([aria-pressed='true']:not(:disabled)):hover {
    background: ${hoverFill('var(--lr-artifact-panel-view-active-bg, var(--lr-color-brand-quiet))')};
  }
  [part='view-button']:where([aria-pressed='true']:not(:disabled)):active {
    background: ${activeFill('var(--lr-artifact-panel-view-active-bg, var(--lr-color-brand-quiet))')};
  }
  [part='view-button']:focus-visible {
    ${focusRing}
  }
  [part='version-nav'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
    font-size: var(--lr-font-size-xs);
    margin-inline-start: auto;
  }
  [part='version-label'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    color: var(--lr-color-text-quiet);
  }
  [part='version-previous'],
  [part='version-next'] {
    display: inline-flex;
    ${iconHitTarget}
    border: none;
    background: none;
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-m);
    cursor: pointer;
    border-radius: var(--lr-radius);
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
    ${iconCentring}
  }
  [part='version-previous']:hover:not(:disabled),
  [part='version-next']:hover:not(:disabled) {
    background: var(--lr-color-brand-quiet);
    color: var(--lr-color-brand);
  }
  [part='version-previous']:active:not(:disabled),
  [part='version-next']:active:not(:disabled) {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  [part='version-previous']:focus-visible,
  [part='version-next']:focus-visible {
    ${focusRing}
  }
  [part='view-button']:disabled,
  [part='version-previous']:disabled,
  [part='version-next']:disabled {
    ${disabledControl}
  }
  [part='version-previous-glyph'],
  [part='version-next-glyph'] {
    display: inline-flex;
  }
  [part='version-previous-glyph'] svg {
    transform: scaleX(-1);
  }
  :host(:dir(rtl)) [part='version-previous-glyph'],
  :host(:dir(rtl)) [part='version-next-glyph'] {
    transform: scaleX(-1);
  }
  [part='body'] {
    flex: 1 1 auto;
    padding: var(--lr-space-m);
    overflow: auto;
  }
  [part='body']:focus-visible {
    ${focusRingInset}
  }
  [part='body'][aria-busy='true'] {
    position: relative;
  }
  [part='streaming-indicator'] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  @media (hover: none), (pointer: coarse) {
    [part='view-button'] {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
    }
  }
  ${forcedColorsInteractiveOutline(
    "[part='view-button']:not(:disabled):not([aria-pressed='true']), [part='version-previous']:not(:disabled), [part='version-next']:not(:disabled)",
  )}
  ${forcedColorsPart("[part='view-button'][aria-pressed='true']:not(:disabled)")}
  @media (forced-colors: active) {
    [part='view-button'][aria-pressed='true']:not(:disabled):hover,
    [part='view-button'][aria-pressed='true']:not(:disabled):active {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
    [part='view-button'][aria-pressed='true']:not(:disabled):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='view-button'][aria-pressed='true']:not(:disabled):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='view-button']:disabled {
      opacity: 1;
      background-color: Canvas;
      color: GrayText;
      border-color: GrayText;
    }
    [part='version-previous']:disabled,
    [part='version-next']:disabled {
      opacity: 1;
      color: GrayText;
    }
  }
`;
