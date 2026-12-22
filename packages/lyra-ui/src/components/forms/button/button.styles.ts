import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { glassChromaticForeground } from '../../../internal/glass-surface.styles.js';
import { activeFill, activeFillDoubled, disabledControl, focusRing, hoverFill, hoverFillDoubled, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';

export const styles = css`
  :host {
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 100%;
    /* The native button follows a host width, which is meaningful on the public component; the
       variable opts out for compact inline compositions. */
    --_lr-button-width: 100%;
    /* The size scale comes from the shared form-control ladder (internal/sizes.styles.ts, loaded
       ahead of this sheet by button.class.ts), so a button shares each same-tier control's
       minimum-height floor instead of maintaining a second list. Content and nested action floors
       can still make a composed control taller. The per-tier names survive as override points. */
    --_lr-button-size-2xs: var(--lr-form-control-height-2xs);
    --_lr-button-size-xs: var(--lr-form-control-height-xs);
    --_lr-button-size-s: var(--lr-form-control-height-s);
    --_lr-button-size-m: var(--lr-form-control-height-m);
    --_lr-button-size-l: var(--lr-form-control-height-l);
    --_lr-button-size-xl: var(--lr-form-control-height-xl);
    /* Geometry knobs pointed at the ladder's active-tier value. No per-tier rule declares a CSS
       property on [part~='base'], so a consumer can retune a tier without a ::part(base) rule. The
       ladder matches both tier spellings, so size="small" is size="s" for free. */
    --_lr-button-padding-block: var(--lr-form-control-padding-block);
    --_lr-button-padding-inline: var(--lr-form-control-padding-inline);
    --_lr-button-font-size: var(--lr-form-control-font-size);
    --_lr-button-min-height: var(--lr-button-size-m, var(--_lr-button-size-m));
    --_lr-button-gap: var(--lr-form-control-gap);
    --_lr-button-radius: var(--lr-radius-button);
    /* Relative to the button's own font-size, so the with-caret chevron tracks every tier without a
       per-tier rule -- as lr-attachment-trigger's expand-icon does. */
    --_lr-button-caret-size: var(--lr-size-0-75em);
    /* internal/variants.styles.ts re-points the nine colour slots below at the active variant's
       row, so no :host([variant='...']) block is needed -- there were five before 8.0.0. "filled"
       reads the QUIET tier, "accent" the LOUD one; they used to share one loud token per chromatic
       variant (identical rendering) while neutral's "filled" was the page surface, i.e. no fill. */
    --_lr-button-glass-accent: color-mix(in srgb, var(--lr-color-fill-loud), var(--lr-color-text) var(--_lr-glass-foreground-weight));
    --_lr-button-accent: var(--_lr-button-glass-chromatic, var(--_lr-button-glass-accent, var(--lr-color-fill-loud)));
    --_lr-button-fill: var(--lr-color-fill-quiet);
    --_lr-button-on-fill: var(--lr-color-on-quiet);
    --_lr-button-border: var(--lr-color-border-normal);
    --_lr-button-outlined-border: var(--lr-color-border-strong);
    /* Transparent by default (byte-identical to the old hardcoded background: transparent); set it
       to tint an outlined button without a ::part(base) rule. Like --lr-button-quiet-*,
       deliberately NOT swapped per variant: an outlined fill is a surface decision, not a semantic
       tone. */
    --_lr-button-outlined-fill: transparent;
    --_lr-button-quiet-border: var(--lr-color-border);
    --_lr-button-quiet-text: var(--lr-color-text-quiet);
    --_lr-button-accent-fill: var(--lr-color-fill-loud);
    --_lr-button-accent-on-fill: var(--lr-color-on-loud);
    /* What colour/border-colour THIS appearance is actually painting at rest, mirrored into a
       private var exactly the way --_lr-button-hover-base tracks the resting fill below. The
       shared hover rule reads these as its text/border fallback. Quiet and chromatic plain text
       have private contrast mixes; other tiers retain their resting foreground. This bare
       default covers "filled" (which
       overrides neither) and a host whose appearance attribute was removed by hand. */
    --_lr-button-resolved-color: var(--lr-button-on-fill, var(--_lr-button-on-fill));
    --_lr-button-resolved-border: var(--lr-button-border, var(--_lr-button-border));
    /* Hover/press is a colour MIX, not the pre-8.0.0 filter: brightness(): a filter multiplies
       every channel, so it moved dark and light fills only by luck, no-op'd on pure white or black,
       and dimmed the label and icons with the box. Mixing toward --lr-color-mix-partner (which
       follows the text colour) always moves the way the surface needs. --lr-button-hover-base is
       what both mixes move AWAY from -- the fill the active appearance paints. The chrome-less
       tiers (outlined, plain, quiet, link) paint none, so they mix from the page surface; quiet's
       hover used to BE var(--lr-color-surface), i.e. no hover at all. Tint
       --lr-button-outlined-fill and point this at the same colour. */
    --_lr-button-hover-base: var(--lr-color-surface);
  }
  /* Each painted tier names its own fill as the mix base, so retuning --lr-button-fill or
     --lr-button-accent-fill retunes that tier's hover and press with it. */
  :host([appearance="filled"]),
  :host([appearance="filled-outlined"]) {
    --_lr-button-hover-base: var(--lr-button-fill, var(--_lr-button-fill));
  }
  :host([appearance="accent"]) {
    --_lr-button-hover-base: var(
      --lr-button-accent-fill,
      var(--_lr-button-accent-fill)
    );
    --_lr-button-resolved-color: var(
      --lr-button-accent-on-fill,
      var(--_lr-button-accent-on-fill)
    );
    --_lr-button-resolved-border: var(
      --lr-button-accent-fill,
      var(--_lr-button-accent-fill)
    );
  }
  /* Shoelace's boolean outline surface is an additive alias. It never rewrites appearance, so
     removing it restores the exact Lyra treatment the author selected. */
  :host([outline]) {
    --_lr-button-hover-base: var(--lr-color-surface);
  }
  /* "outlined" and boolean "outline" paint identically, so they share one resolved-colour/border
     override; both must stay ordered exactly where their own [part~='base'] chrome rules fall
     below (after "accent", before "filled-outlined") so a host that improbably matches more than
     one of these attributes at once resolves the same tie the chrome rules themselves resolve. */
  :host([appearance="outlined"]),
  :host([outline]) {
    --_lr-button-resolved-color: var(--lr-button-accent, var(--_lr-button-accent));
    --_lr-button-resolved-border: var(
      --lr-button-outlined-border,
      var(--_lr-button-outlined-border)
    );
  }
  :host([appearance="filled-outlined"]) {
    --_lr-button-resolved-border: var(
      --lr-button-outlined-border,
      var(--_lr-button-outlined-border)
    );
  }
  :host([appearance="plain"]) {
    --_lr-button-resolved-color: var(--lr-button-accent, var(--_lr-button-accent));
    --_lr-button-resolved-border: transparent;
  }
  /* Quiet and chromatic plain text move toward body text faster than their pointer fill,
     preserving contrast. Neutral plain already uses body text. */
  :host([appearance="quiet"]),
  :host([appearance="plain"][variant="brand"]),
  :host([appearance="plain"][variant="primary"]),
  :host([appearance="plain"][variant="success"]),
  :host([appearance="plain"][variant="warning"]),
  :host([appearance="plain"][variant="danger"]) {
    --_lr-button-hover-color: ${hoverFillDoubled('var(--_lr-button-resolved-color)')};
    --_lr-button-active-color: ${activeFillDoubled('var(--_lr-button-resolved-color)')};
  }
  :host([appearance="quiet"]) {
    --_lr-button-resolved-color: var(
      --lr-button-quiet-color,
      var(--_lr-button-quiet-text)
    );
    --_lr-button-resolved-border: var(
      --lr-button-quiet-border,
      var(--_lr-button-quiet-border)
    );
  }
  /* The four chromatic variants use their loud fill as
     the chrome-less foreground -- brand text on the surface IS the brand colour. Neutral's loud
     fill is a mid grey built for LIGHT text; as dark-on-surface text it washes out every plain,
     outlined and link button and collapses the plain/quiet gap, so neutral keeps the body text
     colour. The negated selector covers neutral, aliases, and any unset or unrecognized variant. */
  :host(:not([variant="brand"]):not([variant="primary"]):not([variant="success"]):not([variant="warning"]):not([variant="danger"])) {
    --_lr-button-accent: var(--lr-color-text);
  }
  /* Fully rounded ends. Retuning the private radius default rather than declaring border-radius on
     [part~='base'] keeps one corner-radius declaration, lets an inherited or public radius win, and
     leaves appearance="link"'s literal border-radius: 0 intact -- a pill inline link is the
     button-shaped box that appearance exists to avoid. */
  :host([pill]) {
    --_lr-button-radius: var(--lr-radius-pill);
  }
  :host([circle]) {
    --_lr-button-radius: var(--lr-radius-pill);
  }
  [part~="base"] {
    display: inline-flex;
    position: relative;
    box-sizing: border-box;
    inline-size: var(--lr-button-width, var(--_lr-button-width));
    /* Opt-in floor (equal-width Cancel/Save pairs); unset it stays 0, as before. */
    min-inline-size: var(--lr-button-min-inline-size, 0);
    max-inline-size: 100%;
    /* --lr-button-height is deliberately UNDECLARED on :host, so both var()s below take their
       fallback arm: a floor at the tier's --lr-button-min-height and an auto height. Setting it
       floors and caps the button. A declared "auto" would break that -- it is a defined value, so
       the fallback never fires and every tier's floor becomes dead code (the trap select.styles.ts
       documents). */
    min-block-size: var(
      --lr-button-height,
      var(--lr-button-min-height, var(--_lr-button-min-height))
    );
    block-size: var(--lr-button-height, auto);
    align-items: center;
    justify-content: var(--lr-button-justify, center);
    gap: var(--lr-button-gap, var(--_lr-button-gap));
    padding-inline: var(
      --lr-button-padding-inline,
      var(--_lr-button-padding-inline)
    );
    padding-block: var(
      --lr-button-padding-block,
      var(--_lr-button-padding-block)
    );
    border-radius: var(--lr-button-radius, var(--_lr-button-radius));
    border: var(--lr-button-border-width, var(--lr-border-width-thin)) solid
      var(--lr-button-accent-fill, var(--_lr-button-accent-fill));
    background: var(--lr-button-accent-fill, var(--_lr-button-accent-fill));
    color: var(--lr-button-accent-on-fill, var(--_lr-button-accent-on-fill));
    font: inherit;
    font-family: var(--lr-button-font-family, inherit);
    font-weight: var(--lr-button-font-weight, var(--lr-font-weight-semibold));
    /* After the "font" shorthand, which would otherwise reset font-size back to the inherited one. */
    font-size: var(--lr-button-font-size, var(--_lr-button-font-size));
    line-height: var(--lr-button-line-height, inherit);
    /* In href mode the root is an <a>, which the UA stylesheet underlines while a native <button>
       is not, so every non-link appearance rendered an underline only as a link. appearance="link"
       re-declares its own underline further down. */
    text-decoration: none;
    cursor: pointer;
    /* Undeclared by default (byte-identical to today's absent box-shadow); set it for an elevated
       button without a ::part(base) rule. */
    box-shadow: var(--lr-button-shadow, none);
  }
  :host([appearance="filled"]) [part~="base"] {
    background: var(--lr-button-fill, var(--_lr-button-fill));
    color: var(--lr-button-on-fill, var(--_lr-button-on-fill));
    border-color: var(--lr-button-border, var(--_lr-button-border));
  }
  :host([appearance="accent"]) [part~="base"] {
    background: var(--lr-button-accent-fill, var(--_lr-button-accent-fill));
    color: var(--lr-button-accent-on-fill, var(--_lr-button-accent-on-fill));
    border-color: var(--lr-button-accent-fill, var(--_lr-button-accent-fill));
  }
  :host([appearance="outlined"]) [part~="base"] {
    background: var(--lr-button-outlined-fill, var(--_lr-button-outlined-fill));
    color: var(--lr-button-accent, var(--_lr-button-accent));
    border-color: var(
      --lr-button-outlined-border,
      var(--_lr-button-outlined-border)
    );
  }
  :host([outline]) [part~="base"] {
    background: var(--lr-button-outlined-fill, var(--_lr-button-outlined-fill));
    color: var(--lr-button-accent, var(--_lr-button-accent));
    border-color: var(
      --lr-button-outlined-border,
      var(--_lr-button-outlined-border)
    );
  }
  /* The filled fill and foreground, but with the outlined tier's border color instead of the
     variant-tinted --lr-button-border -- a filled button whose edge still reads against a
     same-toned surface. Both halves stay on their own knobs, so retuning either tier retunes this
     one. */
  :host([appearance="filled-outlined"]) [part~="base"] {
    background: var(--lr-button-fill, var(--_lr-button-fill));
    color: var(--lr-button-on-fill, var(--_lr-button-on-fill));
    border-color: var(
      --lr-button-outlined-border,
      var(--_lr-button-outlined-border)
    );
  }
  :host([appearance="plain"]) [part~="base"] {
    background: var(--lr-button-plain-bg, transparent);
    color: var(--lr-button-accent, var(--_lr-button-accent));
    border-color: transparent;
  }
  :host([appearance="quiet"]) [part~="base"] {
    background: transparent;
    color: var(--lr-button-quiet-color, var(--_lr-button-quiet-text));
    border-color: var(--lr-button-quiet-border, var(--_lr-button-quiet-border));
  }
  /* Two selectors for one state: the native <button> matches :disabled (own attribute or fieldset
     cascade), but an <a> is not a form control, so :disabled never matches it whatever
     aria-disabled says. The disabled-link path renders an href-less, tabindex="-1",
     aria-disabled="true" anchor, so the second arm keys off that attribute -- without it a disabled
     link rendered fully opaque with a pointer cursor. Every :not(:disabled) below excludes it too.
     */
  [part~="base"]:disabled,
  [part~="base"][aria-disabled="true"] {
    ${disabledControl}
  }
  [part~="base"]:not(:disabled, [aria-disabled="true"]) {
    transition: var(--lr-transition-interactive), transform var(--lr-transition-fast);
  }
  /* One hover and one press rule for every appearance -- what moves per tier is the mix BASE above,
     not the rule. Both out-specify each :host([appearance='...']) [part~='base'] block, so no tier
     loses its pointer feedback. Evaluating hoverFill/activeFill here avoids eager color-mix() work
     on resting hosts. */
  [part~="base"]:not(:disabled, [aria-disabled="true"]):hover {
    background: var(
      --lr-button-hover-bg,
      ${hoverFill('var(--lr-button-hover-base, var(--_lr-button-hover-base))')}
    );
    /* Quiet and chromatic plain text have a qualified pointer foreground; other appearances
       retain their resting foreground. The public hover hook also owns the pressed state.
       Link keeps its own higher-specificity colour-mix rule. */
    color: var(--lr-button-hover-color, var(--_lr-button-hover-color, var(--_lr-button-resolved-color)));
    border-color: var(--lr-button-hover-border-color, var(--_lr-button-resolved-border));
  }
  [part~="base"]:not(:disabled, [aria-disabled="true"]):active {
    background: var(
      --lr-button-active-bg,
      var(
        --lr-button-pressed-bg,
        ${activeFill('var(--lr-button-hover-bg, var(--lr-button-hover-base, var(--_lr-button-hover-base)))')}
      )
    );
    color: var(--lr-button-hover-color, var(--_lr-button-active-color, var(--_lr-button-resolved-color)));
    transform: var(--_lr-motion-transform, scale(var(--lr-button-active-scale, 0.9875)));
  }
  @media (prefers-reduced-motion: reduce) {
    /* Reduced motion applies a colour or border change at once, so a restyled control reports its
       final value immediately rather than a near-zero transition's starting value. */
    [part~="base"]:not(:disabled, [aria-disabled="true"]) {
      transition: none;
    }
    [part~="base"]:not(:disabled, [aria-disabled="true"]):active {
      transform: none;
    }
  }
  [part~="base"]:focus-visible {
    ${focusRing}
  }
  [part~="start"],
  [part~="end"] {
    display: inline-flex;
    flex: 0 0 auto;
    min-inline-size: 0;
    max-inline-size: 40%;
    align-items: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part~="start"]:where([data-graphic]),
  [part~="end"]:where([data-graphic]) {
    max-inline-size: 100%;
  }
  /* The part is a flex container, so its own text-overflow never fires on slotted content: each
     slotted adornment is a flex item that needs its own shrinkable block for the ellipsis. */
  [part~="start"] ::slotted(*),
  [part~="end"] ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* The label does NOT grow by default. It used to (flex: 1 1 auto), which made a stretched
     button's icon+label hug the leading edge with every pixel of slack parked invisibly inside
     the label box -- the wrapper reached the trailing content edge while the glyphs stayed at the
     leading one, so the row read as a large asymmetric gap rather than a centred pair.
     Shrink stays at 1 and min-inline-size at 0 so the ellipsis rule below still fires in a
     too-narrow row. --lr-button-label-grow is the restore hook: set it to 1 for the old stretch.
  */
  [part="label"] {
    flex: var(--lr-button-label-grow, 0) 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    /* The UA stylesheet centres text inside a native <button>, and the label wrapper inherits it.
       Harmless while the label shrink-wraps its text, wrong the moment it does not: a grown label
       floated its text in the middle of its own box (so a stretched dropdown trigger's caret was
       pinned but its label was not), and a label narrower than its text centred the overflow, so
       the ellipsis appeared at the end while the START of the word was silently clipped. An <a>
       root never inherited the centring at all, so the two roots also disagreed. The logical start
       keyword, not left, so RTL is right by construction. */
    text-align: start;
    text-overflow: ellipsis;
    /* Inherited hook: a container sets --lr-button-label-wrap: normal to let every button label
       inside it wrap, without touching each button's wrap attribute. Unset it is nowrap, byte for
       byte the single-line rule. overflow-wrap only matters once wrapping is allowed. */
    white-space: var(--lr-button-label-wrap, nowrap);
    overflow-wrap: anywhere;
  }
  /* Conditional grow. A caret or an end adornment is a trailing-edge affordance -- a dropdown
     chevron that floats next to the label instead of sitting at the edge reads as a detached
     glyph -- so exactly those cases put the slack back in the label and pin the trailing item.
     button.class.ts stamps data-grow-label when withCaret, the end slot, or the with-end SSR hint
     is present; --lr-button-label-grow still wins, so a consumer can opt even these rows out. */
  [part~="base"][data-grow-label] [part="label"] {
    flex-grow: var(--lr-button-label-grow, 1);
  }
  /* Opt-in multi-line label, the same shape (and the same four declarations) as lr-chip's own
     wrap attribute. Unset, [part="label"] keeps the single-line, ellipsis-truncated rule above
     byte for byte. overflow-wrap: anywhere keeps one unbroken long token from overflowing the
     control instead of wrapping. */
  :host([wrap]) [part="label"] {
    overflow: visible;
    text-overflow: clip;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  /* button.class.ts stamps hidden on the wrapper when the slot has no assigned content (a bare slot
     is an element child, so :empty never matched). This higher-specificity rule beats the display:
     inline-flex above, collapsing the wrapper so it stops contributing a dead --lr-button-gap --
     mirrors input.styles.ts's [part='start'][hidden] and [part='end'][hidden]. */
  [part~="start"][hidden],
  [part~="end"][hidden] {
    display: none;
  }
  /* A declared circle and a detected icon-only label both use a square control. circle also takes
     the pill radius above; an icon-only WA button keeps its appearance's ordinary radius. */
  :host([circle]) [part~="base"],
  [part~="base"][data-icon-button] {
    inline-size: var(
      --lr-button-height,
      var(--lr-button-min-height, var(--_lr-button-min-height))
    );
    ${iconHitTarget}
    aspect-ratio: 1;
    padding-inline: var(
      --lr-button-padding-block,
      var(--_lr-button-padding-block)
    );
  }
  /* A detected icon-only label holds one glyph and no text, so the truncation clip above has
     nothing to ellipsize. It still clipped paint, though: a glow drawn around the glyph (a
     filter: drop-shadow halo such as gemstoneSelectedGlyphStyles paints) was cut to the label's
     own rectangle and read as a square background behind the icon. Only this state releases paint
     overflow. A text label -- including one beside a glowing glyph -- keeps the clip, and the
     label's box and the square control are unchanged, so hit area and focus ring are unaffected.
     The same state centres the lone glyph in the label box through the shared icon centring, so
     no inherited line box or baseline gap moves it off the square's centre; text labels keep
     their line box. */
  [part~="base"][data-icon-button] [part="label"] {
    overflow: visible;
    display: inline-flex;
    ${iconCentring}
  }
  /* Decorative dropdown chevron. chevronIcon() points right, so the glyph -- not the wrapping part
     -- is rotated down, matching lr-select's expand-icon; a down caret is direction-neutral, so
     nothing mirrors under RTL. */
  [part="caret"] {
    display: var(--lr-button-caret-display, inline-flex);
    flex: 0 0 auto;
    align-items: center;
    font-size: var(--lr-button-caret-size, var(--_lr-button-caret-size));
  }
  [part="caret"] svg {
    transform: rotate(90deg);
  }
  /* Padding and font-size per tier come from the ladder (see :host above); nothing here restates a
     scale. These five rules exist only to keep the --lr-button-size-* names LIVE override points
     rather than decorative aliases -- a documented property that silently does nothing is worse
     than none. Both spellings of each aliased tier are matched, as the ladder does, so size="small"
     cannot take the s tier's padding with the m tier's floor. m/medium needs no rule: :host carries
     that default. */
  :host([size="2xs"]) {
    --_lr-button-min-height: var(
      --lr-button-size-2xs,
      var(--_lr-button-size-2xs)
    );
  }
  :host([size="xs"]) {
    --_lr-button-min-height: var(
      --lr-button-size-xs,
      var(--_lr-button-size-xs)
    );
  }
  :host([size="s"]),
  :host([size="small"]) {
    --_lr-button-min-height: var(--lr-button-size-s, var(--_lr-button-size-s));
  }
  :host([size="l"]),
  :host([size="large"]) {
    --_lr-button-min-height: var(--lr-button-size-l, var(--_lr-button-size-l));
  }
  :host([size="xl"]) {
    --_lr-button-min-height: var(
      --lr-button-size-xl,
      var(--_lr-button-size-xl)
    );
  }
  /* A true inline-link appearance: zero chrome (no padding, border, radius or min-height floor),
     underlined, coloured from the accent token "plain" uses, inheriting the ambient font. It must
     stay after the size rules: it resets padding and font with literals rather than the
     --lr-button-padding-* and --lr-button-font-size knobs, so it beats any tier's and any
     consumer's geometry, and it zeroes min-block-size and block-size so a pinned --lr-button-height
     cannot box an inline link. */
  :host([appearance="link"]) [part~="base"] {
    /* The link shrinks to its text, but an explicit --lr-button-width still wins (a full-width
       link-look row). */
    inline-size: var(--lr-button-width, auto);
    padding: 0;
    border: 0;
    /* Opt-in floor (a tappable inline link); unset, an inline link keeps no min-height. */
    min-block-size: var(--lr-button-link-min-height, 0);
    block-size: auto;
    border-radius: 0;
    background: transparent;
    color: var(--lr-button-accent, var(--_lr-button-accent));
    font: inherit;
    font-family: var(--lr-button-font-family, inherit);
    line-height: var(--lr-button-line-height, inherit);
    text-decoration: var(--lr-button-link-text-decoration, underline);
    text-underline-offset: var(--lr-button-link-underline-offset, var(--lr-size-0-15rem));
    /* --lr-button-shadow paints on [part~='base'] regardless of appearance, so a shadow set for an
       elevated button elsewhere on the page would otherwise still render behind this zero-chrome
       inline link. A true inline link never has a box to elevate. */
    box-shadow: none;
  }
  /* The one appearance whose pointer feedback is NOT a fill: a link has zero chrome and zero
     padding, so the shared hover/press background would paint a tight rectangle around bare inline
     text -- the button-shaped box this appearance exists to avoid. It moves its text by the same
     two mix tokens instead. */
  :host([appearance="link"])
    [part~="base"]:not(:disabled, [aria-disabled="true"]):hover {
    background: transparent;
    color: var(--lr-button-link-hover-color, ${hoverFill('var(--lr-button-accent, var(--_lr-button-accent))')});
    text-decoration: var(--lr-button-link-hover-text-decoration, underline);
  }
  :host([appearance="link"])
    [part~="base"]:not(:disabled, [aria-disabled="true"]):active {
    background: transparent;
    color: var(--lr-button-link-active-color, ${activeFill('var(--lr-button-accent, var(--_lr-button-accent))')});
  }
  [part="spinner"] {
    display: inline-flex;
    position: absolute;
    inset: 0;
    /* Rotate only the glyph-sized box: a button-wide rotating overlay expands ancestor
       scroll extents as it turns, even though the visible glyph stays centered. */
    inline-size: var(--lr-size-1em);
    block-size: var(--lr-size-1em);
    margin: auto;
    align-items: center;
    justify-content: center;
    animation: var(--_lr-motion-animation, lr-button-spin
      var(--lr-button-spinner-duration, var(--lr-duration-ambient) var(--lr-easing-linear)) infinite);
  }
  :host([loading]) [part~="start"],
  :host([loading]) [part="label"],
  :host([loading]) [part~="end"],
  :host([loading]) [part="caret"] {
    opacity: 0;
  }
  @keyframes lr-button-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part="spinner"] {
      animation-duration: var(--_lr-motion-duration, 0.001ms);
      animation-iteration-count: 1;
    }
  }

  ${forcedColorsPart('[part~="base"]:not(:disabled, [aria-disabled="true"]):hover:not(:focus-visible)')}
  @media (forced-colors: active) {
    :host([appearance="link"]) [part~="base"]:not(:disabled, [aria-disabled="true"]):hover,
    :host([appearance="link"]) [part~="base"]:not(:disabled, [aria-disabled="true"]):active {
      background-color: Highlight;
      color: HighlightText;
    }
    [part~="base"]:not(:disabled, [aria-disabled="true"]):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
    }
  }
  ${glassChromaticForeground('--_lr-button-glass-chromatic', 'var(--lr-color-fill-loud)')}
`;
