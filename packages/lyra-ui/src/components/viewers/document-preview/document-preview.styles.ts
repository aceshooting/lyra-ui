import { css, type CSSResultGroup } from 'lit';
import { regionHighlightStyles } from '../region-highlight.styles.js';
import { viewerDownloadLinkStyles, viewerEmptyNoteStyles } from '../viewer-frame.js';
import { noticeText } from '../../../internal/layout-fragments.styles.js';

const previewRegionHighlights = regionHighlightStyles('document-preview', {
  actions: css`
    padding: var(--lr-space-xs);
  `,
});

const previewDownloadLink = viewerDownloadLinkStyles(
  'document-preview',
  css`
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-m);
    font-size: var(--lr-font-size-sm);
    cursor: pointer;
  `,
);

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
    /* Lets wide content scroll inside a narrower flex row or grid track instead of widening it. */
    min-inline-size: 0;
    --_lr-document-preview-font: var(--lr-font-mono);
    --_lr-document-preview-spin-duration: var(--lr-duration-ambient) var(--lr-easing-linear);
  }

  [part="header"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    background: var(--lr-color-surface);
  }
  [part="filename"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-md-sm);
    color: var(--lr-color-text);
  }

  [part="body"] {
    display: flex;
    flex-direction: column;
    align-items: safe center;
    justify-content: safe center;
    min-block-size: var(--lr-size-10rem);
    /* Consumer-tunable scroll cap -- 'none' grows with the content until a caller opts into an
       internal scrollbar, the same contract as lr-json-viewer's --lr-json-viewer-max-height. */
    max-block-size: var(--lr-document-preview-max-height, none);
    overflow: auto;
    flex: 1 1 auto;
  }

  /* -- text/*, application/json: plain, scrollable <pre> -----------------
     No syntax highlighting -- the class doc says why it is out of scope. */
  pre.text {
    align-self: stretch;
    margin: 0;
    padding: var(--lr-space-m);
    font-family: var(
      --lr-document-preview-font,
      var(--_lr-document-preview-font)
    );
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-loose);
    white-space: pre;
    overflow: auto;
    color: var(--lr-color-text);
  }

  /* Matches TEXT_CHUNK_LINES. max-content keeps long lines inside the box that paint containment
     clips to, so the scroller still reaches their end. */
  .text-chunk {
    display: block;
    inline-size: max-content;
    min-inline-size: 100%;
    content-visibility: auto;
    contain-intrinsic-block-size: auto 200lh;
  }

  /* -- image/* -------------------------------------------------------- */
  [part="body"] img {
    display: block;
    max-inline-size: 100%;
    max-block-size: 100%;
    object-fit: contain;
  }
`,
  previewRegionHighlights,
  viewerEmptyNoteStyles,
  css`
  /* -- generic download fallback ------------------------------------- */
  .fallback {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-l);
    text-align: center;
  }
  .fallback-icon {
    display: inline-flex;
    font-size: var(--lr-font-size-3xl);
    color: var(--lr-color-text-quiet);
  }
  .fallback-icon svg {
    display: block;
  }
  .fallback-text {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }
`,
  previewDownloadLink,
  css`  [part="download-link"] svg {
    display: block;
  }

  /* -- spinner (converting / loading text) ----------------------------- */
  [part="spinner"] {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-l);
  }
  .ring {
    display: inline-block;
    inline-size: var(--lr-size-2rem);
    block-size: var(--lr-size-2rem);
    border-radius: 50%;
    border: var(--lr-border-width-thick) solid var(--lr-color-border);
    border-block-start-color: var(--lr-color-brand);
    animation: var(--_lr-motion-animation, lr-document-preview-spin
      var(
        --lr-document-preview-spin-duration,
        var(--_lr-document-preview-spin-duration)
      )
      infinite);
  }
  /* Determinate progress reuses the ring shape but holds a fixed rotation
     instead of spinning; conic-gradient renders the actual fill, so the ring
     shows a real fraction rather than motion. */
  .ring.determinate {
    animation: none;
    border-color: transparent;
    background: conic-gradient(
      var(--lr-color-brand) calc(var(--lr-document-preview-progress, 0) * 1%),
      var(--lr-color-border) 0
    );
    -webkit-mask: radial-gradient(
      farthest-side,
      transparent calc(100% - var(--lr-border-width-thick)),
      var(--lr-mask-opaque) calc(100% - var(--lr-border-width-thick))
    );
    mask: radial-gradient(
      farthest-side,
      transparent calc(100% - var(--lr-border-width-thick)),
      var(--lr-mask-opaque) calc(100% - var(--lr-border-width-thick))
    );
  }
  .spinner-text {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  @keyframes lr-document-preview-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ring {
      animation: none !important;
    }
  }
  @media (forced-colors: active) {
    .ring {
      forced-color-adjust: none;
      border-color: GrayText;
      border-block-start-color: Highlight;
    }
    .ring.determinate {
      forced-color-adjust: none;
      border-color: transparent;
      background: conic-gradient(
        Highlight calc(var(--lr-document-preview-progress, 0) * 1%),
        GrayText 0
      );
    }
  }
  [part='limit'] {
    ${noticeText}
  }
`,
];
