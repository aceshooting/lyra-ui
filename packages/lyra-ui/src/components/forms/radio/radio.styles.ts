import { disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    /* The indicator tracks the shared size ladder (internal/sizes.styles.ts): 70% of the tier's
       control height, so a radio lines up with an lr-input/lr-select/lr-button of the same size
       rather than carrying its own scale; the --lr-icon-button-size cap stays so compacting that
       theme token still compacts this control. */
    --_lr-radio-circle-size: min(
      var(--lr-icon-button-size),
      calc(var(--lr-form-control-height) * 0.7)
    );
    /* Capped at half the circle so the dot can never outgrow its ring, whatever a consumer does to
       the ladder or the --lr-icon-button-size cap above. */
    --_lr-radio-dot-size: min(
      calc(var(--_lr-radio-circle) * 0.5),
      calc(var(--lr-form-control-height) * 0.3)
    );
    /* Corner radius of the control's own chrome. A circular indicator is fully round at every
       setting; the knob exists so <lr-radio-button>'s rectangular chrome -- which inherits this
       class and with it the pill value -- has one name to override. */
    --_lr-radio-radius: var(--lr-radius-pill);
    /* A flex host has no line box of its own, so the inherited line height adds nothing around the
       base; flex-start keeps the base at its own height in a stretched host. */
    display: inline-flex;
    align-items: flex-start;
    max-inline-size: 100%;
    /* Private default for the public label-indent hook: the layout's own two terms, the circle's
       floor plus the label gap. Overridable on an ancestor or on the radio, but never on a sibling
       -- custom properties inherit down, not sideways; a sibling <p> computes the same formula
       from --lr-theme-icon-button-size and --lr-theme-space-s. */
    --_lr-radio-label-indent: calc(
      var(--_lr-radio-circle) +
        var(--lr-space-s)
    );
  }
  /* Served markup already has the control, so the room reservations.css keeps for it would come on top. */
  :host(:not(:defined)) {
    min-inline-size: 0 !important;
    min-block-size: 0 !important;
    padding: 0 !important;
    border: 0 !important;
  }
  :host(:not(:defined))::before {
    content: none !important;
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"],
  [part~="circle"],
  [part~="dot"] {
    --_lr-radio-circle: var(--lr-radio-circle-size, var(--_lr-radio-circle-size));
    --_lr-radio-dot: var(--lr-radio-dot-size, var(--_lr-radio-dot-size));
  }
  [part~="base"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    max-inline-size: 100%;
    /* Derived from the published indent, not a repeated --lr-space-s, so the advertised value and
       the rendered offset cannot drift: the label starts exactly --lr-radio-label-indent from the
       base's inline start. --lr-space-s by default. */
    gap: calc(
      var(--lr-radio-label-indent, var(--_lr-radio-label-indent)) -
        var(--_lr-radio-circle)
    );
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  [part~="base"]:focus-visible {
    /* The base is sized up to the icon-button hit target and spans the label, so a ring on it boxed
       the indicator in dead space. Ring the visible circle instead, as lr-checkbox rings its box;
       the button appearance restores its own ring on [part~="button"] in radio-button.styles.ts. */
    outline: none;
  }
  :where([part~="base"]:focus-visible) [part~="circle"] {
    ${focusRing}
  }
  /* :host(:disabled), not :host([disabled]): a form-associated custom element
     (static formAssociated = true) matches :disabled/:enabled like a native control, from its own
     disabled content attribute *or* an ancestor <fieldset disabled>'s cascade. The attribute
     selector caught only the first, leaving a fieldset-disabled radio's base at full opacity with
     a normal cursor while effectiveDisabled correctly gated tabindex/aria-disabled. */
  /* Both: the part token follows effectiveDisabled after a render, :host(:disabled) matches in the
     same task a fieldset disables the host, before that render lands. */
  :host(:disabled) [part~="base"],
  [part~="base"][part~="disabled"] {
    ${disabledControl}
  }
  [part~="circle"] {
    /* Layout containment hides the dot's baseline, which would move the control in a line of text
       when it is checked. */
    contain: layout;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    /* A floor, never a hard size -- exactly <lr-checkbox>'s [part='box']. A label-less radio keeps
       the indicator centered in the base's shared target floor, where a hard
       inline-size/block-size would let an enlarged indicator overflow its content box. Same inline
       icon-affordance convention as lr-combobox's clear-button / lr-select's toggle:
       --lr-icon-button-size capped at the tier's share of the control height. */
    min-inline-size: var(--_lr-radio-circle);
    min-block-size: var(--_lr-radio-circle);
    border: var(--lr-border-width-thin) solid var(--lr-radio-border-color, var(--lr-color-border));
    border-radius: var(--lr-radio-radius, var(--_lr-radio-radius));
    background: var(--lr-radio-bg, var(--lr-color-surface));
    ${interactiveTransition}
  }
  :host(:where(:not(:disabled))) [part~="base"]:where(:not([part~="disabled"])):hover [part~="circle"] {
    border-color: var(--lr-radio-hover-border-color, var(--lr-color-brand));
  }
  /* Pressed: a ring, not a fill, for the same reason <lr-checkbox>'s [part='box'] takes one -- the
     circle's fill IS the state readout (surface unchecked, the dot once checked), so tinting it
     would read as a half-selected radio. Visibly more than the hover's border-colour step, in
     <lr-slider>'s thumb's soft-ring vocabulary. */
  :host(:where(:not(:disabled))) [part~="base"]:where(:not([part~="disabled"])):active [part~="circle"] {
    border-color: var(
      --lr-radio-active-border-color,
      var(--lr-radio-hover-border-color, var(--lr-color-brand))
    );
    box-shadow: 0 0 0 var(--lr-border-width-medium)
      var(--lr-radio-active-ring-color, var(--lr-color-brand-quiet));
  }
  :host(:where(:not(:disabled))) [part~="base"]:where(:not([part~="disabled"])):hover [part~="circle"][part~="checked"] {
    border-color: var(--lr-radio-hover-border-color, var(--lr-radio-checked-border-color, var(--lr-color-brand)));
  }
  :host(:where(:not(:disabled))) [part~="base"]:where(:not([part~="disabled"])):active [part~="circle"][part~="checked"] {
    border-color: var(
      --lr-radio-active-border-color,
      var(--lr-radio-hover-border-color, var(--lr-radio-checked-border-color, var(--lr-color-brand)))
    );
  }
  :host(:state(user-invalid)) [part~="circle"] {
    border-color: var(--lr-radio-invalid-border-color, var(--lr-form-control-invalid-border-color, var(--lr-color-danger)));
  }
  [part~="circle"][part~="checked"] {
    /* Component-scoped indirection (mirrors lr-checkbox's --lr-checkbox-checked-bg/-border pair)
       so a consumer can retint this control's checked ring without hijacking the shared
       --lr-color-brand used across the library. */
    border-color: var(--lr-radio-checked-border-color, var(--lr-color-brand));
  }
  [part~="dot"] {
    inline-size: var(--_lr-radio-dot);
    block-size: var(--_lr-radio-dot);
    border-radius: var(--lr-radius-pill);
    background: var(
      --checked-icon-color,
      var(--lr-radio-checked-dot-color, var(--lr-color-brand))
    );
    transform: scale(var(--checked-icon-scale, 1));
  }
  /* Forced colors repaint every author background as Canvas, which would erase the dot -- the only
     mark of the checked state -- against its Canvas circle. */
  @media (forced-colors: active) {
    :host(:where(:not(:disabled))) [part~="base"]:where(:not([part~="disabled"])):hover [part~="circle"] {
      border-color: Highlight;
    }
    :host(:where(:not(:disabled))) [part~="base"]:where(:not([part~="disabled"])):active:not(:focus-visible) [part~="circle"] {
      border-color: Highlight;
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: var(--lr-border-width-thin);
    }
    :host(:state(user-invalid)) [part~="circle"] {
      border-style: dashed;
      border-width: var(--lr-border-width-medium);
      border-color: LinkText;
    }
    :host(:not(:disabled)) [part~="base"]:not([part~="disabled"]) [part~="dot"] {
      forced-color-adjust: none;
      background: Highlight;
    }
    /* A disabled radio keeps its checked mark, but in the system's disabled colour rather than the
       active Highlight an operable control uses. */
    :host(:disabled) [part~="base"],
    [part~="base"][part~="disabled"] {
      opacity: 1;
      color: GrayText;
    }
    :host(:disabled) [part="label"],
    [part~="base"][part~="disabled"] [part="label"] {
      color: GrayText;
    }
    :host(:disabled) [part~="dot"],
    [part~="base"][part~="disabled"] [part~="dot"] {
      forced-color-adjust: none;
      background: GrayText;
    }
    :host(:disabled) [part~="circle"],
    [part~="base"][part~="disabled"] [part~="circle"] {
      border-color: GrayText;
    }
  }
  [part="label"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
    color: var(--lr-radio-label-color, var(--lr-color-text));
    font-size: var(--lr-radio-label-font-size, var(--lr-font-size-md-sm));
  }
`;
