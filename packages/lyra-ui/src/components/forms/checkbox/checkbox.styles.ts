import { disabledControl, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlSupportingTone } from '../../../internal/form-control.styles.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    /* 70% of the tier's control height on the shared size ladder (internal/sizes.styles.ts), so the
       box lines up with a same-size lr-input/lr-select/lr-button. The --lr-icon-button-size cap
       stays so compacting that theme token compacts this control too. */
    --_lr-checkbox-box-size: min(
      var(--lr-icon-button-size),
      calc(var(--lr-form-control-height) * 0.7)
    );
    display: inline-block;
    max-inline-size: 100%;
    /* Private default for the public label-indent hook: the box's floor plus the label gap, the
       same two terms the layout below uses. Overridable on an ancestor or the checkbox itself, but
       never on a sibling -- custom properties inherit down, not sideways, so a sibling <p> computes
       the formula from --lr-theme-icon-button-size and --lr-theme-space-s. */
    --_lr-checkbox-label-indent: calc(
      var(--_lr-checkbox-box) +
        var(--lr-space-s)
    );
  }
  /* Declared again on the part, so a public size token set through ::part() changes the part. */
  :host, [part~="box"], [part="label"], [part~="hint"], [part="error"] {
    --_lr-checkbox-indent: var(--lr-checkbox-label-indent, var(--_lr-checkbox-label-indent));
    --_lr-checkbox-box: var(--lr-checkbox-box-size, var(--_lr-checkbox-box-size));
  }
  .checkbox-layout {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--lr-checkbox-row-min-block-size, 0);
    /* Derived from the published indent rather than repeating --lr-space-s, so the advertised value
       and the rendered label offset cannot drift: the label always starts exactly
       --lr-checkbox-label-indent from the base's inline start. Defaults to --lr-space-s. */
    gap: 0;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    max-inline-size: 100%;
  }
  .checkbox-owner {
    display: inline-flex;
    align-items: center;
    /* The visible box starts at the same inline origin as label-indent. The larger transparent
       target can extend beneath the label without shifting the box into its text. */
    justify-content: flex-start;
    ${iconHitTarget}
  }
  .checkbox-owner:focus-visible {
    /* The hit target can extend beneath the label. Outline the visible box instead. */
    outline: none;
  }
  :where(.checkbox-owner:focus-visible) [part~="box"] {
    ${focusRing}
  }
  /* :host(:disabled) covers the control's own disabled and an ancestor fieldset; data-disabled also
     covers an owning lr-checkbox-group, whose shadow fieldset never cascades :disabled onto its
     slotted options. */
  :host(:disabled) .checkbox-layout,
  .checkbox-layout[data-disabled] {
    ${disabledControl}
  }

  [part~="box"] {
    /* Layout containment hides the mark's baseline, which would move the control in a line of text
       when it is checked. */
    contain: layout;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    /* The inline icon-affordance sizing convention of lr-combobox's clear-button and lr-select's
       toggle: --lr-icon-button-size capped at the tier's own share of the control height -- a real
       touch target without ballooning to the full --lr-icon-button-size meant for standalone icon-only
       buttons. */
    min-inline-size: var(--_lr-checkbox-box);
    min-block-size: var(--_lr-checkbox-box);
    /* The glyph is drawn at 1em, so the box owns the font size that scales it. Pinned to the ladder
       rather than inherited, the checkmark stays proportional to the box at every tier; at "m" it
       resolves to the same 1rem the surrounding text carries by default. */
    font-size: var(--lr-form-control-font-size);
    border: var(--lr-border-width-thin) solid var(--lr-checkbox-border-color, var(--lr-color-border));
    border-radius: var(
      --lr-checkbox-box-radius,
      calc(var(--lr-form-control-radius) * 0.6)
    );
    background: var(--lr-checkbox-bg, var(--lr-color-surface));
    color: var(--lr-color-on-brand);
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive), box-shadow var(--lr-transition-fast));
  }
  :host(:where(:not(:disabled))) :where(.checkbox-layout:not([data-disabled]):hover) [part~="box"] {
    border-color: var(--lr-checkbox-hover-border-color, var(--lr-color-brand));
  }
  /* Pressed as a ring, not a fill: the box's own fill is the state readout (page surface unchecked,
     brand checked), and tinting it under the thumb would wash out the checkmark or read as a
     half-toggled box. A ring is unambiguous in both states and visibly more than the hover's
     border-colour step -- the soft-ring pressed vocabulary <lr-slider>'s thumb uses. */
  :host(:where(:not(:disabled))) :where(.checkbox-layout:not([data-disabled]):active) [part~="box"] {
    border-color: var(--lr-checkbox-active-border-color, var(--lr-color-brand));
    box-shadow: 0 0 0 var(--lr-border-width-medium)
      var(--lr-checkbox-active-ring-color, var(--lr-color-brand-quiet));
  }
  :host(:where(:not(:disabled))) :where(.checkbox-layout:not([data-disabled]):hover) [part~="box"]:is([part~="checked"], [part~="indeterminate"]) {
    border-color: var(--lr-checkbox-hover-border-color, var(--lr-checkbox-checked-border-color, var(--lr-color-brand)));
  }
  :host(:where(:not(:disabled))) :where(.checkbox-layout:not([data-disabled]):active) [part~="box"]:is([part~="checked"], [part~="indeterminate"]) {
    border-color: var(--lr-checkbox-active-border-color, var(--lr-checkbox-checked-border-color, var(--lr-color-brand)));
  }
  [part~="checked"],
  [part~="indeterminate"] {
    /* Component-scoped indirection, mirroring lr-source-picker's identical
       --lr-source-picker-checked-bg/-border pair, so a consumer can retint just this control's
       checked/indeterminate fill without hijacking the shared --lr-color-brand token. */
    background: var(--lr-checkbox-checked-bg, var(--lr-color-brand));
    border-color: var(--lr-checkbox-checked-border-color, var(--lr-color-brand));
  }
  /* A persistent visible affordance for a required-but-unmet checkbox, matching
     lr-combobox/lr-select's data-invalid styling hook: the native validation bubble only shows
     momentarily around reportValidity()/form submission. The pointer rules above stay at or below its
     specificity, so it holds under them. */
  :host([data-invalid]) [part~="box"] {
    border-color: var(--lr-checkbox-invalid-border-color, var(--lr-form-control-invalid-border-color, var(--lr-color-danger)));
  }

  [part~="checkmark"] {
    display: block;
    color: var(--checked-icon-color, currentColor);
    transform: scale(var(--checked-icon-scale, 1));
  }

  /* No explicit "display" here (unlike lr-combobox's [part='form-control-label']), so the UA
     stylesheet's default "[hidden] { display: none }" rule needs no author-side override when
     hasLabelSlot is false. */
  [part="label"] {
    margin-inline-start: calc(
      var(--_lr-checkbox-indent) -
        max(
          var(--lr-icon-button-size),
          var(--_lr-checkbox-box)
        )
    );
    font-size: var(--lr-checkbox-label-font-size, var(--lr-font-size-md-sm));
    color: var(--lr-checkbox-label-color, var(--lr-color-text));
  }

  [part~="hint"] {
    margin-block-start: var(--lr-space-xs);
    margin-inline-start: var(--_lr-checkbox-indent);
  }

  [part="error"] {
    margin-block-start: var(--lr-space-xs);
    margin-inline-start: var(--_lr-checkbox-indent);
  }
`,
  formControlSupportingTone,
  css`
  [part="form-control"],
  [part="label"],
  [part~="hint"],
  [part="error"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }

  /* Forced colors repaint every author fill as Canvas, so the checked and mixed states would read
     only from the glyph. Paint them with the system selection pair, as a native checkbox does, and
     grey a disabled box out with GrayText rather than opacity alone. */
  @media (forced-colors: active) {
    :host(:not(:disabled)) .checkbox-layout:not([data-disabled]):hover [part~="box"] {
      border-color: Highlight;
    }
    :host(:not(:disabled)) .checkbox-layout:not([data-disabled]):active .checkbox-owner:not(:focus-visible) [part~="box"] {
      border-color: Highlight;
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: var(--lr-border-width-thin);
    }
    [part~="box"]:is([part~="checked"], [part~="indeterminate"]),
    :host(:not(:disabled)) .checkbox-layout:not([data-disabled]):is(:hover, :active)
      [part~="box"]:is([part~="checked"], [part~="indeterminate"]) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    :host(:not(:disabled)) .checkbox-layout:not([data-disabled]):hover .checkbox-owner:not(:focus-visible)
      [part~="box"]:is([part~="checked"], [part~="indeterminate"]) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    :host(:not(:disabled)) .checkbox-layout:not([data-disabled]):active .checkbox-owner:not(:focus-visible)
      [part~="box"]:is([part~="checked"], [part~="indeterminate"]) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    :host([data-invalid]) [part~="box"],
    :host([data-invalid]:not(:disabled)) .checkbox-layout:not([data-disabled]):is(:hover, :active) [part~="box"] {
      border-style: dashed;
      border-width: var(--lr-border-width-medium);
      border-color: LinkText;
    }
    :host(:disabled) .checkbox-layout,
    .checkbox-layout[data-disabled] {
      opacity: 1;
    }
    :host(:disabled) [part="label"],
    .checkbox-layout[data-disabled] [part="label"] {
      color: GrayText;
    }
    :host(:disabled) [part~="box"],
    .checkbox-layout[data-disabled] [part~="box"] {
      border-color: GrayText;
    }
    :host(:disabled) [part~="box"]:is([part~="checked"], [part~="indeterminate"]),
    .checkbox-layout[data-disabled] [part~="box"]:is([part~="checked"], [part~="indeterminate"]) {
      forced-color-adjust: none;
      background: GrayText;
      border-color: GrayText;
      color: Canvas;
    }
  }
`,
];
