import { forcedColorsInteractiveOutline, forcedColorsPart, forcedColorsSelectedOutline } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { activeFill, focusRing, hoverFill } from '../../../internal/interactive-control.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';
export const styles = css`
  :host { display: block; min-inline-size: 0; max-inline-size: 100%; ${inlineSizeContainer} }
  [part='base'] { display: flex; min-inline-size: 0; max-inline-size: 100%; flex-direction: column; gap: var(--lr-space-m); }
  [part='heading'], [part='runs-heading'] { margin: 0; min-inline-size: 0; max-inline-size: 100%; overflow-wrap: break-word; font-size: var(--lr-font-size-lg); font-weight: var(--lr-font-weight-semibold); }
  [part='metrics'] { display: grid; min-inline-size: 0; max-inline-size: 100%; grid-template-columns: repeat(auto-fit, minmax(var(--lr-size-10rem), 1fr)); gap: var(--lr-space-s); }
  [part='metric'], [part='chart'] { min-inline-size: 0; }
  [part='metric'] {
    inline-size: 100%;
    padding: 0;
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  [part='load-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  [part='metric']:hover { background: var(--lr-color-surface-raised); }
  [part='metric']:where(:not([aria-pressed='true'])):active {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }
  [part='metric']:focus-visible { ${focusRing} }
  [part='metric'][aria-pressed='true'] {
    border-color: var(--lr-agent-eval-dashboard-active-border-color, var(--lr-color-brand));
    background: var(--lr-agent-eval-dashboard-active-bg, var(--lr-color-brand-quiet));
  }
  /* The selected chip's own hover step: plain [part='metric']:hover above is (0,2,0), exactly what
     [part='metric'][aria-pressed='true'] scores, and the pressed rule wins that tie on source
     order, leaving the selected chip dead under the pointer. :where() keeps the state qualifier out
     of the count, so this stays (0,2,0) and the ordering below still hands :active the press. Mixed
     from the pressed fill rather than the unselected hover fill, so retinting
     --lr-agent-eval-dashboard-active-bg keeps a hover step a tier deeper in that colour;
     matches lr-test-results' filter-toggle, the same chip shape in this family. */
  [part='metric']:where([aria-pressed='true']):hover {
    background: ${hoverFill('var(--lr-agent-eval-dashboard-active-bg, var(--lr-color-brand-quiet))')};
  }
  /* Pressed is the hovered tint pushed a further --lr-color-mix-active toward
     --lr-color-mix-partner (which follows the text colour), a distinctly deeper step than hover in
     light and dark themes alike. MUST stay after the [aria-pressed='true'] rule and its hover
     companion: all three selectors are (0,2,0), so source order alone decides whether pressing an
     already-selected metric shows any feedback at all. */
  [part='metric']:where([aria-pressed='true']):active {
    background: ${activeFill('var(--lr-agent-eval-dashboard-active-bg, var(--lr-color-brand-quiet))')};
  }
  [part='runs'] { display: flex; min-inline-size: 0; max-inline-size: 100%; flex-direction: column; gap: var(--lr-space-xs); }
  [part='run'] { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--lr-space-xs); align-items: center; padding-block: var(--lr-space-xs); border: 0; border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle); inline-size: 100%; background: transparent; color: var(--lr-color-text); font: inherit; text-align: start; cursor: pointer; transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast); }
  [part='run']:hover { background: var(--lr-color-surface-raised); }
  [part='run']:active {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }
  [part='run']:focus-visible { ${focusRing} }
  [part='run-label'] { min-inline-size: 0; max-inline-size: 100%; overflow-wrap: break-word; }
  [part='run-meta'] { display: flex; min-inline-size: 0; max-inline-size: 100%; flex-wrap: wrap; gap: var(--lr-space-2xs); align-items: center; justify-content: flex-end; }
  [part='run-status-message'] { min-inline-size: 0; overflow-wrap: break-word; }
  [part='empty'] { color: var(--lr-color-text-quiet); }
  [part='limit'], [part='metrics-limit'], [part='metric-unavailable'] { margin: 0; min-inline-size: 0; overflow-wrap: break-word; color: var(--lr-color-text-quiet); }
  @container ${compactContainerQuery} { [part='metrics'] { grid-template-columns: minmax(0, 1fr); } [part='run'] { grid-template-columns: minmax(0, 1fr); } [part='run-meta'] { justify-content: flex-start; } }
  ${forcedColorsPart("[part='metric'][aria-pressed='true']")}
  ${forcedColorsInteractiveOutline("[part='metric']:not([aria-pressed='true']), [part='run']")}
  ${forcedColorsSelectedOutline("[part='metric'][aria-pressed='true']")}
  @media (forced-colors: active) {
    [part='metric'][aria-pressed='true'] lr-stat {
      --lr-stat-label-color: HighlightText;
    }
  }
`;
