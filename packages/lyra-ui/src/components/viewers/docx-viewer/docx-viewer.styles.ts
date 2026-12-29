import { activeFill, focusRingShorthand, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { viewerFillStyles } from '../../../internal/viewer-fill.styles.js';
import { nativeControlSurface } from '../../../internal/native-control-surface.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { highlightToneStyles } from '../../../internal/text-highlight.styles.js';
import { noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    /* Lets wide content scroll inside a narrower flex row or grid track instead of widening it. */
    min-inline-size: 0;
  }

  [part="body"] {
    overflow: auto;
    max-block-size: var(--lr-docx-viewer-max-height, none);
    padding: var(--lr-space-l);
  }

  [part="content"] {
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-md-sm);
    line-height: var(--lr-line-height-normal);
    overflow-wrap: break-word;
  }

  [part="content"] > :first-child {
    margin-block-start: 0;
  }

  [part="content"] > :last-child {
    margin-block-end: 0;
  }

  /* Long documents in a body of capped height skip layout and paint for offscreen top-level blocks,
     while headings stay measurable for outline and fragment anchor resolution. */
  [part="content"][data-large-document] > :where(p, ul, ol, blockquote, pre, section, div) {
    content-visibility: auto;
    contain-intrinsic-block-size: auto var(--lr-size-2rem);
  }

  [part="content"][data-large-document] > table {
    content-visibility: auto;
    contain-intrinsic-block-size: auto var(--lr-size-12rem);
  }

  [part="content"] h1,
  [part="content"] h2,
  [part="content"] h3,
  [part="content"] h4,
  [part="content"] h5,
  [part="content"] h6 {
    line-height: var(--lr-line-height-compact);
    margin-block: var(--lr-space-l) var(--lr-space-s);
  }

  [part="content"] p,
  [part="content"] ul,
  [part="content"] ol {
    margin-block: 0 var(--lr-space-s);
  }

  [part="content"] img {
    max-inline-size: 100%;
    block-size: auto;
  }

  [part="content"] table {
    border-collapse: collapse;
    margin-block: 0 var(--lr-space-s);
    inline-size: 100%;
  }

  [part="content"] th,
  [part="content"] td {
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    padding: var(--lr-space-xs) var(--lr-space-s);
    text-align: start;
  }

  [part="content"] th {
    background: var(
      --lr-docx-viewer-table-header-bg,
      var(--lr-color-brand-quiet)
    );
    font-weight: var(--lr-font-weight-semibold);
  }

  .empty-note {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }

  [part="highlight-actions"] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    margin-block-start: var(--lr-space-m);
  }

  [part="highlight-action"] {
    ${iconHitTarget}
    ${nativeControlSurface}
    background: var(--lr-docx-viewer-action-bg, var(--lr-color-surface));
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--lr-radius-xs);
    cursor: pointer;
    ${interactiveTransition}
  }

  [part="highlight-action"]:hover {
    background: var(--lr-docx-viewer-action-hover-bg, var(--lr-color-surface-raised));
  }

  [part="highlight-action"]:active {
    background: var(--lr-docx-viewer-action-active-bg, ${activeFill('var(--lr-docx-viewer-action-hover-bg, var(--lr-color-surface-raised))')});
  }

  [part="highlight-action"]:focus-visible {
    ${focusRingShorthand}
  }

  /* The action matching activeHighlightId carries aria-current; an outline survives forced colors. */
  [part="highlight-action"]:where([aria-current="true"]) {
    outline: var(--lr-border-width-thick) solid var(--lr-docx-viewer-highlight-active-outline, var(--lr-color-brand));
    outline-offset: calc(-1 * var(--lr-border-width-thick));
  }

  ${forcedColorsInteractiveOutline(`[part="highlight-action"]:not([aria-current="true"])`)}

  ${highlightToneStyles('docx-viewer', {
    interactive: true,
    activeOutlineToken: '--lr-docx-viewer-highlight-active-outline',
  })}

  [part="content"] mark[part~="search-match"] {
    background: var(
      --lr-docx-viewer-search-match-bg,
      var(--lr-color-warning-quiet)
    );
    color: inherit;
    border-radius: var(--lr-radius-xs);
  }
  [part="content"] mark[part~="search-match-active"] {
    background: var(
      --lr-docx-viewer-search-match-active-bg,
      var(--lr-color-warning)
    );
    color: var(
      --lr-docx-viewer-search-match-active-color,
      var(--lr-color-on-warning)
    );
  }
  /* Forced colors flatten the token fills to Canvas, so matches keep system mark colors and an outline. */
  @media (forced-colors: active) {
    [part="content"] mark[part~="search-match"] {
      forced-color-adjust: none;
      background: Mark;
      color: MarkText;
      outline: var(--lr-border-width-thin) solid CanvasText;
    }
    [part="content"] mark[part~="search-match-active"] {
      background: Highlight;
      color: HighlightText;
      outline: var(--lr-border-width-thick) solid CanvasText;
    }
  }
  ${viewerFillStyles('[part="body"]')}
  [part='limit'] {
    ${noticeText}
  }
`;
