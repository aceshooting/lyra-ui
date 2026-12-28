import { activeFill, disabledControl, focusRing, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';

const buttonChromeStyles = css`
  /* Served markup already has the control, so the box reservations.css keeps for it would come on top. */
  :host(:not(:defined)) {
    min-inline-size: 0 !important;
    min-block-size: 0 !important;
    padding: 0 !important;
    border: 0 !important;
  }
  [part~="button"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-radio-button-gap, var(--lr-space-xs));
    min-inline-size: var(--lr-size-1-5rem);
    max-inline-size: 100%;
    /* WCAG 2.5.8: the whole button is the target. Both axes retain a 1.5rem/24px floor, so even
       an empty 2xs tier remains a conformant target. */
    min-block-size: max(var(--lr-form-control-height), var(--lr-size-1-5rem));
    padding-inline: var(--lr-form-control-padding-inline);
    border: var(--lr-border-width-thin) solid var(--lr-radio-button-border-color, var(--lr-color-border));
    background: var(--lr-radio-button-bg, var(--lr-color-surface-raised));
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-form-control-font-size);
    line-height: var(--lr-line-height-snug);
    cursor: pointer;
    ${interactiveTransition}

    /* Standalone is the safe default. The owning group projects data-run only after measuring
       real adjacency; separated, vertical, mixed, and wrapped controls therefore keep all four
       corners instead of guessing from DOM sibling order. */
    border-radius: var(--lr-radio-radius, var(--_lr-radio-radius));
  }
  @media (hover: none), (pointer: coarse) {
    [part~="button"] {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: max(var(--lr-form-control-height), var(--_lr-touch-target-min));
    }
  }
  [part="label"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
  /* Adornments truncate rather than wrap, so the ellipsis needs a non-wrapping line to fire.
     [part='label'] above deliberately keeps its wrap -- only these capped slots ellipsize. */
  [part~="start"],
  [part~="end"] {
    flex: 0 0 auto;
    min-inline-size: 0;
    max-inline-size: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part~="start"]:where([data-textless]),
  [part~="end"]:where([data-textless]) {
    max-inline-size: 100%;
  }
  /* A slot is itself an element child, so :empty can never identify an unassigned wrapper. The
     shared renderer tracks assigned content and reflects real emptiness through hidden. */
  [part~="button"][data-run="start"] {
    border-start-end-radius: 0;
    border-end-end-radius: 0;
  }
  [part~="button"][data-run="middle"] {
    border-radius: 0;
  }
  [part~="button"][data-run="end"] {
    border-start-start-radius: 0;
    border-end-start-radius: 0;
  }
  [part~="button"][data-run="middle"],
  [part~="button"][data-run="end"] {
    margin-inline-start: calc(-1 * var(--lr-border-width-thin));
    /* The overlap also narrows the shrink-to-fit host, so 100% alone would wrap the label. The
       extra tenth absorbs an engine's rounding of the host width. */
    max-inline-size: calc(100% + 1.1 * var(--lr-border-width-thin));
  }

  /* Guarded by the disabled part token, not :disabled -- the interactive element is a plain
     <span role="radio"> that never matches :disabled itself, so unguarded a disabled segment still
     tinted on hover/press against its own not-allowed cursor and reduced opacity. The token tracks
     effectiveDisabled: own, group and ancestor <fieldset disabled> disablement. Matches the
     [part~='base'] guard on the circle in radio.styles.ts. */
  :host(:where(:not(:disabled))) [part~="button"]:where(:not([part~="disabled"])):hover {
    background: var(--lr-radio-button-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-radio-button-hover-border-color,
      var(--lr-color-brand)
    );
  }
  /* Pressed carries the hover tint further toward --lr-color-mix-partner (which follows the text
     colour). It was once byte-identical to the :hover above: a segment that looks the same held
     down as hovered says nothing about whether the click landed. */
  :host(:where(:not(:disabled))) [part~="button"]:where(:not([part~="disabled"])):active {
    background: var(
      --lr-radio-button-active-bg,
      ${activeFill('var(--lr-radio-button-hover-bg, var(--lr-color-brand-quiet))')}
    );
    border-color: var(
      --lr-radio-button-active-border-color,
      var(--lr-radio-button-hover-border-color, var(--lr-color-brand))
    );
  }
  :host(:focus-visible) [part~="button"],
  [part~="button"]:focus-visible {
    ${focusRing}
    /* The ring must not be painted under the overlapping neighbour's border. */
    position: relative;
    z-index: var(--lr-layer-content);
  }

  /* State lives in the part name, never as ::part(base)[aria-checked] -- an attribute selector
     after ::part() never matches. */
  [part~="button"]:where([part~="checked"]) {
    background: var(--lr-radio-button-checked-bg, var(--lr-color-brand));
    border-color: var(
      --lr-radio-button-checked-border-color,
      var(--lr-color-brand)
    );
    color: var(--lr-radio-button-checked-color, var(--lr-color-on-brand));
  }
  [part~="button"]:where([part~="checked"]) [part="label"] {
    color: inherit;
  }
  /* The checked segment keeps its loud brand fill under the pointer -- the unchecked rules' quiet
     tint would read as a DESELECTION -- but must still move, and the press must out-read the hover.
     Both mix that fill toward --lr-color-mix-partner, which follows the text colour, so the
     on-brand label stays legible at either share. */
  :host(:where(:not(:disabled))) [part~="button"]:where([part~="checked"]):where(:not([part~="disabled"])):hover {
    background: var(
      --lr-radio-button-checked-hover-bg,
      ${hoverFill('var(--lr-radio-button-checked-bg, var(--lr-color-brand))')}
    );
    border-color: var(
      --lr-radio-button-checked-hover-border-color,
      var(--lr-radio-button-checked-border-color, var(--lr-color-brand))
    );
  }
  :host(:where(:not(:disabled))) [part~="button"]:where([part~="checked"]):where(:not([part~="disabled"])):active {
    background: var(
      --lr-radio-button-checked-active-bg,
      ${activeFill('var(--lr-radio-button-checked-bg, var(--lr-color-brand))')}
    );
    border-color: var(
      --lr-radio-button-checked-active-border-color,
      var(
        --lr-radio-button-checked-hover-border-color,
        var(--lr-radio-button-checked-border-color, var(--lr-color-brand))
      )
    );
  }
  /* After every resting and pointer rule, checked ones included, so the invalid edge wins the
     equal-specificity tie on source order in each state. */
  :host(:state(user-invalid)) [part~="button"] {
    border-color: var(--lr-radio-invalid-border-color, var(--lr-form-control-invalid-border-color, var(--lr-color-danger)));
  }
  /* :host(:disabled) covers the same task a fieldset disables the host, before the part token's
     render lands. */
  :host(:disabled) [part~="button"],
  [part~="button"]:where([part~="disabled"]) {
    ${disabledControl}
  }
  @media (forced-colors: active) {
    :host(:where(:not(:disabled)):not(:focus-visible)) [part~="button"]:where(:not([part~="checked"]):not([part~="disabled"])):hover:not(:focus-visible) {
      border-color: Highlight;
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host(:where(:not(:disabled)):not(:focus-visible)) [part~="button"]:where(:not([part~="checked"]):not([part~="disabled"])):active:not(:focus-visible) {
      border-color: Highlight;
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part~="button"][part~="checked"]:where(:not([part~="disabled"])),
    :host(:where(:not(:disabled))) [part~="button"][part~="checked"]:where(:not([part~="disabled"])):is(:hover, :active) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    :host(:where(:not(:disabled)):not(:focus-visible)) [part~="button"][part~="checked"]:where(:not([part~="disabled"])):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    :host(:where(:not(:disabled)):not(:focus-visible)) [part~="button"][part~="checked"]:where(:not([part~="disabled"])):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    :host(:state(user-invalid)) [part~="button"] {
      border-style: dashed;
      border-width: var(--lr-border-width-medium);
      border-color: LinkText;
    }
    /* Disabled segments, checked or not, read in the system's disabled colour, never Highlight; a
       double edge marks the checked one. */
    :host(:disabled) [part~="button"],
    [part~="button"][part~="disabled"] {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
    :host(:disabled) [part~="button"][part~="checked"],
    [part~="button"][part~="checked"][part~="disabled"] {
      background: Canvas;
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;

export const styles: CSSResultGroup = [
  css`
  :host {
    /* Rectangular chrome, so unlike <lr-radio>'s circular indicator this re-points the inherited
       radius knob at the shared control radius, and at a pill when pill is set. One name on both
       tags, so a consumer overriding it needn't know which tag it is. */
    --_lr-radio-radius: var(--lr-form-control-radius);
    display: inline-flex;
    max-inline-size: 100%;
  }
  :host([pill]) {
    --_lr-radio-radius: var(--lr-radius-pill);
  }
`,
  buttonChromeStyles,
];

/** The same chrome scoped to WA's `appearance="button"` mode on `<lr-radio>`. */
export const appearanceStyles: CSSResultGroup = [
  css`
  :host([appearance="button"]) {
    --_lr-radio-radius: var(--lr-form-control-radius);
    display: inline-flex;
    max-inline-size: 100%;
  }
  :host([appearance="button"][pill]) {
    --_lr-radio-radius: var(--lr-radius-pill);
  }
  /* The base sheet sizes a circle-radio label at a fixed type size; in button chrome the label
     follows the size tier like <lr-radio-button>'s, while --lr-radio-label-font-size still wins. */
  :host([appearance="button"]) [part="label"] {
    font-size: var(--lr-radio-label-font-size, var(--lr-form-control-font-size));
  }
`,
  buttonChromeStyles,
];
