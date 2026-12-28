import { activeFill, disabledControl, focusRing, hoverFill } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlPresetButton } from '../../../internal/form-control/preset-button.styles.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
    inline-size: 100%;
    --_lr-time-range-handle-size: calc(
      var(--lr-size-14px) *
        var(--_lr-time-range-scale)
    );
    --_lr-time-range-hit-size: max(
      var(--lr-size-24px),
      calc(
        var(--lr-size-28px) *
          var(--_lr-time-range-scale)
      )
    );
    --_lr-time-range-track-size: calc(
      var(--lr-size-4px) *
        var(--_lr-time-range-scale)
    );
    --_lr-time-range-base-size: calc(
      var(--lr-size-1-5rem) *
        var(--_lr-time-range-scale)
    );
    --_lr-time-range-preset-gap: var(--lr-space-xs);
    --_lr-time-range-preset-radius: var(--lr-radius);
    --_lr-time-range-preset-padding: calc(
        var(--lr-space-xs) *
          var(--_lr-time-range-scale)
      )
      calc(
        var(--lr-space-s) *
          var(--_lr-time-range-scale)
      );
    --_lr-time-range-preset-font-size: calc(
      var(--lr-font-size-sm) *
        var(--_lr-time-range-scale)
    );
    /* No fixed block-size: [part="base"] carries its own 1.5rem below, so the host is just the
       stack height of its children -- with presets empty, still exactly 1.5rem, unchanged from
       before presets existed. */
    --_lr-time-range-size-scale: 1;
    --_lr-time-range-scale: var(--lr-time-range-size-scale, var(--_lr-time-range-size-scale));
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"],
  [part~="track"],
  [part~="range"],
  [part^="handle"] {
    --_lr-time-range-handle: var(--lr-time-range-handle-size, var(--_lr-time-range-handle-size));
    --_lr-time-range-track: var(--lr-time-range-track-size, var(--_lr-time-range-track-size));
    --_lr-time-range-hit: var(--lr-time-range-hit-size, var(--_lr-time-range-hit-size));
  }
  /* size scales the brush track, its handles and the preset chips together, so a tier is one
     multiplier rather than the shared --lr-form-control-height ladder -- there is no form-control
     row to floor. Both tier spellings still match, as in internal/sizes.styles.ts. */
  :host([size="2xs"]) {
    --_lr-time-range-size-scale: 0.5;
  }
  :host([size="xs"]) {
    --_lr-time-range-size-scale: 0.6;
  }
  :host([size="s"]),
  :host([size="small"]) {
    --_lr-time-range-size-scale: 0.75;
  }
  :host([size="l"]),
  :host([size="large"]) {
    --_lr-time-range-size-scale: 1.2;
  }
  :host([size="xl"]) {
    --_lr-time-range-size-scale: 1.4;
  }
  [part="presets"] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-time-range-preset-gap, var(--_lr-time-range-preset-gap));
    margin-block-end: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
`,
  formControlPresetButton,
  css`  [part="preset-button"] {
    --_lr-preset-hover-bg: var(--lr-time-range-preset-hover-bg);
    --_lr-preset-pressed-base: var(--lr-color-surface);
    --_lr-preset-hover-border-color: var(--lr-time-range-preset-hover-border-color);
    --_lr-preset-pressed-bg: var(--lr-time-range-preset-pressed-bg);
    --_lr-preset-pressed-border-color: var(--lr-time-range-preset-pressed-border-color);
    --_lr-preset-selected-bg: var(--lr-time-range-preset-selected-bg);
    --_lr-preset-selected-border-color: var(--lr-time-range-preset-selected-border-color);
    --_lr-preset-selected-color: var(--lr-time-range-preset-selected-color);
    display: inline-flex;
    align-items: center;
    /* Floors, not fixed sizes, per --lr-icon-button-size's contract. m/l/xl already clear 24px from
       padding and font-size alone (28px/33.6px/37.2px), but 2xs/xs/s scale to ~15-21px tall --
       under the WCAG 2.5.8 24px minimum for a real <button>. min-inline-size floors the other axis:
       a short label like "1h" measures under 24px wide at 2xs/xs. */
    min-block-size: var(--lr-size-24px);
    min-inline-size: var(--lr-size-24px);
    padding: var(
      --lr-time-range-preset-padding,
      var(--_lr-time-range-preset-padding)
    );
    border-radius: var(
      --lr-time-range-preset-radius,
      var(--_lr-time-range-preset-radius)
    );
    font-size: var(
      --lr-time-range-preset-font-size,
      var(--_lr-time-range-preset-font-size)
    );
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part="base"] {
    position: relative;
    inline-size: 100%;
    block-size: var(--lr-time-range-base-size, var(--_lr-time-range-base-size));
    /* One containing block for every percentage. Keep the full base clickable and
       collapse the track at its midpoint if even one handle cannot fit. */
    --_lr-time-range-inset: min(50%, max(var(--_lr-time-range-hit), var(--_lr-time-range-handle)) / 2);
    display: grid;
    grid-template-columns: var(--_lr-time-range-inset) 1fr var(--_lr-time-range-inset);
    overflow-x: clip;
  }
  [part="track"],
  [part="range"],
  [part^="handle"] {
    position: absolute;
    grid-column: 2 / 3;
    inset-block-start: 50%;
    transform: translateY(-50%);
  }
  [part="track"] {
    inset-inline: 0;
    block-size: var(--_lr-time-range-track);
    border-radius: var(--lr-size-2px);
    background: var(--lr-time-range-track-bg, var(--lr-color-border));
  }
  [part="range"] {
    block-size: var(--_lr-time-range-track);
    border-radius: var(--lr-size-2px);
    background: var(--lr-time-range-range-bg, var(--lr-color-brand));
  }
  [part^="handle"] {
    inline-size: var(--_lr-time-range-handle);
    block-size: var(--_lr-time-range-handle);
    border-radius: 50%;
    background: var(--lr-time-range-handle-bg, var(--lr-color-brand));
    border: var(--lr-border-width-medium) solid
      var(--lr-time-range-handle-border-color, var(--lr-color-surface));
    /* Resting chrome, not an overlay: a knob riding on its own track, matching lr-slider's thumb. */
    box-shadow: var(--lr-shadow-s);
    margin-inline-start: calc(var(--_lr-time-range-handle) / -2);
    cursor: grab;
    touch-action: none;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  /* Center the transparent hit area on the dot, including at the two ends of the track. */
  [part^="handle"]::before {
    content: "";
    position: absolute;
    inset-block-start: 50%;
    inset-inline-start: calc(50% - var(--_lr-time-range-hit) / 2);
    inline-size: var(--_lr-time-range-hit);
    block-size: var(--_lr-time-range-hit);
    transform: translateY(-50%);
    border-radius: 50%;
  }
  [part^="handle"]:focus-visible {
    ${focusRing}
  }
  /* The mouse cue matching the :focus-visible ring above and the sibling
     [part='preset-button']:hover -- gated on :host(:not(:disabled)), as lr-checkbox's and
     lr-radio's [part='base']:hover are, so a disabled handle never brightens. */
  :host(:not(:disabled)) [part^="handle"]:hover {
    background: var(
      --lr-time-range-handle-hover-bg,
      ${hoverFill('var(--lr-time-range-handle-bg, var(--lr-color-brand))')}
    );
  }
  /* Pressed = the grab, the only feedback a drag has before the value moves: the knob mixes a step
     further toward the text colour and the cursor closes. Both states mix the fill rather than run
     filter: brightness(), which applied to the whole subtree -- washing out the ring and shadow
     that separate knob from track -- and did nothing at all on a pure white or pure black brand
     colour. */
  :host(:not(:disabled)) [part^="handle"]:active {
    background: var(
      --lr-time-range-handle-active-bg,
      ${activeFill('var(--lr-time-range-handle-hover-bg, var(--lr-time-range-handle-bg, var(--lr-color-brand)))')}
    );
    cursor: grabbing;
  }
  /* :host(:disabled), not :host([disabled]): as a form-associated element (static formAssociated =
     true) the UA computes :disabled like a native <input>'s -- from the disabled attribute OR an
     ancestor <fieldset disabled>. The attribute selector caught only the first, so a
     fieldset-disabled time-range gated interaction, tabindex and aria-disabled correctly but still
     rendered at full opacity with a normal cursor. Mirrors lr-radio's and lr-checkbox's fix. */
  :host(:disabled) {
    ${disabledControl}
  }
  :host(:disabled) [part^="handle"] {
    /* [part^='handle'] sets cursor: grab unconditionally and is not gated on [disabled], so it
       keeps beating the inherited :host cursor -- restate not-allowed here or the cursor changes
       only over the track. */
    cursor: not-allowed;
  }
  @media (hover: none), (pointer: coarse) {
    :host {
      --_lr-time-range-hit-size: max(
        var(--_lr-touch-target-min),
        calc(
          var(--lr-size-28px) *
            var(--_lr-time-range-scale)
        )
      );
      --_lr-time-range-base-size: max(
        var(--_lr-touch-target-min),
        calc(
          var(--lr-size-1-5rem) *
            var(--_lr-time-range-scale)
        )
      );
    }
    [part="preset-button"] {
      min-block-size: var(--_lr-touch-target-min);
      min-inline-size: var(--_lr-touch-target-min);
    }
  }
  [part="preset-button"] {
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  /* Forced colors replace the background-only track, range and knob fills with the page
     background. System colours survive that adjustment: the track draws as a CanvasText line, the
     selected range and knobs as Highlight, and a disabled control falls back to GrayText. */
  @media (forced-colors: active) {
    [part="track"] {
      forced-color-adjust: none;
      background-color: CanvasText;
    }
    :host(:not(:disabled)) [part="range"],
    :host(:not(:disabled)) [part^="handle"],
    :host(:not(:disabled)) [part^="handle"]:hover,
    :host(:not(:disabled)) [part^="handle"]:active {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
    [part^="handle"] {
      border-color: Canvas;
    }
    :host(:disabled) [part="range"],
    :host(:disabled) [part^="handle"] {
      forced-color-adjust: none;
      background-color: GrayText;
      color: Canvas;
    }
    :host(:disabled) {
      opacity: 1;
    }
  }
`,
];
