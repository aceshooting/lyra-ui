import { activeFill, disabledControl, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import {
  formControlSupportingText,
} from '../../../internal/form-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    max-inline-size: 100%;
    /* Component-local geometry knobs on :host so each instance can tune its own. A fully-rounded
       pill/thumb needs a radius well past --lr-radius's 0.375rem default, so it lives here rather
       than bent onto that shared token. Both track dimensions ride the shared size ladder
       (internal/sizes.styles.ts): half the tier's control height, inline size at the control's
       long-standing 1.8:1 ratio. */
    --_lr-switch-track-block-size: calc(var(--lr-form-control-height) * 0.5);
    --_lr-switch-track-inline-size: calc(
      var(--lr-switch-track-block-size, var(--_lr-switch-track-block-size)) *
        1.8
    );
    --_lr-switch-thumb-offset: var(--lr-size-2px);
  }
  .switch-layout {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-switch-gap, var(--lr-space-s));
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    max-inline-size: 100%;
  }
  .switch-owner {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
  }
  .switch-owner:focus-visible {
    /* The owner is sized up to the icon-button hit target, so a ring on it boxed the pill in dead
       space. Ring the visible track instead, as lr-checkbox rings its box. */
    outline: none;
  }
  /* Mouse-pointer parity with the :focus-visible ring above, plus a deeper press. Gated on
     :host(:not(:disabled)) like lr-checkbox's/lr-radio's [part~='base']:hover rules -- not a native
     button, so a bare [part~='base']:hover would also fire while disabled. Both land on the TRACK
     as colour mixes: the pre-8.0.0 filter: brightness() lift on [part~='base'] multiplied every
     channel (moving the track only by luck of its tone) and applied to the whole subtree (fading
     the label text beside it). */
  :host(:not(:disabled)) .switch-layout:hover [part~="track"] {
    background: var(
      --lr-switch-track-hover-fill,
      ${hoverFill('var(--_lr-switch-track-fill)')}
    );
  }
  :host(:not(:disabled)) .switch-layout:active [part~="track"] {
    background: var(
      --lr-switch-track-active-fill,
      ${activeFill('var(--_lr-switch-track-fill)')}
    );
  }
  :host(:disabled) .switch-layout {
    ${disabledControl}
  }
  :host(:state(user-invalid)) [part~="track"] {
    outline: var(--lr-border-width-thin) solid var(--lr-switch-invalid-border-color, var(--lr-form-control-invalid-border-color, var(--lr-color-danger)));
  }
  /* After the invalid outline and at the same specificity, so keyboard focus always shows the ring. */
  .switch-owner:focus-visible [part~="track"] {
    ${focusRing}
  }

  [part~="track"] {
    position: relative;
    flex: 0 0 auto;
    /* content-box, not the library-wide border-box default: the thumb is absolutely positioned
       against this element's padding box and its size/travel math below derives from these declared
       dimensions, so under border-box a consumer-added ::part(track) border would eat the padding
       box without the thumb shrinking to match, breaking far-edge clearance symmetry. content-box
       grows the outer footprint instead -- the "sits outside, doesn't touch the fill" effect the
       docs point a consumer wanting a rim toward via outline. */
    box-sizing: content-box;
    inline-size: var(
      --width,
      var(--lr-switch-track-inline-size, var(--_lr-switch-track-inline-size))
    );
    block-size: var(
      --height,
      var(--lr-switch-track-block-size, var(--_lr-switch-track-block-size))
    );
    border-radius: var(--lr-radius-pill);
    /* Resolve the public token on the paint node so a ::part(track) override remains local to
       the track. The checked rule below replaces this base for every pointer state. */
    --_lr-switch-track-fill: var(--lr-switch-track-fill, var(--lr-color-border));
    background: var(--_lr-switch-track-fill);
    /* 'none' reproduces today's exact chrome: no border property was declared here at all, and an
       undeclared border already computes to style 'none'/width '0px', so this fallback is
       byte-identical when unset. */
    border: var(--lr-switch-track-border, none);
    ${interactiveTransition}
  }
  [part~="track"][part~="checked"] {
    --_lr-switch-track-fill: var(
      --lr-switch-checked-track-fill,
      var(--lr-color-brand)
    );
    background: var(--_lr-switch-track-fill);
    /* Falls back through the same chain the unchecked track reads (--lr-switch-track-border, then
       the undeclared-equivalent 'none'), so an unset consumer renders byte-identical to today,
       where the border never varies by checked state at all. Redeclaring the whole shorthand --
       rather than a border-color longhand -- is what keeps that fallback honest: a longhand whose
       custom property is unset is invalid at computed-value time and would reset the colour of an
       author's --lr-switch-track-border to currentColor while checked. */
    border: var(
      --lr-switch-checked-track-border,
      var(--lr-switch-track-border, none)
    );
  }

  [part="thumb"] {
    position: absolute;
    inset-block-start: var(
      --lr-switch-thumb-offset,
      var(--_lr-switch-thumb-offset)
    );
    inset-inline-start: var(
      --lr-switch-thumb-offset,
      var(--_lr-switch-thumb-offset)
    );
    /* The diameter, resolved on the thumb itself so a ::part(thumb) override of any input still
       applies; the checked travel below reuses it. */
    --_lr-switch-thumb-size: var(
      --thumb-size,
      calc(
        var(
            --height,
            var(
              --lr-switch-track-block-size,
              var(--_lr-switch-track-block-size)
            )
          ) -
          (var(--lr-switch-thumb-offset, var(--_lr-switch-thumb-offset)) * 2)
      )
    );
    inline-size: var(--_lr-switch-thumb-size);
    block-size: var(--_lr-switch-thumb-size);
    border-radius: 50%;
    background: var(--lr-switch-thumb-fill, var(--lr-color-surface));
    /* Animates the logical 'inset-inline-start' rather than a physical 'transform: translateX()',
       so the slide direction mirrors correctly under dir="rtl" -- this library's CSS-logical-
       properties approach to RTL (see internal/lyra-element.ts). */
    transition: inset-inline-start var(--lr-transition-fast);
  }
  [part~="track"][part~="checked"] [part="thumb"] {
    /* Falls back through the same chain the unchecked thumb reads (--lr-switch-thumb-fill, then
       --lr-color-surface), so an unset consumer renders byte-identical to today, where the thumb
       never varies by checked state at all. */
    background: var(
      --lr-switch-checked-thumb-fill,
      var(--lr-switch-thumb-fill, var(--lr-color-surface))
    );
    inset-inline-start: calc(
      var(
          --width,
          var(
            --lr-switch-track-inline-size,
            var(--_lr-switch-track-inline-size)
          )
        ) -
        var(--_lr-switch-thumb-size) - var(--lr-switch-thumb-offset, var(--_lr-switch-thumb-offset))
    );
  }

  /* No explicit "display" here (unlike lr-combobox's [part='form-control-label']), so the UA
     stylesheet's default "[hidden] { display: none }" rule needs no author-side override when
     hasLabelSlot is false. */
  [part="label"] {
    font-size: var(--lr-switch-label-font-size, var(--lr-font-size-md-sm));
    color: var(--lr-switch-label-color, var(--lr-color-text));
  }
  /* :state(checked), not [part~='checked']/[checked] -- the host 'checked' ATTRIBUTE reflects
     defaultChecked (the form-reset value, WA/native-input convention), not the live toggle. The
     live value is this custom state (see the class doc's '@cssstate checked'), same source
     [part~='track'][part~='checked'] above reads via the track's own dynamic part list. Falls back
     to --lr-switch-label-color (then --lr-color-text), so an unset consumer renders byte-identical
     to today, where the label never varies by checked state at all. */
  :host(:state(checked)) [part="label"] {
    color: var(--lr-switch-checked-label-color, var(--lr-switch-label-color, var(--lr-color-text)));
    font-weight: var(--lr-switch-checked-label-font-weight, inherit);
  }

  ${formControlSupportingText}
  [part~="hint"], [part="error"] {
    margin-inline-start: calc(max(var(--lr-icon-button-size),
      var(--width, var(--lr-switch-track-inline-size, var(--_lr-switch-track-inline-size)))) +
      var(--lr-switch-gap, var(--lr-space-s)));
  }

  @media (prefers-reduced-motion: reduce) {
    [part~="track"],
    [part="thumb"] {
      transition: none !important;
    }
  }
  [part="form-control"],
  [part="label"],
  [part~="hint"],
  [part="error"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
  @media (forced-colors: active) {
    [part~="track"] {
      forced-color-adjust: none;
      background: Canvas;
      border: var(--lr-border-width-thin) solid ButtonText;
    }
    :host(:not(:disabled)) .switch-layout:hover [part~="track"] {
      forced-color-adjust: none;
      background: Canvas;
      border: var(--lr-border-width-thin) solid Highlight;
    }
    :host(:not(:disabled)) .switch-layout:active [part~="track"] {
      forced-color-adjust: none;
      background: Canvas;
      border: var(--lr-border-width-thin) solid Highlight;
    }
    :host(:state(user-invalid)) .switch-owner:not(:focus-visible) [part~="track"] {
      outline: var(--lr-border-width-medium) dashed LinkText;
      outline-offset: var(--lr-border-width-thin);
    }
    :host(:not(:disabled)) .switch-layout:active .switch-owner:not(:focus-visible) [part~="track"] {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: var(--lr-border-width-thin);
    }
    [part="thumb"] {
      forced-color-adjust: none;
      background: ButtonText;
    }
    [part~="track"][part~="checked"],
    :host(:not(:disabled)) .switch-layout:is(:hover, :active) [part~="track"][part~="checked"] {
      forced-color-adjust: none;
      background: Highlight;
      border: var(--lr-border-width-thin) solid Highlight;
    }
    :host(:not(:disabled)) .switch-layout:hover .switch-owner:not(:focus-visible) [part~="track"][part~="checked"] {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    :host(:not(:disabled)) .switch-layout:active .switch-owner:not(:focus-visible) [part~="track"][part~="checked"] {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    [part~="track"][part~="checked"] [part="thumb"] {
      background: HighlightText;
    }
    :host(:disabled) .switch-layout {
      opacity: 1;
    }
    :host(:disabled) [part="label"] {
      color: GrayText;
    }
    :host(:disabled) [part~="track"],
    :host(:disabled) [part~="track"][part~="checked"] {
      background: Canvas;
      border: var(--lr-border-width-thin) solid GrayText;
    }
    :host(:disabled) [part~="track"] [part="thumb"] {
      background: GrayText;
    }
  }
`;
