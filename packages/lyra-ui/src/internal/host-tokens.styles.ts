import { css } from 'lit';

// What every Lyra component keeps on its own host once the shared --lr-* layer lives in the
// document (RFC 0002, `internal/document-tokens.ts`):
//
// - The host-local names that must resolve per element -- --lr-icon-button-size (reads the
//   subtree input --lr-icon-button-size-scope and takes the coarse-pointer floor per element), the
//   logical safe-area aliases (mirrored under the element's own direction), --lr-radius-button
//   (reads the component-local --lr-form-control-radius), and the glass/touch-target defaults. The
//   three media-conditioned preference arms (`prefers-contrast: more`,
//   `prefers-reduced-motion: reduce`, `forced-colors: active`) live in
//   `host-preference-tokens.generated.ts` and are adopted onto shadow roots only when one of those
//   media queries matches (the document layer already covers SSR and explicit `data-lr-contrast` /
//   `data-lr-motion` scopes).
// - The rules below: inherited text defaults, the heading face, the per-element reduced-motion
//   safety net, [hidden], box sizing and the system's gray of disabled native controls. Box sizing
//   is a literal value: an explicit `inherit` of a property that does not inherit takes every
//   element in every shadow tree off the browser's matched-style cache, and restyles its children
//   on each change.
//
// The per-mode token record (tokens.styles.ts, tokens/palette.styles.ts) is not adopted here; it
// is the human-readable mirror that the palette and contrast tooling read.
export const hostTokens = css`
  :host{--_lr-surface-default-blur:12px;--_lr-surface-default-maximum-blur:16px;--_lr-surface-default-highlight:rgb(255 255 255 / 0.12);--_lr-glass-dark-anchor:#000000;--lr-icon-button-size:var(--lr-icon-button-size-scope, var(--lr-theme-icon-button-size, 2.25rem));--lr-radius-button:var(--lr-theme-border-radius-button, var(--lr-form-control-radius, var(--lr-radius)));--lr-safe-area-inline-end:env(safe-area-inset-right, 0px);--lr-safe-area-inline-start:env(safe-area-inset-left, 0px);--_lr-touch-target-min:2.75rem}
  :host(:dir(rtl)){--lr-safe-area-inline-start:env(safe-area-inset-right, 0px);--lr-safe-area-inline-end:env(safe-area-inset-left, 0px)}
  @media (hover:none),(pointer:coarse){:host{--lr-icon-button-size:max(var(--lr-icon-button-size-scope, var(--lr-theme-icon-button-size, 2.25rem)), 2.75rem)}}

  :host {
    font-family: var(--lr-font);
    line-break: var(--lr-line-break);
    word-break: var(--lr-word-break);
    color: var(--lr-color-text);
    box-sizing: border-box;
  }

  :where(h1, h2, h3, h4, h5, h6, [role='heading'], [part~='heading']) {
    font-family: var(--lr-font-heading);
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.001ms;
      animation-iteration-count: 1;
      transition: none !important;
      scroll-behavior: auto !important;
    }
  }

  :host([data-lr-motion='reduce']) :where(*, *::before, *::after) {
    animation-duration: 0.001ms;
    animation-iteration-count: 1;
    transition: none !important;
    scroll-behavior: auto !important;
  }

  :host([hidden]) {
    display: none !important;
  }
  :where([hidden]:not([hidden='until-found' i]):not([data-auto]):not([part~='scroll-button'])) {
    display: none !important;
  }
  /* Scroll controls keep normal priority so consumer ::part(scroll-button) rules can override the
     internal hidden state while staying hidden against :where([part~='scroll-button']) internally. */
  [part~='scroll-button'][hidden] {
    display: none;
  }
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  /* A part that sets its text color from a token would stay CanvasText, like an enabled one. */
  @media (forced-colors: active) {
    :is(button, input, select, textarea):disabled {
      color: GrayText;
    }
  }
`;
