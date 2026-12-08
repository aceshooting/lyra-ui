import { css } from 'lit';
import { activeFill, hoverFill } from '../../../internal/interactive-control.styles.js';
import { tintedQuietText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    box-sizing: border-box;
    max-inline-size: 100%;
    /* The close hover is independently themeable so retinting it never changes the host surface.
       The default is a translucent shift toward the mix partner, like lr-alert's close control, so
       the panel's own variant and appearance show through and the glyph keeps its contrast. */
    --_lr-callout-close-hover-bg: ${hoverFill('transparent')};
    /* This callout's own default paint for the close control, set on the HOST for organization
       only -- nothing here reads an --lr-icon-button-* token to compute it. The close-button rule
       below writes these onto lr-icon-button's own --_lr-icon-button-<token>-default tier (never
       the public --lr-icon-button-* name), so an ancestor theme wrapper's own --lr-icon-button-*
       still wins: lr-icon-button's own stylesheet already checks the public token FIRST, ahead of
       any default a composing parent supplies.
       No --lr-icon-button-color default: this control's resting glyph colour was always inherit,
       which is lr-icon-button's own built-in default, so leaving no default here lets an ancestor's
       value flow straight through exactly as before. */
    --_lr-callout-close-background: transparent;
    --_lr-callout-close-background-hover: var(
      --lr-callout-close-hover-bg,
      var(--_lr-callout-close-hover-bg)
    );
    /* Reads the PUBLIC hover token (not this callout's own -background-hover default) so that an
       ancestor override of just the hover tier still shapes the press mix -- a cross-reference to a
       DIFFERENT public token than the one being defined here, so it introduces no loop. */
    --_lr-callout-close-background-active: ${activeFill('var( --lr-icon-button-hover-bg, var(--lr-callout-close-hover-bg, var(--_lr-callout-close-hover-bg)) )')};
    --_lr-callout-close-radius: var(--lr-radius-pill);
    /* Unset nested callouts inherit the generic semantic and size slots. The second arms are the
       standalone brand/m defaults; explicit attributes re-point the generic slots in the
       contextual vocabulary sheets. */
    /* The tone the appearances spend: ink (text), edge (border), solid and on-solid (the accent
       fill and its label). Every variant reads its loud tier, except neutral below. */
    --_lr-callout-ink: var(--lr-color-fill-loud, var(--lr-color-brand-fill-loud));
    --_lr-callout-edge: var(--lr-color-fill-loud, var(--lr-color-brand-fill-loud));
    --_lr-callout-solid: var(--lr-color-fill-loud, var(--lr-color-brand-fill-loud));
    --_lr-callout-on-solid: var(--lr-color-on-loud, var(--lr-color-brand-on-loud));
    --_lr-callout-background: var(--lr-color-fill-quiet, var(--lr-color-brand-fill-quiet));
    --_lr-callout-border: var(--_lr-callout-edge);
    --_lr-callout-color: var(--_lr-callout-ink);
    --_lr-callout-font-size: var(--lr-form-control-font-size, var(--lr-font-size-m));
    --_lr-callout-padding: var(--lr-form-control-padding-inline, var(--lr-space-m));
    /* Separates three adjacent boxes rather than setting the panel's density, so it deliberately
       does not vary by tier -- shrinking it at 2xs only crowds the close control. */
    --_lr-callout-gap: var(--lr-space-s);
    /* The block size of the default-tier actions an icon centres beside: lr-button's m height. */
    --_lr-callout-actions-band: var(--lr-theme-form-control-height-m, var(--lr-size-2-25rem));

    padding: var(--lr-callout-padding, var(--_lr-callout-padding));
    border: var(--lr-border-width-thin) solid var(--lr-callout-border-color, var(--_lr-callout-border));
    border-radius: var(--lr-radius-xs);
    background: var(--lr-callout-bg, var(--_lr-callout-background));
    color: var(--lr-callout-color, var(--_lr-callout-color));
    font-size: var(--lr-callout-font-size, var(--_lr-callout-font-size));
    white-space: normal;
    text-transform: none;
    letter-spacing: normal;
  }
  :host(:not([inline]):not([appearance='outlined']):not([appearance='plain']):not([appearance='accent'])) [part='base'] {
    ${tintedQuietText}
  }
  :host([appearance='accent']:not([inline])) [part='base'] {
    --lr-color-text-quiet: var(--_lr-callout-on-solid);
  }
  [part='base'] {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: flex-start;
    max-inline-size: 100%;
    box-sizing: border-box;
    --_lr-callout-item-gap: var(--lr-callout-gap, var(--_lr-callout-gap));
    row-gap: var(--_lr-callout-item-gap);
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: inherit;
    font-size: inherit;
  }

  /* The neutral row's loud tier follows the brand in the default look (it is the primary-action
     colour), so neutral text and borders painted from it read as brand. Neutral keeps the body text
     colour and the row's normal border, and its accent solid uses the row's normal fill. */
  :host([variant='neutral']) {
    --_lr-callout-ink: var(--lr-color-text);
    --_lr-callout-edge: var(--lr-color-neutral-border-normal);
    --_lr-callout-solid: var(--lr-color-neutral-fill-normal);
    --_lr-callout-on-solid: var(--lr-color-neutral-on-normal);
  }

  :host([appearance='filled-outlined']) {
    --_lr-callout-background: var(--lr-color-fill-quiet, var(--lr-color-brand-fill-quiet));
    --_lr-callout-border: var(--_lr-callout-edge);
    --_lr-callout-color: var(--_lr-callout-ink);
  }
  :host([appearance='filled']) {
    --_lr-callout-background: var(--lr-color-fill-quiet, var(--lr-color-brand-fill-quiet));
    --_lr-callout-border: transparent;
    --_lr-callout-color: var(--_lr-callout-ink);
  }
  :host([appearance='outlined']) {
    --_lr-callout-background: transparent;
    --_lr-callout-border: var(--_lr-callout-edge);
    --_lr-callout-color: var(--_lr-callout-ink);
  }
  :host([appearance='accent']) {
    --_lr-callout-background: var(--_lr-callout-solid);
    --_lr-callout-border: var(--_lr-callout-solid);
    --_lr-callout-color: var(--_lr-callout-on-solid);
  }
  :host([appearance='plain']) {
    --_lr-callout-background: transparent;
    --_lr-callout-border: transparent;
    --_lr-callout-color: var(--_lr-callout-ink);
  }
  [part='icon'] { display: inline-flex; grid-column: 1; grid-row: 1; margin-inline-end: var(--_lr-callout-item-gap); min-inline-size: 0; max-inline-size: var(--lr-icon-button-size); overflow: hidden; font-size: var(--lr-font-size-lg); line-height: var(--lr-line-height-none); }
  [part='icon'] ::slotted(*) { max-inline-size: 100%; }
  [part='icon'][hidden], [part='close-button'][hidden] { display: none; }
  [part='heading'] { margin-block-end: var(--lr-space-xs); font-weight: var(--lr-font-weight-semibold); }
  /* The body wraps the message column and the actions: one flex-wrap row, so the actions sit at the
     inline end while the message keeps its minimum size and drop below it otherwise -- intrinsic
     wrapping, so the host needs no size containment (which would collapse a shrink-to-fit host). */
  [part='body'] { grid-column: 2; grid-row: 1; display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--lr-callout-actions-gap, var(--lr-space-s)); min-inline-size: 0; }
  :host([closable]) [part='body'] { align-self: stretch; }
  [part='actions'] { display: flex; flex-wrap: wrap; align-items: center; align-self: center; gap: var(--lr-callout-actions-gap, var(--lr-space-s)); margin-inline-start: auto; min-inline-size: 0; max-inline-size: 100%; }
  [part='actions'][hidden] { display: none; }
  /* Beside a close control or actions the row is at least that control tall. The content stretches
     to its line and centres its column, so a one-line message sits on the centre line of the close
     control and of actions beside it, while a wrapped message, the tallest item, fills the row from
     its top, and actions wrapped below leave the message line alone. The icon centres in a band of
     the tallest control's height at the row start (actions are taken at the default control
     height), so it stays on the first line either way. */
  [part='content'] { flex: 1 1 var(--lr-callout-actions-message-min-size, var(--lr-size-14rem)); min-inline-size: 0; overflow-wrap: break-word; display: flex; flex-direction: column; justify-content: center; align-self: stretch; }
  :host([closable]) [part='icon'] { align-items: center; min-block-size: var(--lr-icon-button-size); }
  [part='base']:has([part='actions']:not([hidden])) [part='icon'] { align-items: center; min-block-size: var(--_lr-callout-actions-band); }
  :host([closable]) [part='base']:has([part='actions']:not([hidden])) [part='icon'] { min-block-size: max(var(--lr-icon-button-size), var(--_lr-callout-actions-band)); }
  [part='message'] { min-inline-size: 0; overflow-wrap: break-word; }
  /* The hit target meets --lr-icon-button-size in both the default panel and the compact [inline]
     variant below; only the visible glyph shrinks for [inline], on the separate
     [part='close-icon'] child, centered by the composed control's flex layout. Mirrors
     lr-swatch-picker's [part='swatch'] and [part='swatch-fill'] split.
     The close control IS an lr-icon-button now, so the tappable floor, the radius, the hover/press
     fills, the focus ring, the cursor and the transition all come from that one component. What
     stays here is this callout's grid placement plus the one paint opinion it always had -- the
     independently themeable hover fill -- expressed through lr-icon-button's private
     --_lr-icon-button-<token>-default tier rather than the public token itself, so an ancestor
     theme wrapper's own --lr-icon-button-* still wins instead of being shadowed by these
     defaults. */
  [part='close-button'] { grid-column: 3; grid-row: 1; margin-inline-start: var(--_lr-callout-item-gap); --_lr-icon-button-background-default: var(--_lr-callout-close-background); --_lr-icon-button-background-hover-default: var(--_lr-callout-close-background-hover); --_lr-icon-button-background-active-default: var(--_lr-callout-close-background-active); --_lr-icon-button-radius-default: var(--_lr-callout-close-radius); }
  :host(:where([inline])) {
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  /* The inline treatment drops the accent fill, so its text returns to the tone's ink instead of
     the on-solid colour that only reads against that fill. */
  :host([inline][appearance='accent']) {
    --_lr-callout-color: var(--_lr-callout-ink);
  }
  :host(:where([inline])) [part='base'] { --_lr-callout-item-gap: var(--lr-space-xs); }
  :host(:where([inline])) [part='icon'] { font-size: var(--lr-font-size-m); }
  :host(:where([inline])) [part='heading'] { margin-block-end: 0; }
  [part='close-icon'] { display: inline-flex; align-items: center; justify-content: center; }
  :host(:where([inline])) [part='close-icon'] {
    inline-size: var(--lr-size-1-5rem);
    block-size: var(--lr-size-1-5rem);
  }
  :host(:where(:not([open]))) {
    display: none;
  }
`;
