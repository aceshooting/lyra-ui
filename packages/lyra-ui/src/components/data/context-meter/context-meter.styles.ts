import { css } from 'lit';
import {
  activeFill,
  focusRingShorthand,
  focusRingShorthandInset,
  hoverFill,
} from '../../../internal/interactive-control.styles.js';

export const styles = css`
  [part='limit'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
  }
  :host {
    display: block;
    inline-size: 100%;
    min-inline-size: 0;
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part='track'],
  [part~='segment'],
  [part='legend-swatch'] {
    --_lr-cm-track-bg: var(--lr-context-meter-track-bg, color-mix(in srgb, var(--lr-color-border) 30%, transparent));
    --_lr-cm-brand: var(--lr-context-meter-tone-brand-bg, var(--lr-color-brand));
    --_lr-cm-success: var(--lr-context-meter-tone-success-bg, var(--lr-color-success));
    --_lr-cm-warning: var(--lr-context-meter-tone-warning-bg, var(--lr-color-warning));
    --_lr-cm-danger: var(--lr-context-meter-tone-danger-bg, var(--lr-color-danger));
  }
  :host([shape='ring']) {
    display: inline-block;
    inline-size: var(--lr-size-8em);
    block-size: var(--lr-size-8em);
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-context-meter-gap, var(--lr-space-xs));
  }
  :host([shape='ring']) [part='base'] {
    inline-size: 100%;
    block-size: 100%;
  }

  [part='label'],
  [part='summary'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    font-family: var(--lr-font);
  }

  [part='summary'] {
    margin-block-end: var(--lr-space-xs);
  }

  /* --- bar variant ------------------------------------------------- */
  [part='track'] {
    position: relative;
    display: flex;
    align-items: stretch;
    overflow: hidden;
    block-size: var(--lr-context-meter-track-size, var(--lr-size-0-5rem));
    border-radius: var(--lr-context-meter-track-radius, calc(var(--lr-radius) * 0.5));
    /* Quiet neutral fill for the unfilled remainder: deliberately lighter than a 'neutral'-tone
       segment (var(--lr-color-border) at full strength below), so counted-but-uncolored data
       stays visually distinct from not counted at all. */
    background: var(--_lr-cm-track-bg);
  }
  /* The unused remainder keeps its size, so bands widened to their floor take the room from the
     other bands. Only the floor of a single band may reach into it. No transition: it would squeeze
     the bands of a meter that gets its first data. */
  [part='track']::after {
    content: '';
    flex: 0 0 min(100% * (1 - var(--_lr-cm-used)), 100% - var(--lr-border-width-thin) * 2);
  }
  [part~='segment'] {
    display: block;
    position: relative;
    /* Shrinks, so the floors below never push the last band out of the track. */
    flex: 0 1 auto;
    /* A near-zero-ratio segment stays visible: twice the seam's width, so its tone shows past the
       seam. All floors together take at most half of the used share, or the floor of one band, so
       many tiny bands neither push a large one out of the track nor claim more than is used. */
    min-inline-size: min(
      var(--lr-border-width-thin) * 2,
      max(50% * var(--_lr-cm-used), var(--lr-border-width-thin) * 2) / var(--_lr-cm-bands)
    );
    block-size: 100%;
    background: var(--lr-color-border);
    transition: flex-basis var(--lr-transition-base);
  }
  /* A hairline seam between adjacent segments, painted in the surface color rather than as real
     gap spacing, so two adjacent same-tone segments (e.g. two 'neutral' entries) read as separate
     quantities instead of one block. It lies over the band's start and so adds no width, and it
     leaves the first hairline of a narrower band to the tone. */
  :where([part~='segment']:not([data-empty])) ~ [part~='segment']:not([data-empty])::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    inline-size: clamp(0px, 100% - var(--lr-border-width-thin), var(--lr-border-width-thin));
    background: var(--lr-context-meter-segment-seam-color, var(--lr-color-surface));
  }

  /* A zero band stands for nothing. */
  [part~='segment'][data-empty] {
    min-inline-size: 0;
  }

  /* --- legend --------------------------------------------------------- */
  /* The key grows a row per consumer-supplied segment and each label grows with translation, so it
     wraps rather than overflows; min-inline-size: 0 on every item shrinks a long label inside its
     own row instead of widening the meter's allocation. Same shape and part names as
     lr-sequence-strip's legend. */
  [part='legend'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-context-meter-legend-gap, var(--lr-space-2xs) var(--lr-space-s));
    margin-block-start: var(--lr-context-meter-legend-margin-block-start, var(--lr-space-xs));
    font-size: var(--lr-context-meter-legend-font-size, var(--lr-font-size-xs));
    color: var(--lr-context-meter-legend-color, var(--lr-color-text-quiet));
  }
  [part~='legend-item'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-context-meter-legend-item-gap, var(--lr-space-2xs));
    min-inline-size: 0;
    padding: var(--lr-context-meter-legend-item-padding, 0);
    border-radius: var(--lr-context-meter-legend-item-radius, 0);
  }
  [part='legend-swatch'] {
    --_lr-cm-swatch: var(--lr-context-meter-legend-swatch-size, var(--lr-size-0-625rem));
    flex: none;
    inline-size: var(--_lr-cm-swatch);
    block-size: var(--_lr-cm-swatch);
    border-radius: var(--lr-context-meter-legend-swatch-radius, var(--lr-radius-xs));
    /* The chip reproduces the option's data colour as [part~='segment'] does -- same tone ladder,
       same inline custom-property escape -- so a swatch can never disagree with its band. */
    background: var(--lr-color-border);
  }
  :is([part~='segment'], [part='legend-swatch'])[data-tone='brand'] {
    background: var(--_lr-cm-brand);
  }
  :is([part~='segment'], [part='legend-swatch'])[data-tone='success'] {
    background: var(--_lr-cm-success);
  }
  :is([part~='segment'], [part='legend-swatch'])[data-tone='warning'] {
    background: var(--_lr-cm-warning);
  }
  :is([part~='segment'], [part='legend-swatch'])[data-tone='danger'] {
    background: var(--_lr-cm-danger);
  }
  :is([part~='segment'], [part='legend-swatch'])[style*='--lr-context-meter-segment-color'] {
    background: var(--lr-context-meter-segment-color);
  }
  [part='legend-label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='legend-value'] {
    color: var(--lr-context-meter-legend-value-color, inherit);
    font-weight: var(--lr-context-meter-legend-value-font-weight, inherit);
  }
  /* --- interactive mode ------------------------------------------------- */
  /* Interactive mode swaps each band and each legend row for a real control, so the reset below only
     undoes the native button chrome -- every colour, size and seam rule above still targets the
     part and applies unchanged. Deliberately no background declaration in the band reset: the fill is
     the tone ladder's, and a reset background would outrank the neutral default. */
  button[part~='segment'] {
    appearance: none;
    padding: 0;
    border: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  /* The band's outline is drawn INSIDE it: the track clips its overflow (that is what rounds the
     bar's ends), so a positive outline-offset would put the focus ring where nothing can paint it.
     Outline rather than a fill change keeps the band's own colour -- which is the datum -- intact. */
  button[part~='segment']:where(:not(:disabled)):where(:hover) {
    outline: var(--lr-border-width-thin) solid var(--lr-color-text-quiet);
    outline-offset: calc(var(--lr-border-width-thin) * -1);
  }
  button[part~='segment']:where(:not(:disabled)):where(:active) {
    outline-color: var(--lr-color-text);
  }
  button[part~='segment']:where(:focus-visible) {
    ${focusRingShorthandInset}
  }
  /* An empty band has no width of its own; give the focused one enough for its ring. */
  button[part~='segment'][data-empty]:focus-visible {
    min-inline-size: calc(var(--lr-focus-ring-width) * 2);
  }
  /* An arc has no box to outline per segment -- every arc shares the ring's bounding box -- so the
     ring reports which arc is involved by dimming it, and keeps the shared outline for the "focus
     is in here" half of the signal. */
  :host([shape='ring'][interactive]) [part~='segment']:where(:not([aria-disabled='true'])) {
    cursor: pointer;
  }
  :host([shape='ring'][interactive]) [part~='segment']:where(:not([aria-disabled='true'])):where(:hover) {
    opacity: 0.8;
  }
  :host([shape='ring'][interactive]) [part~='segment']:where(:not([aria-disabled='true'])):where(:active) {
    opacity: 0.6;
  }
  :host([shape='ring']) [part~='segment']:where(:focus-visible) {
    opacity: 0.8;
    ${focusRingShorthand}
  }
  button[part~='legend-item'] {
    appearance: none;
    padding: var(--lr-context-meter-legend-item-padding, var(--lr-space-2xs));
    border: 0;
    border-radius: var(--lr-context-meter-legend-item-radius, var(--lr-radius-xs));
    background: none;
    font: inherit;
    color: inherit;
    text-align: start;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  /* Selected colour sits before the hover/press rules so those keep winning while pointed at; unset,
     the declaration computes to the inherited colour the control already has. */
  button[part~='legend-item-selected'] {
    color: var(--lr-context-meter-legend-item-selected-color);
  }
  button[part~='legend-item']:where(:not(:disabled)):where(:hover) {
    background: var(--lr-color-brand-quiet);
    color: var(--lr-color-brand-on-quiet);
  }
  button[part~='legend-item']:where(:not(:disabled)):where(:active) {
    background: var(--lr-color-neutral-fill-normal);
    color: var(--lr-color-neutral-on-normal);
  }
  button[part~='legend-item']:where(:focus-visible) {
    ${focusRingShorthand}
  }
  /* A gradient layer, not the background shorthand, so the hover/press shorthands above (which reset
     background-image) cannot erase it and an unset token computes to none. */
  button[part~='legend-item-selected'] {
    --_lr-cm-sel-bg: var(--lr-context-meter-legend-item-selected-bg);
    background-image: linear-gradient(var(--_lr-cm-sel-bg), var(--_lr-cm-sel-bg));
  }
  /* A selected row mixes its pointer feedback from its own selected fill, so the resting layer
     never hides the hover or press change and the row keeps its identity under the pointer. Unset,
     the gradient computes to none and the shared hover and press fills show exactly as before. The
     selected text colour, when set, holds through both, so it keeps its contrast with that fill. */
  button[part~='legend-item-selected']:where(:not(:disabled)):where(:hover) {
    --_lr-cm-sel-hover: ${hoverFill('var(--_lr-cm-sel-bg)')};
    background-image: linear-gradient(var(--_lr-cm-sel-hover), var(--_lr-cm-sel-hover));
    color: var(--lr-context-meter-legend-item-selected-color, var(--lr-color-brand-on-quiet));
  }
  button[part~='legend-item-selected']:where(:not(:disabled)):where(:active) {
    --_lr-cm-sel-active: ${activeFill('var(--_lr-cm-sel-bg)')};
    background-image: linear-gradient(var(--_lr-cm-sel-active), var(--_lr-cm-sel-active));
    color: var(--lr-context-meter-legend-item-selected-color, var(--lr-color-neutral-on-normal));
  }
  /* Selected bands and rows. The state lives in the part NAME because nothing but a pseudo-class
     may follow ::part(), so a consumer cannot select on an attribute here.

     An INSET RING rather than an outline, and deliberately not a specificity contest: the hover,
     active and focus-visible rules above all write the outline shorthand, so an outline here
     would be REPLACED by theirs exactly while the user is pointing at or keyboard-focusing the
     band -- the one moment the filter's on/off state has to stay readable -- and winning the
     specificity contest instead would swallow the focus ring. A separate property composes with
     all three, so a selected, hovered, focused band shows selection AND focus at once. The ring is
     inset for the same reason the hover outline is: the track clips its own overflow. */
  button[part~='segment-selected'],
  button[part~='legend-item-selected'] {
    box-shadow: inset 0 0 0
      var(--lr-context-meter-selected-ring-width, var(--lr-border-width-thick))
      var(--lr-context-meter-selected-ring-color, var(--lr-color-text));
  }
  /* An arc owns no box: an outline or an inset ring traces the whole ring's bounding box, so every
     selected arc would paint the same rectangle and none of them would be identifiable. The one
     cue a single arc can carry is its own stroke, so a selected arc thickens in place. The value
     is in SVG user units against this component's 0 0 100 100 viewBox -- a rem/px length would not
     scale with the ring -- and an unselected arc is the template's own stroke width. */
  :host([shape='ring']) [part~='segment-selected'] {
    stroke-width: var(--lr-context-meter-selected-arc-stroke, 16);
  }

  /* A segment entry marked disabled is non-actionable: it keeps its colour (the band is still
     the datum it always was) but loses every affordance that promises activation. The hover,
     active and focus-visible rules above are gated on :not(:disabled) rather than overridden
     here, because CSS :hover DOES still match a natively disabled button -- only :active and
     :focus-visible stop on their own -- so without that gate a disabled band would keep painting
     a hover outline it can never honour. */
  button[part~='segment']:where(:disabled),
  button[part~='legend-item']:where(:disabled),
  :host([shape='ring']) [part~='segment']:where([aria-disabled='true']) {
    cursor: default;
    opacity: var(--lr-context-meter-disabled-opacity, var(--lr-opacity-disabled));
  }
  /* The segment-empty and legend-item-empty part tokens carry NO default treatment on purpose.
     The state is derived from a zero value rather than declared, so styling it here would restyle
     every existing meter that happens to hold a zero band. It exists so a consumer can express
     its own "nothing in this bucket" treatment through ::part(). */

  /* Keep the ring square and let its summary and legend take their own space. */
  :host([shape='ring']:is([with-legend], [mode='proportion'])) {
    block-size: auto;
  }
  :host([shape='ring']:is([with-legend], [mode='proportion'])) svg[part='base'] {
    inline-size: var(--lr-size-8em);
    block-size: var(--lr-size-8em);
  }

  /* --- ring variant -------------------------------------------------- */
  :host([shape='ring']) svg[part='base'] {
    display: block;
    overflow: visible;
  }
  /* The bar rules above also match the ring's circles. SVG never paints a background or border,
     but both still compute, and a contrast check reads that computed tone-colored background as
     the backdrop of the centre caption, which really sits over the empty hole. */
  :host([shape='ring']) [part='track'],
  :host([shape='ring']) [part~='segment'] {
    background: none;
    border: none;
  }
  :host([shape='ring']) [part='track'] {
    fill: none;
    stroke: var(--_lr-cm-track-bg);
  }
  :host([shape='ring']) [part~='segment'] {
    fill: none;
    stroke: var(--lr-color-border);
    /* Butt caps: round caps on tightly-packed segmented arcs bleed past the exact boundary and
       overlap the next segment's color. */
    stroke-linecap: butt;
    transition:
      stroke-dasharray var(--lr-transition-base),
      stroke-dashoffset var(--lr-transition-base);
  }
  :host([shape='ring']) [part~='segment'][data-tone='brand'] {
    stroke: var(--_lr-cm-brand);
  }
  :host([shape='ring']) [part~='segment'][data-tone='success'] {
    stroke: var(--_lr-cm-success);
  }
  :host([shape='ring']) [part~='segment'][data-tone='warning'] {
    stroke: var(--_lr-cm-warning);
  }
  :host([shape='ring']) [part~='segment'][data-tone='danger'] {
    stroke: var(--_lr-cm-danger);
  }
  :host([shape='ring']) [part~='segment'][style*='--lr-context-meter-segment-color'] {
    stroke: var(--lr-context-meter-segment-color);
  }
  :host([shape='ring']) [part='label'] {
    overflow: hidden;
    /* Re-anchors the em chain for .ring-label below: the unscoped [part='label'] rule further up
       this sheet sets a rem-based font-size for the bar shape's own (non-em-sized) visible label,
       and 'em' on the font-size property is relative to the PARENT's font-size -- so without this,
       .ring-label's own em multiplier would resolve against that unrelated rem value instead of
       against this host's own font-size. */
    font-size: var(--lr-size-1em);
  }
  :host([shape='ring']) .ring-label {
    display: flex;
    align-items: center;
    justify-content: center;
    inline-size: 100%;
    block-size: 100%;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--lr-color-text-quiet);
    /* The ring itself is --lr-size-8em (em-based, so it tracks the host's own font-size), but
       --lr-font-size-2xs is rem-based and would stay pinned to the document root regardless of a
       caller's own font-size on the host -- the same mismatch <lr-gauge>'s linear caption had.
       --lr-font-size-2xs has no em-suffixed sibling token, so this multiplies the existing
       --lr-size-1em token instead of introducing a new value-named one; that catalog's growth is
       frozen. */
    font-size: calc(var(--lr-size-1em) * 0.625);
    line-height: var(--lr-line-height-compact);
    text-align: center;
    text-transform: uppercase;
  }

  @media (forced-colors: active) {
    [part~='segment'][data-tone],
    [part='legend-swatch'][data-tone] {
      forced-color-adjust: none;
      background: CanvasText;
      border: var(--lr-border-width-thin) solid Canvas;
    }
    [part~='segment'][data-tone='success'],
    [part='legend-swatch'][data-tone='success'] {
      border-style: dashed;
    }
    [part~='segment'][data-tone='warning'],
    [part='legend-swatch'][data-tone='warning'] {
      border-style: dotted;
    }
    [part~='segment'][data-tone='danger'],
    [part='legend-swatch'][data-tone='danger'] {
      border-style: double;
    }
    /* The seam separates the bands; side borders would add width. */
    [part='track'] > [part~='segment'] {
      border-inline-width: 0;
    }
    [part='track'] > [part~='segment']::before {
      background: Canvas;
    }
    :host([shape='ring']) [part~='segment'][data-tone] {
      fill: none;
      stroke: CanvasText;
    }
    /* An arc's length IS its dash array, so a bare pattern here would wrap the dashes around the
       whole ring. The component writes each status-toned arc a pattern already cut to its own
       length, followed by one gap for the rest of the circle. */
    :host([shape='ring']) [part~='segment']:is([data-tone='success'], [data-tone='warning'], [data-tone='danger']) {
      stroke-dasharray: var(--_lr-context-meter-forced-dash);
    }
    /* Selection has to survive forced colours too. The bands keep the inset ring because the rule
       at the top of this block opts them out of forced-colour adjustment; a legend row paints the
       system highlight fill and scopes its inset edge to :not(:focus-visible) so the keyboard
       focus ring stays intact. A selected arc restates itself in the system highlight -- its tone
       is already carried by the dash pattern, not by its stroke colour, in this mode. */
    button[part~='segment-selected'] {
      box-shadow: inset 0 0 0 var(--lr-border-width-thick) Highlight;
    }
    /* The band is CanvasText here, so its pointer outline is Canvas, inside the edge of that color. */
    button[part~='segment']:where(:not(:disabled)):is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Canvas;
      outline-offset: calc(-3 * var(--lr-border-width-thin));
    }
    button[part~='segment']:where(:not(:disabled)):active:not(:focus-visible) {
      outline-width: var(--lr-border-width-medium);
      outline-offset: calc(-4 * var(--lr-border-width-thin));
    }
    /* The token's fill is a gradient layer, which forced colors keep and which would hide Highlight. */
    button[part~='legend-item-selected'],
    button[part~='legend-item-selected']:where(:not(:disabled)):is(:hover, :active) {
      background-image: none;
    }
    button[part~='legend-item-selected']:where(:not(:disabled)) {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
    button[part~='legend-item-selected']:where(:not(:disabled)):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    button[part~='legend-item']:where(:not(:disabled):not([part~='legend-item-selected'])):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    button[part~='legend-item']:where(:not(:disabled):not([part~='legend-item-selected'])):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    button[part~='legend-item-selected']:where(:not(:disabled)):hover,
    button[part~='legend-item-selected']:where(:not(:disabled)):active {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
    button[part~='legend-item-selected']:where(:not(:disabled)):hover:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    button[part~='legend-item-selected']:where(:not(:disabled)):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    button[part~='legend-item'] [part='legend-value'] {
      color: inherit;
    }
    button[part~='legend-item-selected']:where(:not(:disabled)) [part='legend-swatch'] {
      background: HighlightText;
      border-color: Highlight;
    }
    button[part~='legend-item']:disabled {
      background-color: Canvas;
      color: GrayText;
      opacity: 1;
    }
    button[part~='legend-item-selected']:disabled {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host([shape='ring']) [part~='segment-selected'][data-tone] {
      stroke: Highlight;
    }
  }

`;
