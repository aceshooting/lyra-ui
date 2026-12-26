import { iconAction, iconActionHover, iconActionActive } from '../../../internal/icon-action.styles.js';
import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';
import { overlaySurfaceFill } from '../../../internal/overlay-surface.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: block;
    --_lr-toast-accent-width: var(--accent-width, var(--lr-size-4px));
    --_lr-toast-show-duration: var(
      --show-duration,
      var(--lr-transition-base, 180ms ease-out)
    );
    --_lr-toast-hide-duration: var(
      --hide-duration,
      var(--lr-transition-base, 180ms ease-out)
    );
    --_lr-toast-padding: var(--padding, var(--lr-space-m));
    --_lr-toast-font-size: var(--lr-font-size-m);
    --_lr-toast-accent-color: var(--lr-color-border);
    /* The neutral accent border is a deliberately faint stripe, below the 3:1 non-text contrast a
       slotted icon needs against the surface; the icon takes the quiet text tone instead. */
    --_lr-toast-icon-color: var(--lr-color-text-quiet);
  }
  /* One rule for all four non-neutral variants: the shared variants sheet already points
     --lr-color-fill-* at the active variant's semantic-grid row. Neutral is excluded, not mapped,
     keeping the plain --lr-color-border accent -- an informational toast must not read as a grey
     status bar. [variant] joins :not([variant='neutral']) so an unreflected default stays
     neutral. */
  :host([variant]:not([variant="neutral"])) {
    --_lr-toast-accent-color: var(--lr-color-fill-loud);
    --_lr-toast-icon-color: var(--lr-color-fill-loud);
  }
  :host([data-effective-size="2xs"]) {
    --_lr-toast-padding: var(--padding, var(--lr-space-2xs));
    --_lr-toast-font-size: var(--lr-font-size-2xs);
  }
  :host([data-effective-size="xs"]) {
    --_lr-toast-padding: var(--padding, var(--lr-space-xs));
    --_lr-toast-font-size: var(--lr-font-size-xs);
  }
  :host([data-effective-size="s"]) {
    --_lr-toast-padding: var(--padding, var(--lr-space-s));
    --_lr-toast-font-size: var(--lr-font-size-md-sm);
  }
  :host([data-effective-size="m"]) {
    --_lr-toast-padding: var(--padding, var(--lr-space-m));
    --_lr-toast-font-size: var(--lr-font-size-m);
  }
  :host([data-effective-size="l"]) {
    --_lr-toast-padding: var(--padding, var(--lr-space-l));
    --_lr-toast-font-size: var(--lr-font-size-lg);
  }
  :host([data-effective-size="xl"]) {
    --_lr-toast-padding: var(--padding, calc(var(--lr-space-l) * 1.5));
    --_lr-toast-font-size: var(--lr-font-size-xl);
  }

  [part="toast-item"] {
    position: relative;
    display: flex;
    align-items: start;
    gap: var(--lr-toast-item-gap, var(--lr-space-s));
    inline-size: 100%;
    padding: var(--lr-toast-padding, var(--_lr-toast-padding));
    padding-inline-start: calc(
      var(--lr-toast-padding, var(--_lr-toast-padding)) +
        var(--lr-toast-accent-width, var(--_lr-toast-accent-width))
    );
    font-size: var(--lr-toast-font-size, var(--_lr-toast-font-size));
    /* Modal-layer surface: a toast floats over arbitrary page content and cannot share the page
       surface token -- in dark mode both resolve to the same near-black and it loses its edges.
       */
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--lr-color-surface-container-high));
    ${overlaySurfaceFill}
    color: var(--lr-color-text);
    border-radius: var(--lr-toast-item-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    /* Modal layer, but a small unscrimmed float rather than a page-blocking panel -- the lower of
       the two modal steps by default; the shared modal elevation hook still reaches it. */
    box-shadow: var(--lr-overlay-shadow-modal, var(--lr-shadow-l));
    opacity: 0;
    transform: translateY(var(--lr-size-neg-8px));
    transition: opacity
        var(
          --_lr-motion-transition,
          var(--lr-toast-show-duration, var(--_lr-toast-show-duration))
        ),
      transform
        var(
          --_lr-motion-transition,
          var(--lr-toast-show-duration, var(--_lr-toast-show-duration))
        );
  }
  [part="toast-item"][hidden] {
    display: none;
  }
  :host([data-hiding]) [part="toast-item"] {
    transition: opacity
        var(
          --_lr-motion-transition,
          var(--lr-toast-hide-duration, var(--_lr-toast-hide-duration))
        ),
      transform
        var(
          --_lr-motion-transition,
          var(--lr-toast-hide-duration, var(--_lr-toast-hide-duration))
        );
  }
  :host([data-visible]) [part="toast-item"] {
    opacity: 1;
    transform: none;
  }
  @media (prefers-reduced-motion: reduce) {
    [part="toast-item"] {
      transition-duration: 0.01ms !important;
    }
  }

  [part="accent"] {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    inline-size: var(--lr-toast-accent-width, var(--_lr-toast-accent-width));
    background: var(--lr-toast-accent-color, var(--_lr-toast-accent-color));
    border-start-start-radius: var(--lr-toast-item-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-end-start-radius: var(--lr-toast-item-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
  }
  [part="icon"] {
    display: inline-flex;
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: var(--lr-icon-button-size);
    /* One close-control-tall band at the row start, centering the glyph on the close control
       and on a one-line message; a wrapped message grows below it. */
    align-items: center;
    min-block-size: var(--lr-icon-button-size);
    overflow: hidden;
    /* The accent hook keeps reaching the icon for existing themes; the icon-only hook wins. */
    color: var(--lr-toast-icon-color, var(--lr-toast-accent-color, var(--_lr-toast-icon-color)));
  }
  [part="icon"] ::slotted(*) {
    max-inline-size: 100%;
  }
  /* Stretched to the row (at least the close control's height) and centering its one block, so a
     one-line message sits on the close control's centre line while a wrapped message, the
     tallest item, fills the row from its top. */
  [part="content"] {
    display: flex;
    align-items: center;
    align-self: stretch;
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    /* Resolves each slotted message from its own first strong character: dir="auto" on the shadow
       wrapper cannot inspect assigned light-DOM text in every browser, while plaintext joins the
       flattened text run, keeping an English message/action ordered inside an RTL page and Arabic
       inside LTR. */
    unicode-bidi: plaintext;
  }
  /* The slot is the content part's single flex item: as one block box it keeps slotted text and
     an inline action in one inline formatting context rather than separate flex items. The bidi
     rule is repeated because unicode-bidi does not inherit and this block now owns the paragraph. */
  [part="content"] > slot {
    display: block;
    flex: 1 1 auto;
    min-inline-size: 0;
    unicode-bidi: plaintext;
  }
  /* Keep plaintext-isolated messages aligned to the toast's inline-start edge beside the accent
     bar rather than drifting to the physical left edge next to the close button in RTL. */
  :host(:dir(ltr)) [part="content"] > slot {
    text-align: left;
  }
  :host(:dir(rtl)) [part="content"] > slot {
    text-align: right;
  }
  /* toaster.ts's action option and the WithIcon/Triggers stories append a plain light-DOM button
     beside the message text; unstyled it takes the browser's default button chrome. An inline
     text action in the variant's text tone, not a boxed button, since it sits inside the content
     part rather than its own layout slot. */
  ::slotted(button) {
    display: inline-block;
    /* Symmetric logical spacing survives plaintext bidi giving the slotted content a reading
       direction differing from the page. !important is load-bearing: a consumer's own page-level
       CSS can select this plain light-DOM button directly, and a ::slotted() rule from this
       shadow root loses to an unrelated global reset in a CSS layer (Tailwind Preflight's
       margin-zeroing universal selector, say) though that reset never names it and this rule is
       unlayered. */
    margin-inline: var(--lr-space-s) !important;
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    font-weight: var(--lr-font-weight-bold);
    color: var(--lr-color-on-quiet);
    text-decoration: underline;
    cursor: pointer;
    ${interactiveTransition}
  }
  ::slotted(button:not(:disabled):not([aria-disabled="true"]):hover) {
    color: var(--lr-color-text);
  }
  /* The press thickens the underline beside the hover tone, so a held inline action reads as
     engaged without growing a box it does not otherwise have. */
  ::slotted(button:not(:disabled):not([aria-disabled="true"]):active) {
    color: var(--lr-color-text);
    text-decoration-thickness: var(--lr-border-width-medium);
  }
  ::slotted(button:disabled),
  ::slotted(button[aria-disabled="true"]) {
    ${disabledControl}
  }
  ::slotted(button:focus-visible) {
    ${focusRing}
  }
  /* The display above is author-origin, outranking the UA '[hidden] { display: none }', so a
     caller hiding toaster.ts's light-DOM action button -- an undo already taken, say -- would
     otherwise still see it painted and clickable. The find-in-page carve-out matches the
     library's other ::slotted([hidden]) overrides. */
  ::slotted([hidden]:not([hidden="until-found" i])) {
    display: none;
  }
  [part="close-button"] {
    ${iconAction}
    --_lr-icon-button-color-default: var(--lr-color-text-quiet);
    --_lr-icon-button-color-hover-default: var(--lr-toast-close-button-hover-color, var(--lr-color-text));
    --_lr-icon-button-color-active-default: var(--lr-toast-close-button-active-color, var(--lr-color-text));
    --_lr-icon-button-background-hover-default: var(--lr-toast-close-button-hover-bg, transparent);
    --_lr-icon-button-background-active-default: var(--lr-toast-close-button-active-bg,
      ${activeFill('var(--lr-toast-close-button-hover-bg, transparent)')});
    position: relative;
    display: inline-grid;
    flex: 0 0 auto;
    margin-inline-start: auto;

    font-size: var(--lr-size-1em);
    padding: var(--lr-space-xs);
    ${iconHitTarget}
    ${iconCentring}
  }
  [part="progress-ring"] {
    position: relative;
    display: inline-grid;
    place-items: center;
    inline-size: var(--lr-size-24px);
    block-size: var(--lr-size-24px);
    pointer-events: none;
  }
  [part~="progress-ring__base"] {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
    fill: none;
    transform: rotate(-90deg);
  }
  [part="progress-ring__track"],
  [part="progress-ring__indicator"] {
    fill: none;
    stroke-width: var(--lr-border-width-medium);
  }
  [part="progress-ring__track"] {
    stroke: var(--lr-color-border);
  }
  [part="progress-ring__indicator"] {
    stroke: var(--lr-toast-accent-color, var(--_lr-toast-accent-color));
    stroke-linecap: round;
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    animation-timing-function: linear;
    animation-fill-mode: forwards;
  }
  :host([data-visible]) [part="progress-ring__indicator"] {
    animation-name: var(--_lr-motion-animation, lr-toast-progress);
  }
  /* no-pressed-state: :hover and :focus-within only mirror the timer's paused state on its
     decorative progress indicator; the close button owns the actual press treatment below. */
  :host(:hover) [part="progress-ring__indicator"],
  :host(:focus-within) [part="progress-ring__indicator"] {
    animation-play-state: paused;
  }
  [part="progress-ring__label"],
  [part="close-icon"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  [part="close-icon__svg"] {
    display: block;
  }
  [part="close-button"]:where(:hover):where(:not([aria-disabled="true"])) {
    ${iconActionHover}
  }
  [part="close-button"]:where(:active):where(:not([aria-disabled="true"])) {
    ${iconActionActive}
  }
  [part="close-button"][aria-disabled="true"] {
    ${disabledControl}
  }
  [part="close-button"]:focus-visible {
    ${focusRing}
  }

  @keyframes lr-toast-progress {
    from {
      stroke-dashoffset: 0;
    }
    to {
      stroke-dashoffset: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part="progress-ring__indicator"] {
      animation: none !important;
      stroke-dashoffset: 1;
    }
  }

  /* Forced colors replace the background-only accent bar with the page background and give the
     ring's track and indicator one colour; system colours keep both readable. */
  @media (forced-colors: active) {
    [part="accent"] {
      forced-color-adjust: none;
      background: Highlight;
    }
    [part="progress-ring__track"] {
      forced-color-adjust: none;
      stroke: GrayText;
    }
    [part="progress-ring__indicator"] {
      forced-color-adjust: none;
      stroke: Highlight;
    }
  }
`, ...glassSurfaceSheet];
