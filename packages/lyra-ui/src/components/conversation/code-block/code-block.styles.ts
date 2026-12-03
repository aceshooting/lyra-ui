import { activeFill, focusRing, focusRingInsetOffset, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.js';

export const styles = css`
  :host {
    /* This header's own default paint for the copy control, set on the HOST for organization only
       -- nothing here reads an --lr-icon-button-* token to compute it. The copy-button rule below
       writes these onto lr-icon-button's own --_lr-icon-button-<token>-default tier (never the
       public --lr-icon-button-* name), so an ancestor theme wrapper's own --lr-icon-button-* still
       wins: lr-icon-button's own stylesheet already checks the public token FIRST, ahead of any
       default a composing parent supplies. */
    --_lr-code-block-copy-bg: transparent;
    --_lr-code-block-copy-bg-hover: var(--lr-color-brand-quiet);
    /* Reads the PUBLIC hover token (not this component's own -bg-hover default) so that an
       ancestor override of just the hover tier still shapes the press mix -- a cross-reference to a
       DIFFERENT public token than the one being defined here, so it introduces no loop. */
    --_lr-code-block-copy-bg-active: ${activeFill('var(--lr-icon-button-hover-bg, var(--lr-color-brand-quiet))')};
    --_lr-code-block-copy-color: var(--lr-color-text-quiet);
    --_lr-code-block-copy-color-hover: var(--lr-color-brand);
    --_lr-code-block-copy-color-active: var(--lr-icon-button-hover-color, var(--lr-color-brand));
    --_lr-code-block-copy-radius: var(--lr-radius);
    display: block;
    /* Unsized, the host follows its content even inside a stretched grid/flex item; an explicit
       host size gives the chain below a definite size to fill. The chain must continue through
       [part='base'] and [part='body'] below or the fill breaks at whichever one is missing it. */
    font-size: var(--lr-font-size-sm);
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    /* Chain continued from :host -- flex-direction: column keeps [part='header'] at its natural
       size while [part='body'] below grows to fill whatever is left. box-sizing: border-box keeps
       this element's own border from pushing its rendered size past exactly 100% of :host, the
       same reasoning file-input.styles.ts's own bordered [part~="base"] documents. */
    box-sizing: border-box;
    block-size: 100%;
    border: var(--lr-code-block-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle));
    border-radius: var(--lr-code-block-radius, var(--lr-radius));
    background: var(--lr-code-block-bg, var(--lr-color-surface));
    overflow: hidden;
  }
  [part='header'] {
    display: flex;
    min-inline-size: 0;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-code-block-header-padding, var(--lr-space-xs) var(--lr-space-s));
    border-block-end: var(--lr-code-block-header-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle));
    /* --lr-color-surface, not -brand-quiet: --lr-color-text-quiet (the toggle/copy-button color
       below) fails WCAG AA against --lr-color-brand-quiet in this palette. -surface is the same
       header background lr-json-viewer's toolbar uses with that same text color. */
    background: var(--lr-code-block-header-bg, var(--lr-color-surface));
    font-family: var(--lr-font);
  }
  :host([collapsible][collapsed]) [part='header'] {
    border-block-end: 0;
  }
  [part='toggle'] {
    --_lr-code-block-toggle-bg: var(--lr-code-block-toggle-bg, transparent);
    --_lr-code-block-toggle-bg-hover: var(--lr-code-block-toggle-hover-bg, var(--lr-color-brand-quiet));
    --_lr-code-block-toggle-bg-active: var(--lr-code-block-toggle-active-bg, ${activeFill('var(--lr-color-brand-quiet)')});
    /* Keep the glyph compact while giving the interactive box the shared
       minimum target size. */
    font: inherit;
    inline-size: var(--lr-size-1-25rem);
    block-size: var(--lr-size-1-25rem);
    ${iconHitTarget}
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--_lr-code-block-toggle-bg);
    color: var(--lr-code-block-toggle-color, var(--lr-color-text-quiet));
    border-radius: var(--lr-radius);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='toggle']:hover {
    background: var(--_lr-code-block-toggle-bg-hover);
    color: var(--lr-code-block-toggle-hover-color, var(--lr-color-brand));
  }
  [part='toggle']:active {
    background: var(--_lr-code-block-toggle-bg-active);
    color: var(--lr-code-block-toggle-active-color, var(--lr-code-block-toggle-hover-color, var(--lr-color-brand)));
  }
  [part='toggle'] .chevron {
    display: inline-flex;
    transition: transform var(--lr-transition-fast);
  }
  /* Chevron points at the content: rotated down while expanded, resting right while collapsed --
     same rotation direction as lr-thinking-panel's and lr-json-viewer's toggles. */
  :host(:not([collapsed])) [part='toggle'] .chevron {
    transform: rotate(90deg);
  }
  /* RTL: the collapsed chevron mirrors to point left, the conventional mirrored disclosure
     direction. Scoped to [collapsed] rather than a plain :dir(rtl) rule so it never competes with
     the rule above -- the expanded state needs no mirroring, since rotating this asymmetric glyph
     90deg already yields a symmetric down chevron. */
  :host([collapsed]:dir(rtl)) [part='toggle'] .chevron {
    transform: scaleX(-1);
  }
  [part='filename'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--lr-code-block-font, var(--lr-font-mono));
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-code-block-header-color, var(--lr-color-text));
  }
  [part='language'] {
    direction: ltr;
    unicode-bidi: isolate;
    flex: none;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: var(--lr-size-0-0625rem) var(--lr-size-0-4375rem);
    border-radius: var(--lr-radius-pill);
    /* --lr-color-brand on -brand-quiet, not -text-quiet on -surface: the pill must read as distinct
       from the [part="header"] background it sits on (also -surface, per the comment above), and
       brand-on-brand-quiet is a pairing already relied on elsewhere here that passes contrast,
       unlike -text-quiet on -brand-quiet. */
    background: var(--lr-code-block-language-bg, var(--lr-color-brand-quiet));
    color: var(--lr-code-block-language-color, var(--lr-color-brand));
    font-size: var(--lr-size-0-6875rem);
    line-height: var(--lr-line-height-1-4);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-02em);
  }
  /* Pushed to the end of the header whether or not filename/language precede it --
     margin-inline-start: auto works as the first flex child or the last of several. */
  /* The copy control IS an lr-icon-button now, so the hit-area floor, the radius, the hover/press
     mixes, the focus ring and the transition all come from that one component. What stays here is
     placement, the header's own compact type scale, and this block's two paint opinions, expressed
     through lr-icon-button's private --_lr-icon-button-<token>-default tier rather than the public
     token itself, so an ancestor theme wrapper's own --lr-icon-button-* still wins. */
  [part~='copy-button'] {
    flex: 0 0 auto;
    margin-inline-start: auto;
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-none);
    --_lr-icon-button-background-default: var(--_lr-code-block-copy-bg);
    --_lr-icon-button-background-hover-default: var(--_lr-code-block-copy-bg-hover);
    --_lr-icon-button-background-active-default: var(--_lr-code-block-copy-bg-active);
    --_lr-icon-button-color-default: var(--_lr-code-block-copy-color);
    --_lr-icon-button-color-hover-default: var(--_lr-code-block-copy-color-hover);
    --_lr-icon-button-color-active-default: var(--_lr-code-block-copy-color-active);
    --_lr-icon-button-radius-default: var(--_lr-code-block-copy-radius);
  }
  /* The text appearance needs inline padding around its label; the icon appearance is a square
     glyph in a floor-sized box and takes the composed control's own zero padding. The padding
     belongs on the native control, which is one shadow boundary deeper. */
  [part~='copy-button-text']::part(button) {
    padding: var(--lr-size-0-1875rem) var(--lr-space-xs);
  }
  .copy-glyph {
    display: inline-flex;
  }
  /* aria-hidden mirror of the copy outcome; the control's own accessible name carries it. */
  .copy-feedback {
    ${visuallyHidden}
  }
  [part='toggle']:focus-visible {
    ${focusRing}
  }
  /* Trailing header slot. It follows the copy control, which already claimed the auto margin, so
     this only needs its own gap. */
  [part='header-actions'] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: var(--lr-space-2xs);
  }
  /* code-block-shared.ts stamps hidden on the wrapper when the slot has no assigned content (a
     bare slot is an element child, so :empty never matched). This higher-specificity rule beats
     the display: inline-flex above, collapsing the wrapper so it stops contributing a dead header
     gap between the copy control and the padding edge -- mirrors button.styles.ts's
     [part~="start"][hidden] / [part~="end"][hidden]. */
  [part='header-actions'][hidden] {
    display: none;
  }
  [part='body'] {
    /* The code scrollport starts at the first column, including inside an RTL document. */
    direction: ltr;
    display: block;
    /* Continues the chain from [part='base']; the max-block-size cap and overflow below still
       apply on top of whatever height this resolves to. */
    flex: 1 1 auto;
    block-size: 100%;
    max-block-size: var(--lr-code-block-max-height, none);
    overflow: auto;
    /* Opt-in theme-level scrollbar hooks -- each reads --lr-theme-scrollbar-* directly, with this
       scrollport's own previous literal ('auto') as the fallback, so a consumer who never sets the
       --lr-theme-* input on an ancestor sees no change. Shared with lr-code-block-core, which
       reuses this stylesheet. */
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }
  [part='body'][hidden] {
    display: none;
  }
  [part='body']:focus-visible {
    /* Negative (inward) so the ring isn't clipped by this element's own
       overflow:auto -- same reasoning as lr-virtual-list's [part="base"]. */
    ${focusRingInsetOffset}
  }
  [part='body'] lr-skeleton {
    display: block;
    padding: var(--lr-space-s) var(--lr-space-m);
    --lr-skeleton-w: 100%;
    --lr-skeleton-h: var(--lr-size-8rem);
  }
  [part='pre'] {
    margin: 0;
    padding: var(--lr-code-block-padding, var(--lr-space-s) var(--lr-space-m));
    /* The body owns scrolling, so this descendant's painted box must grow to the longest unwrapped
       line, not stop at the body's visible width. The 100% minimum keeps short code filling the
       scrollport; max-content extends the background and line-state painting through the full
       overflow range. */
    box-sizing: border-box;
    inline-size: max-content;
    min-inline-size: 100%;
    /* Source code reads left-to-right whatever the document direction. Without this an ancestor
       dir="rtl" bidi-reorders each line (a trailing ';' jumps to the visual start, an opening brace
       wraps to its own bottom line) and right-aligns the block, so valid code looks syntactically
       broken. The header is a separate part and still mirrors. isolate stops an RTL run inside a
       string or comment leaking out and reordering the code. Matches phone-input's calling-code and
       terminal/stack-trace's dir="ltr" locks. */
    direction: ltr;
    unicode-bidi: isolate;
    /* A default background so the plain-fallback path still reads as a code block. shiki's own
       inline background-color (the generated-token-colors exception documented in code-block.class.ts's
       tokenize()) overrides it the moment highlighting succeeds, since a style attribute always
       beats an external rule at equal or lower specificity. */
    background: var(--lr-code-block-bg, var(--lr-color-surface));
    font-family: var(--lr-code-block-font, var(--lr-font-mono));
    font-size: inherit;
    line-height: var(--lr-code-block-line-height, var(--lr-line-height-normal));
    white-space: pre;
    /* Tab width, defaulting to --lr-code-editor-tab-size so editable and read-only surfaces agree
       on a literal tab. A var() fallback, not a :host declaration: :host is re-stamped per instance
       and shadows any inherited value, so a page- or container-level declaration could never reach
       it. lr-markdown and lr-markdown-core carry the same fallback for their own code-block part --
       siblings, not descendants, so no one rule covers both. Never inline: shiki stamps its own
       style attribute on the <pre>, which a host override cannot beat. */
    tab-size: var(--lr-code-block-tab-size, 2);
  }
  /* Opt-in wrapping: the <pre> stops growing to its longest line and breaks inside long tokens. */
  :host([wrap]) [part='pre'] {
    inline-size: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  /* One grid row per line, in BOTH line-numbers modes. A line must be a full-width row or the
     highlight background below paints behind the glyphs only -- a one-character highlighted line
     becomes an 8px swatch; this was once scoped to .line-numbers, so the default code block never
     got it. Grid rather than block because both renderers separate lines with a literal newline
     text node (shiki's output, and renderPlainCode()'s newline join, which keeps the textContent of
     <code> equal to the source): a block container boxes each into a blank row, doubling row
     spacing, while grid drops whitespace-only runs, so N lines render as N rows. The row tracks the
     grid's max-content column, which the <pre> sizes to the longest line, so the highlight extends
     through the full horizontal scroll range. */
  [part='code'] {
    display: grid;
    font-family: inherit;
  }
  [part='pre'] .line {
    display: block;
  }
  [part='pre'].line-numbers .line {
    line-height: max(1lh, var(--lr-size-1-5rem));
  }
  [part='pre'] .line-number {
    display: inline-block;
    min-inline-size: var(--lr-size-2-5ch);
    margin-inline-end: var(--lr-space-s);
    color: var(--lr-code-block-line-number-color, var(--lr-color-text-quiet));
    text-align: end;
    user-select: none;
  }
  /* A highlighted line, from highlight-lines or a line-range entry in highlights -- stamped
     identically by codeBlockLineTransformer (shiki) and renderPlainCode() (plain). See the
     dark-mode block below for why it needs its own !important there.
     --lr-code-block-highlighted-line-bg is a var() fallback, not a :host declaration, for the
     reason given at --lr-code-block-active-line-outline-color below; unset it resolves to
     --lr-color-warning-quiet. */
  [part='pre'] [data-highlighted] {
    background: var(--lr-code-block-highlighted-line-bg, var(--lr-color-warning-quiet));
  }
  [part='pre'] .line:where([data-highlighted]) {
    position: relative;
  }
  [part='pre'] .line:where([data-highlighted])::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-end: 100%;
    border-inline-start: var(--lr-border-width-medium) solid currentColor;
    pointer-events: none;
  }
  /* The active highlight (the highlights entry matching activeHighlightId) adds an outline over any
     background -- inset, so it does not grow the line's box.
     --lr-code-block-active-line-outline-color is a var() fallback, not a :host declaration: :host
     is re-stamped per instance and would shadow any ancestor or theme value, which a state-styling
     override hook must not do. Unset it resolves to --lr-color-brand. */
  [part='pre'] [data-active] {
    outline: var(--lr-border-width-thin) solid var(--lr-code-block-active-line-outline-color, var(--lr-color-brand));
    outline-offset: calc(-1 * var(--lr-border-width-thin));
  }
  /* The gutter alone is interactive; source remains ordinary selectable text. */
  [part='pre'] button.line-gutter {
    --_lr-code-block-gutter-bg: var(--lr-code-block-gutter-bg, transparent);
    --_lr-code-block-gutter-bg-hover: var(--lr-code-block-gutter-hover-bg, var(--lr-color-brand-quiet));
    --_lr-code-block-gutter-bg-active: var(--lr-code-block-gutter-active-bg, ${activeFill('var(--lr-color-brand-quiet)')});
    display: inline-flex;
    align-items: center;
    justify-content: end;
    min-inline-size: var(--lr-icon-button-size);
    margin: 0;
    margin-inline-end: var(--lr-space-s);
    padding: 0;
    border: none;
    background: var(--_lr-code-block-gutter-bg);
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }
  /* Both pointer arms carry the full [part='pre'] button.line-gutter compound, like the
     :focus-visible rule below. The resting rule directly above is (0,2,1) and declares background:
     none, so a :where()-zeroed (0,1,0) arm matches the button and then loses the background to it
     -- the gutter looked identical hovered, held and idle, while the keyboard path worked. Any
     rewrite must stay at least as specific as that resting rule. */
  [part='pre'] button.line-gutter:hover {
    background: var(--_lr-code-block-gutter-bg-hover);
    color: var(--lr-code-block-gutter-hover-color, inherit);
  }
  [part='pre'] button.line-gutter:active {
    background: var(--_lr-code-block-gutter-bg-active);
  }
  /* The gutter touches the scrolling body's edge when the code padding is zero. */
  [part='pre'] button.line-gutter:focus-visible {
    ${focusRingInsetOffset}
  }
  /* Activates shiki's dual-themes dark variant. codeToHtml() (tokenize() in code-block.class.ts) renders
     each token's LIGHT color inline and stashes its DARK one in the --shiki-dark and
     --shiki-dark-bg properties shiki defines inline on the same elements; reassigning
     color/background-color from those variables in an external stylesheet is shiki's own documented
     toggle. !important is required because an inline style attribute outranks an external
     stylesheet at any specificity short of it. The one legitimate exception here to every color
     being a --lr-* token: these values are shiki's theme data, not this library's. */
  /* Gated on [part='body'][data-dark-theme='true'] (kept live by the shared ThemeWatcher off the
     component's resolved --lr-color-text and --lr-color-surface) rather than prefers-color-scheme
     -- a consumer who sets --lr-theme-color-* independently of the OS must still get the dark shiki
     theme, matching every --lr-color token's consumer-overrides-first resolution. */
  [part='body'][data-dark-theme='true'] [part='pre'],
  [part='body'][data-dark-theme='true'] [part='pre'] span {
    color: var(--shiki-dark, inherit) !important;
    background-color: var(--shiki-dark-bg, transparent) !important;
  }
  /* Syntax color overrides. codeBlockTokenTransformer classifies each highlighted token into one
     data-token category and copies the light theme's color into --_lr-token-color. Each category
     reads its public property into --_lr-syntax; unset, that reference is invalid, so the theme's
     own light or dark color applies exactly as before. These rules repeat the selector weight of
     the dark-theme rule above plus one attribute, so an override wins in both themes. */
  [part='pre'] span[data-token] {
    color: var(--_lr-syntax, var(--_lr-token-color, inherit)) !important;
  }
  [part='body'][data-dark-theme='true'] [part='pre'] span[data-token] {
    color: var(--_lr-syntax, var(--shiki-dark, inherit)) !important;
  }
  [data-token='comment'] { --_lr-syntax: var(--comment-color); }
  [data-token='keyword'] { --_lr-syntax: var(--keyword-color); }
  [data-token='operator'] { --_lr-syntax: var(--operator-color); }
  [data-token='string'] { --_lr-syntax: var(--string-color); }
  [data-token='constant'] { --_lr-syntax: var(--constant-color); }
  [data-token='function'] { --_lr-syntax: var(--function-color); }
  [data-token='type'] { --_lr-syntax: var(--type-color); }
  [data-token='variable'] { --_lr-syntax: var(--variable-color); }
  [data-token='property'] { --_lr-syntax: var(--property-color); }
  [data-token='tag'] { --_lr-syntax: var(--tag-color); }
  [data-token='selector'] { --_lr-syntax: var(--selector-color); }
  [data-token='inserted'] { --_lr-syntax: var(--inserted-color); }
  [data-token='deleted'] { --_lr-syntax: var(--deleted-color); }
  [part='body'][data-dark-theme='true'] [part='pre'] .line-number,
  [part='body'][data-dark-theme='true'] [part='pre'] button.line-gutter {
    color: var(--lr-code-block-line-number-color, var(--lr-color-text-quiet)) !important;
  }
  [part='body'][data-dark-theme='true'] [part='pre'] [data-highlighted] {
    background: var(--lr-code-block-highlighted-line-bg, var(--lr-color-warning-quiet)) !important;
  }
  [part='limit'] {
    padding: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  @media (prefers-reduced-motion: reduce) {
    [part='toggle'] .chevron {
      transition: none !important;
    }
  }
`;
