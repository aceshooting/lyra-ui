import { css, unsafeCSS, type CSSResult } from 'lit';
import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../internal/forced-colors.styles.js';
import { activeFill, focusRingShorthand, iconHitTarget, interactiveTransition } from '../../internal/interactive-control.styles.js';
import { nativeControlSurface } from '../../internal/native-control-surface.styles.js';

export interface RegionHighlightStyleOptions {
  /** Extra declarations on `[part="highlight-actions"]`. */
  actions?: CSSResult;
  /** Extra declarations on `[part="region-highlight-action"]`. */
  action?: CSSResult;
}

/**
 * Shared overlay and action-list styles for viewers that paint `region` highlights over zoomed
 * visual media (`<lr-document-preview>` and `<lr-svg-viewer>`).
 */
export function regionHighlightStyles(
  tag: string,
  { actions = css``, action = css`` }: RegionHighlightStyleOptions = {},
): CSSResult {
  const colorVar = unsafeCSS(`--_lr-${tag}-highlight-color`);
  const accentToken = unsafeCSS(`--lr-${tag}-highlight-accent-color`);
  const successToken = unsafeCSS(`--lr-${tag}-highlight-success-color`);
  const warningToken = unsafeCSS(`--lr-${tag}-highlight-warning-color`);
  const dangerToken = unsafeCSS(`--lr-${tag}-highlight-danger-color`);
  const neutralToken = unsafeCSS(`--lr-${tag}-highlight-neutral-color`);
  const activeBorderToken = unsafeCSS(`--lr-${tag}-active-border-color`);
  const actionBgToken = unsafeCSS(`--lr-${tag}-action-bg`);
  const actionHoverToken = unsafeCSS(`--lr-${tag}-action-hover-bg`);
  const actionActiveToken = unsafeCSS(`--lr-${tag}-action-active-bg`);
  return css`
    .zoom-content {
      position: relative;
    }
    [part="highlight-layer"] {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    [part="region-highlight"] {
      ${colorVar}: var(${accentToken}, var(--lr-color-brand));
      position: absolute;
      pointer-events: none;
      border: var(--lr-border-width-thick) solid var(${colorVar});
      border-radius: var(--lr-radius-xs);
      ${interactiveTransition}
    }
    [part="region-highlight-target"] {
      position: absolute;
      z-index: var(--lr-layer-content);
      pointer-events: auto;
      cursor: pointer;
      transform: translate(-50%, -50%);
      ${iconHitTarget}
      border: 0;
      background: transparent;
    }
    [part="region-highlight"]:where([data-tone="success"]) {
      ${colorVar}: var(${successToken}, var(--lr-color-success));
    }
    [part="region-highlight"]:where([data-tone="warning"]) {
      ${colorVar}: var(${warningToken}, var(--lr-color-warning));
    }
    [part="region-highlight"]:where([data-tone="danger"]) {
      ${colorVar}: var(${dangerToken}, var(--lr-color-danger));
    }
    /* --lr-color-neutral is the loud fill, which is the brand colour in the default look. */
    [part="region-highlight"]:where([data-tone="neutral"]) {
      ${colorVar}: var(${neutralToken}, var(--lr-color-neutral-border-normal));
    }
    /* A border colour alone matched a warning-toned region and collapsed under forced colours, so
       the active region also gets a thick offset outline. */
    [part="region-highlight"]:where([data-active]) {
      border-color: var(
        ${activeBorderToken},
        var(--lr-color-warning, var(--lr-color-brand))
      );
      outline: var(--lr-border-width-thick) solid var(
        ${activeBorderToken},
        var(--lr-color-warning, var(--lr-color-brand))
      );
      outline-offset: var(--lr-border-width-thick);
    }
    [part="region-highlight-target"]:hover + [part="region-highlight"] {
      background: color-mix(in srgb, var(${colorVar}) 20%, transparent);
    }
    [part="region-highlight-target"]:active + [part="region-highlight"] {
      background: ${activeFill(`color-mix(in srgb, var(${colorVar.cssText}) 20%, transparent)`)};
    }
    [part="region-highlight-target"]:focus-visible {
      ${focusRingShorthand}
    }
    [part="highlight-actions"] {
      display: grid;
      gap: var(--lr-space-xs);
      inline-size: 100%;
      ${actions}
    }
    [part="region-highlight-action"] {
      ${iconHitTarget}
      ${nativeControlSurface}
      border-radius: var(--lr-radius-xs);
      background: var(${actionBgToken}, var(--lr-color-surface));
      cursor: pointer;
      ${interactiveTransition}
      ${action}
    }
    [part="region-highlight-action"]:hover {
      background: var(${actionHoverToken}, var(--lr-color-surface-raised));
    }
    [part="region-highlight-action"]:active {
      background: var(
        ${actionActiveToken},
        ${activeFill(`var(${actionHoverToken.cssText}, var(--lr-color-surface-raised))`)}
      );
    }
    [part="region-highlight-action"]:focus-visible {
      ${focusRingShorthand}
    }
    /* The action matching activeHighlightId carries aria-current; an outline (unlike a fill) also
       survives forced colors, matching the active region's own outline. */
    [part="region-highlight-action"]:where([aria-current="true"]) {
      outline: var(--lr-border-width-thick) solid var(
        ${activeBorderToken},
        var(--lr-color-warning, var(--lr-color-brand))
      );
      outline-offset: calc(-1 * var(--lr-border-width-thick));
    }
    ${forcedColorsInteractiveOutline('[part="region-highlight-target"], [part="region-highlight-action"]:not([aria-current="true"])')}
    ${forcedColorsPart('[part="region-highlight-action"][aria-current="true"]')}
    @media (forced-colors: active) {
      [part="region-highlight"]:where([data-active]) {
        border-color: Highlight;
        outline-color: Highlight;
      }
      [part="region-highlight-target"]:hover:not(:focus-visible) + [part="region-highlight"] {
        border-color: Highlight;
        outline: var(--lr-border-width-thin) solid Highlight;
        outline-offset: var(--lr-border-width-thin);
      }
      [part="region-highlight-target"]:active:not(:focus-visible) + [part="region-highlight"] {
        border-color: Highlight;
        outline: var(--lr-border-width-medium) double Highlight;
        outline-offset: var(--lr-border-width-thin);
      }
      [part="region-highlight-action"][aria-current="true"]:hover,
      [part="region-highlight-action"][aria-current="true"]:active {
        forced-color-adjust: none;
        background-color: Highlight;
        color: HighlightText;
      }
      [part="region-highlight-action"][aria-current="true"]:hover:not(:focus-visible) {
        outline: var(--lr-border-width-thin) solid HighlightText;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      [part="region-highlight-action"][aria-current="true"]:active:not(:focus-visible) {
        outline: var(--lr-border-width-medium) double HighlightText;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
    }
  `;
}
