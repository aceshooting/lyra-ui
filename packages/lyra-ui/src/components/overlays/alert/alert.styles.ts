import { iconAction, iconActionHover, iconActionActive } from '../../../internal/icon-action.styles.js';
import { activeFill, focusRing, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { forcedColorsDivider } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { tintedQuietText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: none;
    min-inline-size: 0;
    max-inline-size: 100%;
    /* The panel gutter lives here, not on the base, because the close control's pull-out below has
       to stay inside it. An explicit tier re-points this; with no tier it keeps the pre-ladder
       value the panel always had. Same indirection lr-callout uses for its own gutter. */
    --_lr-alert-padding: var(--lr-space-m);
    /* The tone the appearances spend: ink (text and status glyph), solid and on-solid (the accent
       fill and its label). Every variant reads its loud tier, except neutral below. */
    --_lr-alert-ink: var(--lr-color-fill-loud);
    --_lr-alert-solid: var(--lr-color-fill-loud);
    --_lr-alert-on-solid: var(--lr-color-on-loud);
    /* How far the close control is pulled into the gutter; see the close-button rule. Declared here
       so the icon and message bands can match the close control's laid-out height. */
    --_lr-alert-close-pull: min(var(--lr-space-xs), var(--_lr-alert-padding));
    white-space: normal;
    text-transform: none;
    letter-spacing: normal;
  }

  /* The neutral row's loud tier follows the brand in the default look (it is the primary-action
     colour), so neutral text and glyphs painted from it read as brand. Neutral keeps the body text
     colour, and its accent solid uses the row's normal fill. Same mapping as lr-callout. */
  :host([variant='neutral']) {
    --_lr-alert-ink: var(--lr-color-text);
    --_lr-alert-solid: var(--lr-color-neutral-fill-normal);
    --_lr-alert-on-solid: var(--lr-color-neutral-on-normal);
  }

  :host([open]),
  :host([data-alert-showing]),
  :host([data-alert-hiding]) {
    display: block;
  }

  [part='base'] {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: flex-start;
    row-gap: var(--lr-space-s);
    inline-size: 100%;
    max-inline-size: 100%;
    min-inline-size: 0;
    box-sizing: border-box;
    overflow: hidden;
    padding: var(--_lr-alert-padding);
    border: var(--lr-border-width-thin) solid var(--lr-alert-border-color, var(--_lr-alert-border, var(--lr-color-border-normal)));
    border-radius: var(--lr-alert-radius, var(--lr-radius));
    background: var(--lr-alert-bg, var(--_lr-alert-fill, var(--lr-color-fill-quiet)));
    color: var(--lr-alert-color, var(--_lr-alert-text, var(--lr-color-on-quiet)));
    box-shadow: var(--lr-alert-shadow, var(--lr-shadow-s));
    opacity: 1;
    transform: none;
    transition:
      opacity var(--lr-duration-fast) var(--lr-easing-standard),
      transform var(--lr-duration-fast) var(--lr-easing-standard);
  }

  :host([appearance='accent']) {
    --_lr-alert-fill: var(--_lr-alert-solid);
    --_lr-alert-text: var(--_lr-alert-on-solid);
    --_lr-alert-border: var(--_lr-alert-solid);
  }
  :host(:not([appearance='outlined']):not([appearance='plain']):not([appearance='accent'])) [part='base'] {
    ${tintedQuietText}
  }
  :host([appearance='accent']) [part='base'] {
    --lr-color-text-quiet: var(--_lr-alert-on-solid);
  }
  :host(:is([appearance='filled'], [appearance='plain'])) {
    --_lr-alert-border: transparent;
  }
  :host(:is([appearance='outlined'], [appearance='plain'])) {
    --_lr-alert-fill: transparent;
    --_lr-alert-text: var(--_lr-alert-ink);
  }

  /* A queued alert renders its base with both hidden and inert. inert is platform-enforced, but
     hidden did nothing: the display: grid above is author origin and beats the UA
     "[hidden] { display: none }" whatever their specificities, leaving the surface laid out. The
     queue path also hides the host from <lr-toast>'s side, so nothing looked wrong; this keeps the
     alert's own half of the contract true, matching the [part='icon'][hidden] guard below. */
  [part='base'][hidden] {
    display: none;
  }

  /* Size tiers, from the explicit-only ladder in
     internal/contextual-vocabulary.styles.ts, which re-points the generic form-control slots per
     tier and matches both spellings of each tier in one selector list -- so small, medium and
     large arrive without any JS normalisation.
     Only a host that carries a size attribute reads them. With none, the panel keeps the gutter
     above and the text size it inherits, which is exactly what it rendered before the ladder
     reached this component; an unrecognised tier leaves the slots unset, so the gutter falls back
     to that same value and the font-size declaration is invalid at computed-value time and
     inherits.
     Three deliberate departures from a form control, each matching lr-callout's tier values so a
     tiered alert and a tiered callout of the same size line up in one column. The ladder INLINE
     gutter is used on every side: the block gutter is a single-row control's, and it collapses to
     zero at the two smallest tiers, which would leave an alert's text touching its own border. The
     gap separates three adjacent boxes rather than setting the panel's density, so it stays
     constant across tiers. And the leading icon keeps its own glyph size, bounded by the shared
     tappable-target token, so the status affordance does not shrink out of legibility in a dense
     toolbar.
     The UNSET states are NOT interchangeable, and deliberately so. With no tier this panel keeps
     the fixed gutter above and inherits the ambient text size, which is exactly what it rendered
     before the ladder reached it; an untiered lr-callout instead reads the ambient form-control
     slots and falls back to the shared m padding and m font size. Pinning a default tier here
     would resize every alert that shipped before this property existed. */
  :host(:where([size])) {
    --_lr-alert-padding: var(--lr-form-control-padding-inline, var(--lr-space-m));
  }

  :host(:where([size])) [part='base'] {
    font-size: var(--lr-form-control-font-size);
  }

  :host([data-alert-showing]) [part='base'],
  :host([data-alert-hiding]) [part='base'] {
    opacity: 0;
    transform: translateY(var(--lr-size-neg-8px));
  }

  [part='icon'] {
    display: inline-flex;
    grid-column: 1;
    margin-inline-end: var(--lr-space-s);
    /* The status ink follows the appearance's own text slot: on-loud over the accent fill, the loud
       fill everywhere else. The literal loud token painted the glyph in the accent panel's own
       background colour. */
    color: var(--_lr-alert-text, var(--_lr-alert-ink));
    font-size: var(--lr-font-size-lg);
    line-height: var(--lr-line-height-none);
    min-inline-size: 0;
    max-inline-size: var(--lr-icon-button-size);
    overflow: hidden;
  }

  [part='icon'] ::slotted(*) {
    max-inline-size: 100%;
  }

  [part='icon'][hidden] {
    display: none;
  }

  /* One flex-wrap row for the message and the actions: actions at the inline end while the message
     keeps its minimum size, below it otherwise. Intrinsic wrapping, so the host needs no size
     containment (which would collapse a shrink-to-fit host). */
  [part='body'] {
    grid-column: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--lr-alert-actions-gap, var(--lr-space-s));
    min-inline-size: 0;
  }
  :host([closable]) [part='body'] {
    align-self: stretch;
  }
  [part='actions'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-self: center;
    gap: var(--lr-alert-actions-gap, var(--lr-space-s));
    margin-inline-start: auto;
  }
  [part='actions'][hidden] {
    display: none;
  }
  /* Beside a close control (its hit area less the pull-out on both block edges) or actions the row
     is at least that control tall. The message stretches to its line and centres its single block,
     so a one-line message sits on the centre line of the close control and of actions beside it,
     while a wrapped message, the tallest item, fills the row from its top, and actions wrapped below
     leave the message line alone. The icon centres in a band of the tallest control's height at the
     row start (actions are taken at the default control height), so it stays on the first line
     either way. */
  [part='message'] {
    flex: 1 1 var(--lr-alert-actions-message-min-size, var(--lr-size-14rem));
    min-inline-size: 0;
    overflow-wrap: anywhere;
    unicode-bidi: plaintext;
    display: flex;
    align-items: center;
    align-self: stretch;
  }
  /* The slot is the message part's single flex item: as one block box it keeps slotted text and
     inline elements in one inline formatting context rather than separate flex items. The bidi rule
     is repeated because unicode-bidi does not inherit and this block now owns the paragraph. */
  [part='message'] > slot {
    display: block;
    flex: 1 1 auto;
    min-inline-size: 0;
    unicode-bidi: plaintext;
  }
  /* Plaintext resolves bidi ordering per paragraph from its text, which would otherwise align a
     Latin message to the physical left edge in RTL (detached from the leading status icon). */
  :host(:dir(ltr)) [part='message'] > slot {
    text-align: left;
  }
  :host(:dir(rtl)) [part='message'] > slot {
    text-align: right;
  }
  :host([closable]) [part='icon'] {
    align-items: center;
    min-block-size: calc(var(--lr-icon-button-size) - 2 * var(--_lr-alert-close-pull));
  }
  [part='base']:has([part='actions']:not([hidden])) [part='icon'] {
    align-items: center;
    /* The block size of default-tier actions: lr-button's m height. */
    min-block-size: var(--lr-theme-form-control-height-m, var(--lr-size-2-25rem));
  }
  :host([closable]) [part='base']:has([part='actions']:not([hidden])) [part='icon'] {
    min-block-size: max(
      calc(var(--lr-icon-button-size) - 2 * var(--_lr-alert-close-pull)),
      var(--lr-theme-form-control-height-m, var(--lr-size-2-25rem))
    );
  }

  [part~='close-button'] {
    ${iconAction}
    grid-column: 3;
    margin-inline-start: var(--lr-space-s);
    ${iconHitTarget}
    /* The pull-out is optical alignment: it absorbs this button's own padding so the glyph reads
       level with the panel edge instead of inset twice. It is clamped to the panel gutter because
       the base clips its overflow, and a pull deeper than the gutter pushes the tappable target
       through the border, where it is cut off rather than merely tight. Only the ladder's two
       smallest tiers are narrower than the pull (2px and 4px gutters against a 4px pull); every
       other tier, and the untiered panel, keep the full pull unchanged.
       The hit-area floor above holds the shared tappable-target token at every tier, because it is
       a WCAG 2.5.8 minimum rather than a density knob -- a dense alert shrinks its gutter and its
       text and keeps its hit area. */
    margin-block: calc(-1 * var(--_lr-alert-close-pull));
    margin-inline-end: calc(-1 * var(--_lr-alert-close-pull));
    padding: var(--lr-space-xs);
    --_lr-icon-button-radius-default: var(--lr-radius-pill);
    --_lr-icon-button-background-hover-default: var(--lr-alert-close-hover-bg,
      ${hoverFill('transparent')});
    --_lr-icon-button-background-active-default: var(--lr-alert-close-active-bg,
      ${activeFill('var(--lr-alert-close-hover-bg, transparent)')});
    ${iconCentring}
  }

  [part~='close-button']:where(:hover) {
    ${iconActionHover}
  }

  [part~='close-button']:where(:active) {
    ${iconActionActive}
  }

  [part~='close-button']:where(:focus-visible) {
    ${focusRing}
  }

  /* The shared motion switch is none under a reduced-motion preference, and none is also a valid
     display: a stopped countdown leaves no frozen bar, matching the media query below. */
  .countdown {
    display: var(--_lr-motion-animation, block);
    position: absolute;
    inset-inline: 0;
    inset-block-end: 0;
    block-size: var(--lr-size-4px);
    background: var(--_lr-alert-text, var(--_lr-alert-ink));
    transform: scaleX(1);
  }

  /* The countdown is painted only by its background, which forced colors replace. */
  ${forcedColorsDivider('.countdown')}

  @media (prefers-reduced-motion: reduce) {
    [part='base'],
    [part~='close-button'] {
      transition: none;
    }

    .countdown {
      display: none;
    }
  }
`;
