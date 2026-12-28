import { activeFill, disabledControl, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 100%;
    color: var(--lr-color-warning);
    /* The 'm' step reproduces the fixed symbol size this component had before the size property
       existed; every other step of the shared six-step ladder changes this private default. An
       unset size and size="m" resolve identically, while an inherited or direct public size stays
       authoritative. A type ramp, not the shared --lr-form-control-* ladder: a rating has no
       control box for text, only glyphs whose size IS the control. */
    --_lr-rating-size-tier: var(--lr-font-size-xl);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"],
  [part~="star"] {
    --_lr-rating-size: var(--symbol-size, var(--_lr-rating-size-tier));
    --_lr-rating-symbol-size: var(--lr-rating-size, var(--_lr-rating-size));
  }
  :host([data-effective-size="2xs"]) {
    --_lr-rating-size-tier: var(--lr-font-size-sm);
  }
  :host([data-effective-size="xs"]) {
    --_lr-rating-size-tier: var(--lr-font-size-m);
  }
  :host([data-effective-size="s"]) {
    --_lr-rating-size-tier: var(--lr-font-size-lg);
  }
  :host([data-effective-size="m"]) {
    --_lr-rating-size-tier: var(--lr-font-size-xl);
  }
  :host([data-effective-size="l"]) {
    --_lr-rating-size-tier: var(--lr-font-size-2xl);
  }
  :host([data-effective-size="xl"]) {
    --_lr-rating-size-tier: var(--lr-font-size-3xl);
  }
  /* justify-content pairs with the min-inline-size hit-area floor below: a low-max rating (a
     single star, say) is narrower than that floor, and the default (normal => flex-start) would
     push the stars against the leading edge of an otherwise centred control. A no-op once the
     stars fill the floor. */
  [part='label'] {
    display: block;
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-m);
    overflow-wrap: anywhere;
  }
  /* The host carries the accessible name, so a hidden label needs no visually hidden box. */
  :host([label-display='hidden']) [part='label'] {
    display: none;
  }
  /* label-placement="start": the shared label-column arithmetic (internal/form-control/chrome.styles.ts)
     applied to the host's own row, since the rating has no wrapper element. */
  :host([label-placement='start']) {
    --_lr-label-collapse: var(--lr-form-control-label-collapse-inline-size, var(--lr-size-20rem));
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: var(--lr-form-control-label-gap, var(--lr-space-m));
  }
  :host([label-placement='start']) [part='label'] {
    flex: 0 0 var(--lr-form-control-label-inline-size, 30%);
    min-inline-size: clamp(0px, (var(--_lr-label-collapse) - 100%) * 9999, 100%);
    max-inline-size: 100%;
  }
  [part~="base"] {
    display: inline-flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    /* The default gap keeps adjacent symbol centres at least 1.5rem apart (WCAG 2.5.8); a public
       gap value wins. */
    --_lr-rating-gap: var(
      --lr-rating-gap,
      var(
        --symbol-spacing,
        max(
          var(--lr-space-xs),
          calc(var(--lr-size-1-5rem) - var(--_lr-rating-symbol-size))
        )
      )
    );
    gap: var(--_lr-rating-gap);
    ${iconHitTarget}
    max-inline-size: 100%;
  }
  /* Pointer cursor only while the rating is settable: readonly or disabled it is not editable by
     click/drag, so an unconditional cursor: pointer would cue an interaction setValue()
     (rating.class.ts) refuses. :disabled not [disabled], because only the former tracks an
     ancestor <fieldset disabled>, which formDisabledCallback() honours without writing the host's
     own attribute. */
  :host(:not(:disabled):not([readonly])) [part~="base"] {
    cursor: pointer;
  }
  :host(:focus-visible) [part~="base"] {
    ${focusRing}
  }
  /* The mouse-user counterpart of the :focus-visible outline above, mirroring lr-checkbox's and
     lr-radio's [part~='base']:hover pattern. Gated on :host(:not(:disabled):not([readonly])) like
     the pointer-cursor rule above: a readonly rating stays focusable (rating.class.ts's tabindex)
     but is neither settable nor hoverable. A same-selector [part='star']:hover:not(:disabled)
     could express neither state -- the star is a span, so :disabled never matches, and readonly
     lives on the host. */
  :host(:not(:disabled):not([readonly])) [part~="base"]:hover [part="star"] {
    color: var(
      --lr-rating-empty-color,
      var(--symbol-color, var(--lr-color-border-strong))
    );
  }
  /* Pressing commits a value: while the press is held every symbol in the row takes the pressed
     colour, distinct from the row-wide hover cue. */
  :host(:not(:disabled):not([readonly])) [part~="base"]:active [part="star"] {
    color: var(
      --lr-rating-active-color,
      ${activeFill('var( --lr-rating-empty-color, var(--symbol-color, var(--lr-color-border-strong)) )')}
    );
  }
  [part="star"] {
    position: relative;
    display: inline-flex;
    flex: 1 1 var(--_lr-rating-symbol-size);
    min-inline-size: 0;
    max-inline-size: var(--_lr-rating-symbol-size);
    color: var(
      --lr-rating-empty-color,
      var(--symbol-color, var(--lr-color-border))
    );
    font-size: var(--_lr-rating-symbol-size);
    line-height: var(--lr-line-height-none);
    transition: color var(--lr-transition-fast);
  }
  [part="star"] svg {
    display: block;
    max-inline-size: 100%;
  }
  [part="star"] [aria-hidden="true"] {
    display: inline-flex;
    inline-size: 100%;
    max-inline-size: 100%;
    overflow: hidden;
  }
  [part="star"] [aria-hidden="true"] > * {
    max-inline-size: 100%;
  }
  [part="star-fill"] > .symbol[aria-hidden="true"] {
    inline-size: calc(100% / var(--_fill-fraction, 1));
    max-inline-size: none;
  }
  /* The renderer-output wrapper never takes pointer input, so the star stays the one target. */
  .symbol {
    pointer-events: none;
  }
  /* white-space keeps a consumer getSymbol() glyph at its natural width inside the
     percentage-wide overlay, so overflow: hidden clips it mid-symbol -- the partial fill --
     instead of reflowing it. */
  [part="star-fill"] {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    block-size: 100%;
    overflow: hidden;
    white-space: nowrap;
    color: var(
      --lr-rating-fill,
      var(--symbol-color-active, var(--lr-color-warning))
    );
  }
  :host(:disabled) [part~="base"] {
    ${disabledControl}
  }
  /* A disabled rating keeps its not-allowed cursor even when it is also readonly. */
  :host([readonly]:not(:disabled)) [part~="base"] {
    cursor: default;
  }
  /* Each star carries its own touch target. It reaches half a gap to either side, so two targets
     never overlap, and the row's padding keeps the outer targets inside the control. It paints below
     the stars: where a small author gap makes wrapped rows overlap, the visible star still wins. */
  @media (hover: none), (pointer: coarse) {
    [part~="base"] {
      --_lr-rating-gap: var(
        --lr-rating-gap,
        var(
          --symbol-spacing,
          max(
            var(--lr-space-xs),
            calc(var(--_lr-touch-target-min) - var(--_lr-rating-symbol-size))
          )
        )
      );
      isolation: isolate;
      padding-inline: calc(var(--_lr-rating-gap) / 2);
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
    }
    [part="star"]::after {
      content: "";
      position: absolute;
      inset-inline: calc(var(--_lr-rating-gap) / -2);
      inset-block: min(0px, calc((100% - var(--_lr-touch-target-min)) / 2));
      z-index: calc(var(--lr-layer-base) - var(--lr-layer-content));
    }
  }
  @media (forced-colors: active) {
    [part="star"] {
      forced-color-adjust: none;
      color: GrayText;
    }
    :host(:not(:disabled):not([readonly])) [part~='base']:hover [part='star'],
    :host(:not(:disabled):not([readonly])) [part~='base']:active [part='star'] {
      color: CanvasText;
    }
    [part="star-fill"] {
      forced-color-adjust: none;
      color: Highlight;
    }
    /* Gray already draws the empty stars, so a disabled value stays Highlight and is dimmed. */
    :host(:disabled) [part~="base"] {
      opacity: var(--lr-opacity-disabled);
    }
  }
`;
