import { modalHostStyles } from '../../../internal/native-modal-carrier.styles.js';
import { dialogOpenHost } from '../../../internal/modal-surface.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { iconActionStyles } from '../../../internal/icon-action.styles.js';
import { activeFill, focusRingInwardOffset } from '../../../internal/interactive-control.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    /* lr-drawer sets these on its own host; a dialog inside a drawer must not inherit them. */
    --_lr-dialog-close-background-hover: initial;
    --_lr-dialog-close-background-active: initial;
    --_lr-dialog-close-color: initial;
    --_lr-dialog-close-color-hover: initial;
    --_lr-dialog-close-color-active: initial;
    --_lr-dialog-overlay-color: var(--lr-color-overlay);
    --_lr-dialog-max-width: var(--lr-size-32rem);
    --_lr-dialog-inset: var(--lr-dialog-viewport-inset, var(--lr-space-l));
    ${modalHostStyles}
    align-items: center;
    justify-content: center;
    padding-block: max(var(--_lr-dialog-inset), var(--lr-safe-area-top)) max(var(--_lr-dialog-inset), var(--lr-safe-area-bottom));
    padding-inline: max(var(--_lr-dialog-inset), var(--lr-safe-area-inline-start)) max(var(--_lr-dialog-inset), var(--lr-safe-area-inline-end));
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="body"],
  [part~="footer"],
  [part~="header"] {
    --_lr-dialog-spacing: var(--lr-dialog-spacing, var(--lr-space-l));
    --_lr-dialog-spacing-pair: var(
      --spacing,
      var(--lr-dialog-spacing-block, var(--lr-space-m)) var(--_lr-dialog-spacing)
    );
  }
`,
  dialogOpenHost,
  css`  /* Keeps the panel rendered after open flips to false, through the exit animation: the component
     writes this attribute for exactly that long and removes it before lr-after-hide. Pointer input
     is dead meanwhile, so a dismissing dialog cannot swallow a click meant for the page below. */
  :host([data-closing]) {
    display: flex;
    pointer-events: none;
  }
  /* The panel-width size ladder. Both spellings of every non-'m' tier are matched, matching
     internal/sizes.styles.ts's own convention; 'm'/'medium' need no rule of their own since the
     unconditional --_lr-dialog-max-width above already IS that tier. */
  :host([size='2xs']) {
    --_lr-dialog-max-width: var(--lr-size-20rem);
  }
  :host([size='xs']) {
    --_lr-dialog-max-width: var(--lr-size-24rem);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-dialog-max-width: var(--lr-size-28rem);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-dialog-max-width: var(--lr-size-38rem);
  }
  :host([size='xl']) {
    --_lr-dialog-max-width: var(--lr-size-48rem);
  }
  [part~="base"] {
    display: contents;
  }
  [part~="backdrop"] {
    position: absolute;
    inset: 0;
    background: var(
      --lr-dialog-overlay-color,
      var(--backdrop-color, var(--_lr-dialog-overlay-color))
    );
    backdrop-filter: var(
      --backdrop-filter,
      var(--lr-dialog-backdrop-filter, none)
    );
  }
  [part~="panel"] {
    position: relative;
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    /* --lr-dialog-width is an assertive width (unset/auto by default -- the panel shrink-wraps to
       content, unchanged) capped by the same max-inline-size below and by the viewport. */
    inline-size: var(--width, var(--lr-dialog-width, auto));
    /* --lr-dialog-max-width resizes the panel per instance without overriding the rule -- same
       convention as lr-media-card's --lr-media-card-max-height. With --lr-dialog-width set and this
       one left at its default, the cap falls back to the requested width, not the size-tiered
       default, so an assertive width is not silently clipped; the viewport (100%) is still a hard
       limit. --_lr-dialog-max-width is the size ladder's private tier value, defined above. */
    max-inline-size: min(
      var(
        --lr-dialog-max-width,
        var(--width, var(--lr-dialog-width, var(--_lr-dialog-max-width)))
      ),
      100%
    );
    /* --lr-dialog-height is an assertive height (unset/auto by default -- the panel shrink-wraps
       to content, unchanged), always capped by max-block-size below and by the viewport, mirroring
       --lr-dialog-width's own pairing with --lr-dialog-max-width. With it set, [part="body"]'s own
       flex: 1 1 auto below is what actually gives slotted content a resolvable, fillable block
       size: [part="header"] and [part="footer"] keep their natural size and only the body grows or
       shrinks to the remaining space. */
    block-size: var(--lr-dialog-height, auto);
    /* --lr-dialog-max-height caps the panel's block size per instance, the block-axis twin of
       --lr-dialog-max-width; the viewport (100%) stays a hard limit on top. */
    max-block-size: min(var(--lr-dialog-max-height, 100%), 100%);
    /* The shared overlay-surface family (internal/overlay-surface.styles.ts). Its fill default is
       still the modal-panel surface this rule read directly before, NOT the page surface: in dark
       mode --lr-color-surface is the same near-black as the page behind the scrim, so a dialog
       painted with it reads as a scrim with floating text and no panel. In light mode it still
       resolves to the page surface. A popup opened inside keeps its own level below this one, and
       the family token retints both. */
    --_lr-dialog-overlay-surface: var(
      --lr-overlay-surface,
      var(--lr-color-surface-container-highest)
    );
    /* The panel's own fill: --lr-dialog-panel-bg retints this panel alone, while
       --lr-overlay-surface keeps retinting it together with every popup opened inside it. Read by
       the glass treatment at the end of this sheet, which owns the painted background. lr-drawer
       redeclares it with its own outer arm. */
    --_lr-dialog-panel-fill: var(--lr-dialog-panel-bg, var(--_lr-dialog-overlay-surface));
    --_lr-glass-surface-fill: var(--_lr-dialog-panel-fill, var(--_lr-dialog-overlay-surface));
    ${overlaySurface}
    border-radius: var(--lr-dialog-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    background: var(--_lr-dialog-panel-fill);
    color: var(--lr-dialog-color, var(--lr-overlay-color, inherit));
    /* Top step of the elevation scale: a centered dialog floats free on all four edges over a
       scrim. A tier of its own rather than the anchored one, so raising popups never raises
       dialogs. lr-drawer, which extends this rule, steps back down to --lr-shadow-l because three
       of its edges are flush with the viewport. */
    box-shadow: var(--lr-overlay-shadow-modal, var(--lr-shadow-xl));
    /* Keep panel non-scrolling so subpixel/fractional DPR never paints phantom panel scrollbars;
       [part="body"] owns scrolling inside the panel. */
    overflow: hidden;
    /* Programmatic fallback target (tabindex="-1") when the body holds no focusable control,
       matching lr-lightbox's panel and lr-page's main landmark: moved focus is announced for
       assistive technology without painting a UA focus outline around the modal frame. Scrollable
       bodies keep their own [part="body"]:focus-visible ring below. */
    outline: none;
  }
  [part="header"] {
    display: flex;
    flex-wrap: var(--lr-dialog-header-wrap, wrap);
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-space-s);
    background: var(--lr-dialog-header-bg, transparent);
    padding: var(--header-spacing, var(--_lr-dialog-spacing-pair));
    /* The panel's own edge by default, so a retinted overlay border reaches the rules that draw the
       panel's internal boundaries too -- a header rule in the base border colour against a retinted
       panel edge is the asymmetry this family exists to remove. --lr-dialog-divider-color splits
       the two dividers from the edge when a design wants them to differ. */
    border-block-end: var(
      --lr-dialog-header-border,
      var(--lr-border-width-thin) solid var(--lr-dialog-divider-color, var(--lr-overlay-border, var(--lr-color-border-subtle)))
    );
  }
  [part~="heading"] {
    flex: 1 1 0;
    min-inline-size: 0;
    margin: 0;
    font-family: var(--lr-dialog-heading-font-family, var(--lr-font-heading));
    color: var(--lr-dialog-heading-color, inherit);
    font-size: var(--lr-dialog-heading-font-size, inherit);
    font-weight: var(--lr-dialog-heading-font-weight, var(--lr-font-weight-semibold));
    letter-spacing: var(--lr-dialog-heading-letter-spacing, normal);
    line-height: var(--lr-dialog-heading-line-height, inherit);
    overflow: hidden;
    overflow-wrap: break-word;
    white-space: normal;
  }
  [part="header-actions"] {
    flex: 1 1 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    gap: var(--lr-space-xs);
    margin-inline-start: auto;
  }
  [part="header-actions"] ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  /* The shared icon action owns the hit-area floor, hover/press mixes, focus ring and transition.
     What stays here is this dialog's placement and its paint defaults, which rank behind the public
     --lr-icon-button-* tokens. */
  ${iconActionStyles('[part~="close-button"]', {
    background: 'var(--_lr-dialog-close-background, transparent)',
    hoverBackground: 'var(--_lr-dialog-close-background-hover, var(--lr-dialog-close-hover-bg, var(--lr-color-brand-quiet)))',
    activeBackground: `var(--_lr-dialog-close-background-active, ${activeFill('var( --lr-icon-button-hover-bg, var(--lr-dialog-close-hover-bg, var(--lr-color-brand-quiet)) )').cssText})`,
    color: 'var(--_lr-dialog-close-color, var(--lr-dialog-close-color, var(--lr-color-text-quiet)))',
    hoverColor: 'var(--_lr-dialog-close-color-hover, var(--lr-dialog-close-hover-color, var(--lr-icon-button-color, var(--lr-color-brand))))',
    activeColor: 'var(--_lr-dialog-close-color-active, var(--lr-icon-button-hover-color, var(--lr-dialog-close-hover-color, var(--lr-icon-button-color, var(--lr-color-brand)))))',
  })}
  ${forcedColorsPart('[part~="close-button"]:where(:not(:disabled)):hover:not(:focus-visible)')}
  [part~="close-button"] {
    flex: 0 0 auto;
    margin-inline-start: auto;
    /* The dialog's own size never shrinks the button below the minimum pointer target. */
    min-inline-size: max(min(var(--lr-size-1-5rem), var(--lr-icon-button-size)), var(--lr-dialog-close-size, var(--lr-icon-button-size)));
    min-block-size: max(min(var(--lr-size-1-5rem), var(--lr-icon-button-size)), var(--lr-dialog-close-size, var(--lr-icon-button-size)));
    --_lr-icon-button-radius-default: var(--lr-dialog-close-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
  }
  /* Once header-actions has claimed the auto margin, a second one on the close button would push
     it away from the group it belongs beside. */
  [part="header-actions"] + [part~="close-button"] {
    margin-inline-start: 0;
  }
  [part~="close-button"] svg {
    display: block;
  }
  [part="body"] {
    /* Grows into whatever block space [part~="panel"] has left once header/footer take their own
       natural size -- a no-op while the panel itself is content-sized (today's default), and what
       gives slotted content a definite, fillable block size once --lr-dialog-height is set. */
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: 0;
    max-inline-size: 100%;
    padding: var(--body-spacing, var(--spacing, var(--_lr-dialog-spacing)));
    overflow: var(--lr-dialog-body-overflow, auto);
    overflow-wrap: anywhere;
  }
  /* fill-body: the body becomes a column flex container, so slotted content can take the block
     space --lr-dialog-height (or a drawer's definite panel) leaves it. The higher specificity also
     restores the growth lr-drawer otherwise opts out of. Light-DOM rules on a slotted child still
     win over the ::slotted() default. */
  :host([fill-body]) [part="body"] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-block-size: 0;
  }
  :host([fill-body]) [part="body"] ::slotted(*) {
    flex: 1 1 auto;
    min-block-size: 0;
  }
  /* The body carries tabindex="-1" so an overflowing dialog scrolls from the keyboard, and a box
     that can hold focus has to say so. Inset offset because the body is flush with the panel edges,
     where an outset ring would be clipped or would overlap the header rule.
     no-hover-state: the body is a scroll container, not an affordance -- it is reachable only to
     give a keyboard user somewhere to scroll from, and a pointer user scrolls it directly. Painting
     a hover on the whole content area of every dialog would invent an interaction that is not
     there. */
  [part="body"]:focus-visible {
    ${focusRingInwardOffset}
  }
  [part="footer"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-space-s);
    padding: var(--footer-spacing, var(--_lr-dialog-spacing-pair));
    /* The exact mirror of the header rule above, and repointed with it: two panel-edge rules that
       disagree about which border token they read is a visible defect the moment either is set. */
    border-block-start: var(--lr-border-width-thin) solid var(--lr-dialog-divider-color, var(--lr-overlay-border, var(--lr-color-border-subtle)));
    overflow-wrap: anywhere;
  }
  /* Footer content is consumer-owned light DOM, which the wrapper's responsive rules do not select
     directly. Each assigned action must still shrink to the panel and take the same emergency-wrap
     policy for a localized or identifier-like label. */
  [part="footer"] ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  /* fullscreen-narrow: below a 40rem viewport the panel drops its frame and fills the viewport,
     carrying the safe-area insets itself. The component evaluates the breakpoint with matchMedia()
     and writes data-fullscreen while it matches: an @media block in a shadow stylesheet is not
     reliably re-evaluated by every engine after the viewport resizes, and the rule has to reach the
     host's own padding, which no container query on the host can restyle. */
  :host([fullscreen-narrow][data-fullscreen]) {
    padding: 0;
  }
  :host([fullscreen-narrow][data-fullscreen]) [part~="panel"] {
    inline-size: 100%;
    max-inline-size: 100%;
    block-size: 100%;
    max-block-size: 100%;
    border-radius: 0;
    padding-block: var(--lr-safe-area-top) var(--lr-safe-area-bottom);
    padding-inline: var(--lr-safe-area-inline-start) var(--lr-safe-area-inline-end);
  }
`, glassScrollLayerStyles, glassIndependentRootStyles, ...glassSurfaceFor('[part~="panel"]', true), css`
  @media (forced-colors: active) {
    [part~="panel"] {
      background: Canvas;
      color: CanvasText;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    [part~="close-button"]:where(:not(:disabled)):is(:hover, :active) {
      forced-color-adjust: none;
    }
    [part~="close-button"]:where(:not(:disabled)):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`];
