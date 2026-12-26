import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { formControlFocusHalo, formControlLabelDisplay, formControlLabelTypography, formControlRequiredMarker, formControlSupportingTone, formControlTouchFontFloor } from '../../../internal/form-control.styles.js';
import {
  overlaySurfaceFill,
  overlaySurfaceControlEdge,
} from '../../../internal/overlay-surface.styles.js';

const checkerboard = css`conic-gradient(
      var(
          --lr-color-picker-checker-color,
          var(--_lr-color-picker-checker-color)
        )
        0deg 90deg,
      transparent 90deg 180deg,
      var(
          --lr-color-picker-checker-color,
          var(--_lr-color-picker-checker-color)
        )
        180deg 270deg,
      transparent 270deg 360deg
    )`;

export const styles: CSSResultGroup = [css`
  :host {
    display: inline-block;
    /* Square swatch whose edge IS the shared form-control height, so it reads the one ladder
       (internal/sizes.styles.ts), which matches both spellings per tier -- size="small" and
       size="s" resolve identically, no alias rules. The fallback arm is only reached without the
       ladder sheet. */
    --_lr-color-picker-swatch-size: var(
      --lr-form-control-height,
      var(--lr-size-2-5rem)
    );
    --_lr-color-picker-gap: var(--lr-space-xs);
    --_lr-color-picker-radius: var(--lr-radius);
    --_lr-color-picker-grid-inline-size: var(
      --grid-width,
      var(--lr-size-15rem)
    );
    --_lr-color-picker-grid-block-size: var(--grid-height, var(--lr-size-8rem));
    --_lr-color-picker-grid-handle-size: var(
      --grid-handle-size,
      var(--lr-size-1rem)
    );
    --_lr-color-picker-slider-block-size: var(
      --slider-height,
      var(--lr-size-0-75rem)
    );
    --_lr-color-picker-slider-handle-size: var(
      --slider-handle-size,
      var(--lr-size-1-25rem)
    );
    --_lr-color-picker-palette-swatch-size: var(
      --swatch-size,
      var(--lr-size-1-5rem)
    );
    --_lr-color-picker-checker-color: var(--lr-color-border);
    --_lr-color-picker-checker-size: var(--lr-size-0-5rem);
    /* The sRGB hue wheel's own stops -- algorithm data, not a design decision, but exposed as one
       overridable list for a wide-gamut or perceptually-uniform ramp. Both text directions read
       this list; only the gradient direction differs. */
    --_lr-color-picker-hue-stops: hsl(0 100% 50%), hsl(60 100% 50%),
      hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%),
      hsl(360 100% 50%);
    /* Private first-render fallbacks; live public values are written inline on the color-bearing
       elements, where an authored public value still wins. */
    --_lr-color-picker-swatch-color: transparent;
    --_lr-color-picker-grid-hue: transparent;
    --_lr-color-picker-opacity-gradient: none;
    /* The shared field focus halo (internal/form-control.styles.ts). The PUBLIC name stays
       undeclared -- only this private copy of it is declared -- so a value set on :root or any
       ancestor still reaches the trigger, while the halo itself is painted in one place for every
       field-shaped control in the library. */
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
  }
  /* A start-placed label needs the row: the shrink-to-fit inline box would size the label column
     from the swatch and hint instead of the allocation. */
  :host([label-placement="start"]) {
    display: block;
  }
  [part~="form-control"] {
    display: inline-flex;
    position: relative;
    flex-direction: column;
    gap: var(--lr-color-picker-gap, var(--_lr-color-picker-gap));
  }
  [part~="label"] {
    ${formControlLabelTypography({ color: css`var(--lr-color-text)`, weight: css`inherit` })}
    /* --lr-form-control-label-gap replaces the row gap under the label; unset, the margin is zero. */
    margin-block-end: calc(
      var(--lr-form-control-label-gap, var(--lr-color-picker-gap, var(--_lr-color-picker-gap))) -
        var(--lr-color-picker-gap, var(--_lr-color-picker-gap))
    );
  }
  /* [part]:empty never matches -- the part always holds a literal <slot> child -- so emptiness is
     tracked in JS (hasLabel/hasHint/hasError) and reflected via hidden; otherwise the required
     marker attached to this box renders a stray glyph when label is unset. */
  [part~="label"][hidden] {
    display: none;
  }
  ${formControlLabelDisplay}
  ${formControlRequiredMarker}

  /* The alpha checkerboard every translucent surface sits on. A conic-gradient tile beats four
     stacked linear gradients and needs no extra element. */
  [part~='preview'],
  [part~='swatch'] {
    background-color: var(--lr-color-surface);
    background-image: ${checkerboard};
    background-size: var(
        --lr-color-picker-checker-size,
        var(--_lr-color-picker-checker-size)
      )
      var(--lr-color-picker-checker-size, var(--_lr-color-picker-checker-size));
  }

  /* Forced-colors substitution would flatten every hue, alpha value and palette entry into system
     colors. forced-color-adjust INHERITS, so the opt-out sits on the color-bearing ELEMENTS, not
     the pseudo-elements painting them: a ::before-only opt-out left the slider element itself
     answering auto and its own background and alpha checkerboard rewritten anyway. Limited to the
     surfaces that ARE the data -- the panel, text field, action buttons, focus outlines, disabled
     chrome and the trigger's own border, focus ring and disabled treatment keep the UA default,
     only its two swatch-painting pseudo-elements being the value. */
  [part~="grid"],
  [part~="preview"],
  [part~="swatch"],
  [part~="hue-slider"],
  [part~="opacity-slider"],
  [part~="slider-handle"],
  [part~="trigger"]::before,
  [part~="trigger"]::after {
    forced-color-adjust: none;
  }

  [part~="trigger-container"] {
    display: flex;
    align-items: center;
  }
  [part~="trigger"] {
    position: relative;
    ${iconHitTarget}
    inline-size: max(
      var(--lr-color-picker-swatch-size, var(--_lr-color-picker-swatch-size)),
      var(--lr-icon-button-size)
    );
    block-size: max(
      var(--lr-color-picker-swatch-size, var(--_lr-color-picker-swatch-size)),
      var(--lr-icon-button-size)
    );
    padding: 0;
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(
      --lr-color-picker-radius,
      var(--_lr-color-picker-radius)
    );
    background: transparent;
    cursor: pointer;
    /* Hover/active below only repaint border-color, so that is all this needs; without it this
       swatch's edge snaps while lr-button/lr-icon-button ease. */
    transition: border-color var(--lr-transition-fast);
  }
  [part~="trigger"]::before {
    content: "";
    position: absolute;
    inset-inline-start: 50%;
    inset-block-start: 50%;
    box-sizing: border-box;
    inline-size: var(
      --lr-color-picker-swatch-size,
      var(--_lr-color-picker-swatch-size)
    );
    block-size: var(
      --lr-color-picker-swatch-size,
      var(--_lr-color-picker-swatch-size)
    );
    border: var(--lr-border-width-thin) solid
      var(--lr-color-picker-border-color, var(--lr-color-border));
    border-radius: var(
      --lr-color-picker-radius,
      var(--_lr-color-picker-radius)
    );
    background-color: var(--lr-color-surface);
    background-image: ${checkerboard};
    background-size: var(
        --lr-color-picker-checker-size,
        var(--_lr-color-picker-checker-size)
      )
      var(--lr-color-picker-checker-size, var(--_lr-color-picker-checker-size));
    transform: translate(-50%, -50%);
    pointer-events: none;
    /* Hover/active below only repaint border-color, so that is all this needs; without it this
       pseudo-element's edge snaps while lr-button/lr-icon-button ease. */
    transition: border-color var(--lr-transition-fast);
  }
  [part~="trigger"]::after {
    content: "";
    position: absolute;
    inset-inline-start: 50%;
    inset-block-start: 50%;
    inline-size: calc(
      var(--lr-color-picker-swatch-size, var(--_lr-color-picker-swatch-size)) -
        var(--lr-border-width-thin) - var(--lr-border-width-thin)
    );
    block-size: calc(
      var(--lr-color-picker-swatch-size, var(--_lr-color-picker-swatch-size)) -
        var(--lr-border-width-thin) - var(--lr-border-width-thin)
    );
    border-radius: var(
      --lr-color-picker-radius,
      var(--_lr-color-picker-radius)
    );
    background-color: var(
      --lr-color-picker-swatch-color,
      var(--_lr-color-picker-swatch-color)
    );
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  :host(:dir(rtl)) [part~="trigger"]::before,
  :host(:dir(rtl)) [part~="trigger"]::after {
    transform: translate(50%, -50%);
  }
  [part~="preview"]::after,
  [part~="swatch"]::after {
    content: "";
    display: block;
    block-size: 100%;
    inline-size: 100%;
    border-radius: inherit;
    background-color: var(
      --lr-color-picker-swatch-color,
      var(--_lr-color-picker-swatch-color)
    );
  }
  :host(:not(:disabled):not([readonly])) [part~="trigger"]:where(:hover),
  :host(:not(:disabled):not([readonly])) [part~="trigger"]:where(:hover)::before {
    border-color: var(
      --lr-color-picker-hover-border-color,
      var(--lr-color-brand)
    );
  }
  /* Pressed deepens the same edge rather than tinting the box: its pseudo-element paints the
     selected colour, so mixing the fill would misreport the value the swatch exists to show. */
  :host(:not(:disabled):not([readonly])) [part~="trigger"]:where(:active),
  :host(:not(:disabled):not([readonly])) [part~="trigger"]:where(:active)::before {
    border-color: ${activeFill('var(--lr-color-picker-hover-border-color, var(--lr-color-brand))')};
  }
  [part~="trigger"]:where(:focus-visible) {
    ${focusRing}
  }
  /* The opt-in focus halo, on :focus rather than :focus-visible: the outline above is the
     accessibility answer to keyboard focus and stays unchanged, while a halo a consumer
     deliberately configured should read on a pointer focus too. Unset it resolves to none, so
     this rule paints nothing by default. */
  [part~="trigger"]:where(:focus) {
    ${formControlFocusHalo}
  }

  [part~="panel"] {
    /* Absolute from the start, not only once JS positions it on open, so the closed panel
       occupies no box in normal flow; hoist switches place() to fixed. Physical top/left, not
       logical insets: place() writes style.left/style.top, and under RTL inset-inline-start
       resolves to physical right -- right:0 and left:Npx both active, so over-constraint discards
       the JS value and pins the panel to the viewport edge. */
    position: absolute;
    top: 0;
    /* policy-allow(physical-css): must stay the physical property positioner.ts's place()
       overwrites via style.left; see above. */
    left: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-popover));
    display: flex;
    flex-direction: column;
    gap: var(--lr-color-picker-gap, var(--_lr-color-picker-gap));
    padding: var(--lr-color-picker-padding, var(--lr-space-s));
    /* Fill and edge from the shared overlay-surface family
       (internal/overlay-surface.styles.ts). The radius arm stays this component's own hook, with
       the family only as its middle fallback, so a component-scoped override still wins. */
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)));
    ${overlaySurfaceFill}
    ${overlaySurfaceControlEdge}
    border-radius: var(
      --lr-color-picker-radius,
      var(--lr-overlay-radius, var(--_lr-color-picker-radius))
    );
    /* Anchored overlay: a positioner-placed picker panel floating over page content. Content-box
       sizing keeps the inner area equal to the grid-width token across card and plain frames. */
    box-sizing: content-box;
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    inline-size: var(
      --lr-color-picker-grid-inline-size,
      var(--_lr-color-picker-grid-inline-size)
    );
    max-inline-size: var(--lr-positioner-available-inline-size, none);
    max-block-size: var(--lr-positioner-available-block-size, none);
    overflow: auto;
  }
  /* Every size token inside the panel (handles, preview, swatches) names the area inside the
     element's own edge, like the grid-width token above. */
  [part~="panel"] *,
  [part~="panel"] ::before,
  [part~="panel"] ::after {
    box-sizing: content-box;
  }
  [part~="panel"][hidden] {
    display: none;
  }
  :host([inline]) [part~="panel"] {
    position: static;
    inset: auto;
    box-shadow: none;
  }
  /* An inline frame='plain' panel dissolves into whatever frames it (a popover, a card, a drawer),
     so only one frame is drawn. It still reads --lr-color-picker-padding, with its own 0 fallback.
     The popup panel floats over page content and keeps its overlay frame. */
  :host([inline][frame='plain']) [part~="panel"] {
    padding: var(--lr-color-picker-padding, 0);
    background: transparent;
    border: none;
  }
  :host([inline]) .glass-scroll-layer { display: none; }
  :host(:not([inline])) .glass-scroll-layer {
    margin-block-end: calc(-1 * var(--lr-color-picker-gap, var(--_lr-color-picker-gap)));
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--lr-color-picker-gap, var(--_lr-color-picker-gap));
  }
  .sliders {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--lr-color-picker-gap, var(--_lr-color-picker-gap));
    min-inline-size: 0;
  }

  [part~="grid"] {
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: var(
      --lr-color-picker-grid-block-size,
      var(--_lr-color-picker-grid-block-size)
    );
    border-radius: var(
      --lr-color-picker-radius,
      var(--_lr-color-picker-radius)
    );
    cursor: crosshair;
    touch-action: none;
    background-color: var(
      --lr-color-picker-grid-hue,
      var(--_lr-color-picker-grid-hue)
    );
    /* Saturation/value square: white-to-transparent across the inline axis over
       transparent-to-shade down the block axis. Both endpoints are the achromatic extremes the
       model requires, in hsl() so no raw hex literal. */
    background-image: linear-gradient(to bottom, transparent, hsl(0 0% 0%)),
      linear-gradient(to right, hsl(0 0% 100%), transparent);
  }
  :host(:dir(rtl)) [part~="grid"] {
    background-image: linear-gradient(to bottom, transparent, hsl(0 0% 0%)),
      linear-gradient(to left, hsl(0 0% 100%), transparent);
  }
  [part~="grid-handle"] {
    position: absolute;
    inline-size: var(
      --lr-color-picker-grid-handle-size,
      var(--_lr-color-picker-grid-handle-size)
    );
    block-size: var(
      --lr-color-picker-grid-handle-size,
      var(--_lr-color-picker-grid-handle-size)
    );
    border: var(--lr-border-width-medium) solid var(--lr-color-surface);
    border-radius: 50%;
    /* Resting chrome, not an overlay: a knob on the grid it edits, inside a panel that is itself
       the anchored overlay -- it stays a step below its own container. The thin border-toned ring
       keeps the surface-colored circular edge legible when the handle sits at the light top edge. */
    box-shadow: 0 0 0 var(--lr-border-width-thin) var(--lr-color-border),
      var(--lr-shadow-s);
    transform: translate(-50%, -50%);
    cursor: grab;
    /* Hover/active below only repaint border-color, so that is all this needs; without it this
       knob's edge snaps while lr-button/lr-icon-button ease. */
    transition: border-color var(--lr-transition-fast);
  }
  :host(:dir(rtl)) [part~="grid-handle"] {
    transform: translate(50%, -50%);
  }

  /* The slider element is the pointer target, floored at 24px (WCAG 2.5.8); the visible ramp is
     the thinner --lr-color-picker-slider-block-size bar ::before draws inside it. Growing the bar
     would look like progress bars; shrinking the target leaves a 12px-tall touch target. */
  [part~="slider"] {
    position: relative;
    block-size: var(--lr-size-1-5rem);
    cursor: pointer;
    touch-action: pan-y;
    /* No outline is drawn at rest, so the transparent colour only gives the hover edge a start. */
    outline-color: transparent;
    transition: outline-color var(--lr-transition-fast);
  }
  [part~="slider"]::before {
    content: "";
    position: absolute;
    inset-inline: 0;
    inset-block-start: 50%;
    block-size: var(
      --lr-color-picker-slider-block-size,
      var(--_lr-color-picker-slider-block-size)
    );
    border-radius: var(--lr-radius-pill);
    transform: translateY(-50%);
    transition: box-shadow var(--lr-transition-fast);
  }
  :host(:not(:disabled):not([readonly])) [part~="slider"]:where(:hover)::before {
    box-shadow: 0 0 0 var(--lr-border-width-thin)
      var(--lr-color-picker-hover-border-color, var(--lr-color-brand));
  }
  :host(:not(:disabled):not([readonly])) [part~="slider"]:where(:hover) {
    outline: var(--lr-border-width-thin) solid
      var(--lr-color-picker-hover-border-color, var(--lr-color-brand));
  }
  :host(:not(:disabled):not([readonly])) [part~="slider"]:where(:active)::before {
    box-shadow: 0 0 0 var(--lr-border-width-medium)
      ${activeFill('var(--lr-color-picker-hover-border-color, var(--lr-color-brand))')};
  }
  :host(:not(:disabled):not([readonly])) [part~="slider"]:where(:active) {
    outline: var(--lr-border-width-medium) solid
      ${activeFill('var(--lr-color-picker-hover-border-color, var(--lr-color-brand))')};
  }
  [part~="hue-slider"]::before {
    background-image: linear-gradient(
      to right,
      var(--lr-color-picker-hue-stops, var(--_lr-color-picker-hue-stops))
    );
  }
  :host(:dir(rtl)) [part~="hue-slider"]::before {
    background-image: linear-gradient(
      to left,
      var(--lr-color-picker-hue-stops, var(--_lr-color-picker-hue-stops))
    );
  }
  [part~="opacity-slider"]::before {
    background-image: var(
        --lr-color-picker-opacity-gradient,
        var(--_lr-color-picker-opacity-gradient)
      ),
      ${checkerboard};
    background-size: auto,
      var(--lr-color-picker-checker-size, var(--_lr-color-picker-checker-size))
        var(
          --lr-color-picker-checker-size,
          var(--_lr-color-picker-checker-size)
        );
    background-color: var(--lr-color-surface);
  }
  [part~="slider-handle"] {
    position: absolute;
    inset-block-start: 50%;
    inline-size: var(
      --lr-color-picker-slider-handle-size,
      var(--_lr-color-picker-slider-handle-size)
    );
    block-size: var(
      --lr-color-picker-slider-handle-size,
      var(--_lr-color-picker-slider-handle-size)
    );
    border: var(--lr-border-width-medium) solid var(--lr-color-surface);
    border-radius: 50%;
    /* Resting chrome, same tier as the grid handle above: a knob on a track, not a floating panel. */
    box-shadow: 0 0 0 var(--lr-border-width-thin) var(--lr-color-border),
      var(--lr-shadow-s);
    background-color: var(
      --lr-color-picker-swatch-color,
      var(--_lr-color-picker-swatch-color)
    );
    transform: translate(-50%, -50%);
    cursor: grab;
    /* Hover/active below only repaint border-color, so that is all this needs; without it this
       knob's edge snaps while lr-button/lr-icon-button ease. */
    transition: border-color var(--lr-transition-fast);
  }
  :host(:dir(rtl)) [part~="slider-handle"] {
    transform: translate(50%, -50%);
  }
  :host(:not(:disabled):not([readonly])) [part~="grid-handle"]:where(:hover),
  :host(:not(:disabled):not([readonly])) [part~="slider-handle"]:where(:hover) {
    border-color: var(
      --lr-color-picker-hover-border-color,
      var(--lr-color-brand)
    );
  }
  /* A knob's pressed state is the grab: the ring deepens and the cursor closes, the whole
     feedback before the value moves. Its fill is the live colour, so it stays untouched, as with
     the trigger. */
  :host(:not(:disabled):not([readonly])) [part~="grid-handle"]:where(:active),
  :host(:not(:disabled):not([readonly])) [part~="slider-handle"]:where(:active) {
    border-color: ${activeFill('var(--lr-color-picker-hover-border-color, var(--lr-color-brand))')};
    cursor: grabbing;
  }
  [part~="grid-handle"]:where(:focus-visible),
  [part~="slider-handle"]:where(:focus-visible) {
    ${focusRing}
  }

  [part~="preview"] {
    flex: 0 0 auto;
    inline-size: var(
      --lr-color-picker-palette-swatch-size,
      var(--_lr-color-picker-palette-swatch-size)
    );
    block-size: var(
      --lr-color-picker-palette-swatch-size,
      var(--_lr-color-picker-palette-swatch-size)
    );
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: 50%;
  }

  [part~="input"] {
    flex: 1 1 0%;
    inline-size: 0;
    min-inline-size: 0;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(
      --lr-color-picker-radius,
      var(--_lr-color-picker-radius)
    );
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
    /* Hover below only repaints border-color, so that is all this needs; without it this field's
       edge snaps while lr-button/lr-icon-button ease. */
    transition: border-color var(--lr-transition-fast);
  }
  /* no-pressed-state: pressing a text field places a caret rather than activating a target, and
     the engaged state is already drawn by :focus-visible below. Native text inputs have no
     pressed treatment either. */
  :host(:not(:disabled):not([readonly])) [part~="input"]:where(:hover) {
    border-color: var(
      --lr-color-picker-hover-border-color,
      var(--lr-color-brand)
    );
  }
  /* A rejected (unparseable) entry stays in the field and keeps this edge, hovered or not, until
     the next valid commit, an edit or Escape. */
  :host(:not(:disabled):not([readonly])) [part~="input"][data-rejected] {
    border-color: var(
      --lr-color-picker-invalid-border-color,
      var(--lr-form-control-invalid-border-color, var(--lr-color-danger))
    );
  }
  [part~="input"]:where(:focus-visible) {
    ${focusRing}
  }

  [part~="format-button"],
  [part~="eyedropper-button"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(
      --lr-color-picker-radius,
      var(--_lr-color-picker-radius)
    );
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-xs);
    cursor: pointer;
    /* Hover below repaints border-color, and active also fills a background, so both channels
       need to ease; without this these buttons' paint snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  /* The eyedropper is icon-only (its label is visually hidden), so it alone takes the shared
     centring; the format button keeps its text line box. */
  [part~="eyedropper-button"] {
    ${iconCentring}
  }
  :host(:not(:disabled):not([readonly])) [part~="format-button"]:where(:hover),
  :host(:not(:disabled):not([readonly])) [part~="eyedropper-button"]:where(:hover) {
    border-color: var(
      --lr-color-picker-hover-border-color,
      var(--lr-color-brand)
    );
  }
  /* These two carry their own surface fill, unlike the swatches, so pressed is the shared
     background mix: the button sinks toward the text colour over the deeper edge, the same
     direction in light and dark. */
  :host(:not(:disabled):not([readonly])) [part~="format-button"]:where(:active),
  :host(:not(:disabled):not([readonly])) [part~="eyedropper-button"]:where(:active) {
    border-color: ${activeFill('var(--lr-color-picker-hover-border-color, var(--lr-color-brand))')};
    background: ${activeFill('var(--lr-color-surface)')};
  }
  [part~="format-button"]:where(:focus-visible),
  [part~="eyedropper-button"]:where(:focus-visible) {
    ${focusRing}
  }

  [part~="swatches"] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-color-picker-gap, var(--_lr-color-picker-gap));
    max-inline-size: 100%;
  }
  [part~="swatch"] {
    position: relative;
    inline-size: var(
      --lr-color-picker-palette-swatch-size,
      var(--_lr-color-picker-palette-swatch-size)
    );
    block-size: var(
      --lr-color-picker-palette-swatch-size,
      var(--_lr-color-picker-palette-swatch-size)
    );
    padding: 0;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: 50%;
    cursor: pointer;
    /* Hover/active below only repaint border-color, so that is all this needs; without it this
       swatch's edge snaps while lr-button/lr-icon-button ease. */
    transition: border-color var(--lr-transition-fast);
  }
  :host(:not([readonly])) [part~="swatch"]:not([part~="swatch-selected"]):where(:not(:disabled)):where(:hover) {
    border-color: var(
      --lr-color-picker-hover-border-color,
      var(--lr-color-brand)
    );
  }
  /* Edge only, again: ::after paints the palette entry's own colour over this box. */
  :host(:not([readonly])) [part~="swatch"]:not([part~="swatch-selected"]):where(:not(:disabled)):where(:active) {
    border-color: ${activeFill('var(--lr-color-picker-hover-border-color, var(--lr-color-brand))')};
  }
  [part~="swatch"]:where(:focus-visible) {
    ${focusRing}
  }
  /* A swatch entry declaring its own disabled is non-actionable: it keeps its own painted colour
     (still the datum it always was) but loses every affordance that promises activation -- gated
     above rather than overridden here, because CSS :hover still matches a natively disabled
     button. Distinct from :host(:disabled) below, which dims the WHOLE control via host opacity;
     this dims only the one swatch. */
  [part~="swatch"]:disabled {
    cursor: not-allowed;
    opacity: var(--lr-color-picker-swatch-disabled-opacity, var(--lr-opacity-disabled));
  }
  /* Ring AND check mark, so selection never rides on colour alone. Encoded in the part name -- an
     attribute selector after ::part() never matches -- so consumers can restyle it. */
  [part~="swatch-selected"] {
    border-color: var(--lr-color-picker-selected-border-color, var(--lr-color-brand));
    border-width: var(--lr-border-width-medium);
  }
  [part~="swatch-check"] {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--lr-color-picker-selected-check-color, var(--lr-color-surface));
    font-size: var(--lr-font-size-m);
    filter: drop-shadow(0 0 var(--lr-size-2px) var(--lr-color-shadow));
    pointer-events: none;
    z-index: var(--lr-layer-content);
  }
  [part~="swatch-check"] svg {
    inline-size: var(--lr-size-1em);
    block-size: var(--lr-size-1em);
  }

  :host([readonly]) [part~="trigger"],
  :host([readonly]) [part~="grid"],
  :host([readonly]) [part~="grid-handle"],
  :host([readonly]) [part~="slider"],
  :host([readonly]) [part~="slider-handle"],
  :host([readonly]) [part~="swatch"],
  :host([readonly]) [part~="format-button"],
  :host([readonly]) [part~="eyedropper-button"] {
    cursor: default;
  }

  :host(:disabled) {
    ${disabledControl}
  }
  :host(:disabled) [part~="trigger"],
  :host(:disabled) [part~="grid"],
  :host(:disabled) [part~="grid-handle"],
  :host(:disabled) [part~="slider"],
  :host(:disabled) [part~="slider-handle"],
  :host(:disabled) [part~="input"],
  :host(:disabled) [part~="swatch"],
  :host(:disabled) [part~="format-button"],
  :host(:disabled) [part~="eyedropper-button"] {
    cursor: not-allowed;
  }

  ${formControlSupportingTone}
  [part="hint"][hidden] {
    display: none;
  }
  [part="error"][hidden] {
    display: none;
  }
  [part~="form-control"],
  [part~="form-control-label"],
  [part="hint"],
  [part="error"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }

  ${forcedColorsPart(':host(:not(:disabled):not([readonly])) [part~="trigger"]:hover:not(:focus-visible)')}
  @media (forced-colors: active) {
    :host(:not(:disabled):not([readonly])) [part~="trigger"]:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: 0;
    }
    :host(:not(:disabled):not([readonly])) [part~="trigger"]:hover:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: 0;
    }
  }
  @media (hover: none), (pointer: coarse) {
    [part~="slider"] {
      block-size: max(var(--lr-size-1-5rem), var(--_lr-touch-target-min));
    }
    [part~="input"] {
      min-block-size: var(--_lr-touch-target-min);
    }
    [part~="swatch"] {
      inline-size: var(
        --lr-color-picker-palette-swatch-size,
        var(--swatch-size, var(--_lr-touch-target-min))
      );
      block-size: var(
        --lr-color-picker-palette-swatch-size,
        var(--swatch-size, var(--_lr-touch-target-min))
      );
    }
    [part~="grid-handle"]::after,
    [part~="slider-handle"]::after {
      content: "";
      position: absolute;
      inset-block-start: 50%;
      inset-inline-start: 50%;
      inline-size: var(--_lr-touch-target-min);
      block-size: var(--_lr-touch-target-min);
      transform: translate(-50%, -50%);
      border-radius: 50%;
    }
    :host(:dir(rtl)) [part~="grid-handle"]::after,
    :host(:dir(rtl)) [part~="slider-handle"]::after {
      transform: translate(50%, -50%);
    }
  }
  ${formControlTouchFontFloor(css`[part~="input"]`, css`var(--lr-font-size-sm)`)}
  ${formControlLabelPlacement}
`, glassScrollLayerStyles, glassIndependentRootStyles, ...glassSurfaceSheet];
