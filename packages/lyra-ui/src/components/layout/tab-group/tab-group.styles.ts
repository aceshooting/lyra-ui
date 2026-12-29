import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { visuallyHidden } from '../../../internal/a11y.styles.js';
import {
  forcedColorsInteractiveOutline,
  forcedColorsPart,
} from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, focusRingInsetOffset, focusRingInwardOffset, focusRingShorthandInsetPastFrame, focusRingOffsetFrom, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css, unsafeCSS } from 'lit';
import { tag } from '../../../internal/prefix.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

/** A served tab link (static-fallback) takes the box and the states of the group's own tab, so the
 *  strip looks the same before and after hydration. */
const servedTab = (state = '') => unsafeCSS(`slot[name="nav"]::slotted(${tag('tab')}${state})`);
const SERVED_ACTIVE = '[active]';
const SERVED_IDLE = '[href]:not([active], [disabled], [href=""])';

export const styles = css`
  :host {
    ${blockHost}
    min-block-size: 0;
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="tablist"],
  [part~="scroll-button"],
  [part~="tab"],
  [part~="active-tab-indicator"],
  [part~="nav-start"],
  [part~="nav-end"] {
    --_lr-tg-track-w: var(--track-width, var(--lr-tab-group-track-width, var(--lr-border-width-thin)));
    --_lr-tg-track: var(--_lr-tg-track-w) solid var(--track-color, var(--lr-color-border-subtle));
    --_lr-tg-indicator: var(--indicator-color, var(--lr-tab-group-indicator-color, var(--lr-color-brand)));
    --_lr-tg-nav-gap: var(--lr-tab-group-nav-slot-gap, var(--lr-space-m));
  }
  :host([without-panels]) ::slotted(${unsafeCSS(tag('tab-panel'))}) { display: none; }
  [part~="base"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-tab-group-gap, var(--lr-space-s));
    min-inline-size: 0;
    min-block-size: 0;
    /* One token for both: "auto" is no valid maximum, which then falls back to none. */
    max-block-size: var(--lr-tab-group-block-size, 100%);
    block-size: var(--lr-tab-group-block-size, 100%);
  }
  /* Tablist plus its two overflow controls: an own row lets the controls flank the scroll
     container without becoming children of role="tablist", whose only legal children are tabs.
     min-inline-size: 0 lets the tablist shrink below its content width and scroll at all. */
  [part="nav"] {
    /* The body absorbs block-axis overflow without hiding the horizontal tab strip. */
    flex: none;
    position: relative;
    display: flex;
    align-items: stretch;
    justify-content: var(--lr-tab-group-nav-justify, normal);
    min-inline-size: 0;
    min-block-size: 0;
    background: var(--lr-tab-group-nav-bg, transparent);
    border: var(--lr-tab-group-nav-border, none);
    border-block-end: var(--lr-tab-group-nav-border-block-end, var(--lr-tab-group-nav-border, none));
    border-radius: var(--lr-tab-group-nav-radius, 0);
    padding: var(--lr-tab-group-nav-padding, 0);
    box-shadow: var(--lr-tab-group-nav-shadow, none);
  }
  :where([part="nav-start"], [part="nav-end"]) {
    display: flex;
    flex: none;
    align-items: center;
  }
  :where([part="nav-start"]) ::slotted(*) {
    margin-inline-end: var(--_lr-tg-nav-gap);
  }
  :where([part="nav-end"]) ::slotted(*) {
    margin-inline-start: var(--_lr-tg-nav-gap);
  }
  /* Keep descriptor CSS measurable without painting, accepting input, or extending scrollable
     document bounds. This box introduces no containment or container-query context. */
  [data-descriptor-staging] {
    position: absolute;
    inset: 0;
    overflow: clip;
    opacity: 0;
    pointer-events: none;
  }
  [part~="tablist"] {
    display: flex;
    align-items: stretch;
    flex-wrap: var(--lr-tab-group-tablist-wrap, nowrap);
    gap: var(--lr-tab-group-tablist-gap, var(--lr-space-m));
    border-block-end: var(--_lr-tg-track);
    overflow-x: auto;
    overflow-y: hidden;
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  /* Safe alignment keeps inline-start reachable before overflow measurement, including RTL. */
  [part~="tablist"]:where([data-horizontal]:not([data-scroll-start], [data-scroll-end])) {
    justify-content: safe var(--lr-tab-group-tablist-justify);
  }
  :host([overflow="wrap"]:not([placement="start"], [placement="end"])) [part~="tablist"] {
    flex-wrap: var(--lr-tab-group-tablist-wrap, wrap);
    overflow-x: visible;
    overflow-y: visible;
    mask-image: none;
  }
  [part~="tablist"][data-menu-mode] {
    flex-wrap: nowrap;
    overflow: clip;
    position: relative;
    mask-image: none;
  }
  [data-menu-mode] > :is(button, a) {
    flex: none;
    inline-size: max-content;
  }
  /* Keep slotted rich content in the same measurement context as visible tabs. */
  [data-menu-mode] > [data-measure-only] {
    position: absolute;
    inset-inline-end: 100%;
    inset-block-start: 0;
    clip-path: inset(50%);
    pointer-events: none;
  }
  [part="overflow-trigger"], [part="overflow-item"] {
    ${iconHitTarget}
    text-decoration: none;
    appearance: none;
    font: inherit;
    color: var(--lr-color-text);
    background: transparent;
    border: none;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  [part="overflow-trigger"] {
    position: relative;
    margin-inline-start: auto;
    padding: var(--lr-tab-group-tab-padding, var(--lr-space-s) var(--lr-space-xs));
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-medium);
  }
  [part="overflow-trigger"]:where([aria-selected="true"], [data-current-overflow]) {
    color: var(--lr-tab-group-selected-color, var(--lr-color-brand));
  }
  [part="overflow-trigger"][data-drawer-trigger] {
    display: inline-flex;
    ${iconCentring}
    margin-inline: 0 auto;
  }
  /* Keep the native tablist usable while the optional drawer module loads or is unavailable. */
  [part="overflow-drawer"]:not(:defined) { display: contents; }
  [data-drawer-trigger]:has(+ [part="overflow-drawer"]:not(:defined)) { display: none; }
  [part="overflow-drawer"]:defined > [part~="tablist"] {
    flex-direction: column;
    border: 0;
    overflow: visible;
  }
  [part="overflow-drawer"] [part="tab"] {
    justify-content: start;
    text-align: start;
  }
  [part="overflow-trigger"] [part="active-tab-indicator"] { inset-block-end: 0; }
  :host([placement="bottom"]) [part="overflow-trigger"] [part="active-tab-indicator"] { inset-block-start: 0; }
  [part="overflow-menu"] {
    position: fixed;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    overflow: auto;
    max-inline-size: var(--lr-positioner-available-inline-size, 100vi);
    max-block-size: var(--lr-positioner-available-block-size, 100vb);
    background: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    padding: var(--lr-space-xs);
  }
  [part="overflow-item"] {
    display: grid;
    align-items: center;
    inline-size: 100%;
    text-align: start;
    overflow-wrap: anywhere;
    padding: var(--lr-space-xs) var(--lr-space-s);
  }
  .overflow-item-label,
  .overflow-item-reserve {
    grid-area: 1 / 1;
    min-inline-size: 0;
  }
  .overflow-item-reserve {
    visibility: hidden;
    pointer-events: none;
    user-select: none;
    font-weight: var(--lr-font-weight-bold);
  }
  .overflow-item-reserve::after {
    content: attr(data-label);
  }
  [part="overflow-item"]:where(:is([aria-checked="true"], [aria-current="page"])) { font-weight: var(--lr-font-weight-bold); }
  [part="overflow-item"]:where(:disabled) {
    ${disabledControl}
  }
  [part="overflow-trigger"]:where(:hover),
  [part="overflow-item"]:where(:hover:not(:disabled)) {
    background: var(--lr-color-surface-raised);
  }
  [part="overflow-trigger"]:where(:active),
  [part="overflow-item"]:where(:active:not(:disabled)) {
    background: ${activeFill('transparent')};
  }
  [part="overflow-trigger"]:focus-visible,
  [part="overflow-item"]:focus-visible {
    ${focusRingInwardOffset}
  }
  /* The leading scroll control is present only on horizontal strips using custom controls. */
  :where([part~="scroll-button"]) + [part~="tablist"] {
    scrollbar-width: none;
  }
  :where([part~="scroll-button"]) + [part~="tablist"]::-webkit-scrollbar {
    display: none;
  }
  :where([part~="scroll-button"]) {
    /* Never shrinks: at the narrow allocations that cause overflow, a shrinkable control would be
       squeezed through the WCAG 2.5.8 floor. */
    flex: 0 0 auto;
    display: inline-grid;
    inline-size: var(--lr-icon-button-size);
    ${iconHitTarget}
    padding: 0;
    appearance: none;
    text-decoration: none;
    background: none;
    border: none;
    font: inherit;
    /* Continues the tablist's own rule so the line under the strip runs unbroken edge to edge. */
    border-block-end: var(--_lr-tg-track);
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  /* Out of layout, and the accessibility tree with it, until ScrollOverflowController measures
     real overflow -- the same measurement gating the edge fade, so the two affordances cannot
     disagree. :has() on the wrapper is what lets the *preceding* control react to the tablist's
     state attribute: CSS has no previous-sibling combinator. :where() zeroes the qualifier,
     leaving (0,1,0) -- the base [part~='scroll-button'] rule's weight, so source order alone
     decides. */
  :where([part="nav"]:not(:has([part~="tablist"][data-scroll-overflow])))
    [part~="scroll-button"] {
    display: none;
  }
  /* fixed-scroll-controls keeps an exhausted control in place as a no-op; it reads as unavailable
     and takes none of the pointer states below. */
  :where([part~="scroll-button"][data-inactive]) {
    ${disabledControl}
  }
  /* Same treatment as [part="tab"], so the controls read as part of the strip, not as two foreign
     buttons bolted to its ends. */
  :where([part~="scroll-button"]):where(:hover:not([data-inactive])) {
    color: var(--lr-tab-group-scroll-button-hover-color, var(--lr-color-text));
  }
  :where([part~="scroll-button"]):where(:active:not([data-inactive])),
  :where([part~="scroll-button"]):where([data-pressed]:not([data-inactive])) {
    background: var(
      --lr-tab-group-scroll-button-active-bg,
      ${activeFill('transparent')}
    );
    color: var(--lr-tab-group-scroll-button-active-color, var(--lr-color-text));
  }
  /* The controls are tabindex="-1", so focus is script-only -- but it must still be visible. */
  [part~="scroll-button"]:focus-visible {
    ${focusRingInwardOffset}
    border-radius: var(--lr-radius);
  }
  [part="scroll-button-glyph"] {
    display: inline-flex;
    align-items: center;
  }
  /* internal/icons.ts ships one direction-free chevron pointing right; the *wrapping part* points
     it, never the svg. LTR: start points left, end right. RTL: flex mirrors the whole row, so
     inline-start is physically rightward and the mirror moves between the controls rather than
     being added to both. */
  [part~="scroll-button-start"] [part="scroll-button-glyph"] {
    transform: scaleX(-1);
  }
  :host(:dir(rtl)) [part~="scroll-button-start"] [part="scroll-button-glyph"] {
    transform: none;
  }
  :host(:dir(rtl)) [part~="scroll-button-end"] [part="scroll-button-glyph"] {
    transform: scaleX(-1);
  }
  /* The tab close action renders only a glyph; it shows once keyboard focus reaches it. */
  [data-close-tab] {
    display: inline-flex;
    ${iconCentring}
    ${iconHitTarget}
    align-self: start;
    padding: 0;
    appearance: none;
    border: none;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  [data-close-tab]:hover {
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text);
  }
  [data-close-tab]:active {
    background: ${activeFill('transparent')};
    color: var(--lr-color-text);
  }
  [data-close-tab]:focus-visible {
    ${focusRing}
  }
  [data-close-tab]:not(:focus) {
    ${visuallyHidden}
  }
  [part="tab"],
  ${servedTab()} {
    position: relative;
    appearance: none;
    text-decoration: none;
    --_lr-tab-group-tab-resting-bg: transparent;
    background: var(--_lr-tab-group-tab-resting-bg);
    border: none;
    border-radius: var(--lr-tab-group-tab-radius, 0);
    /* Sits over the tablist's own border-block-end so the selected accent underline replaces it
       pixel for pixel. */
    border-block-end: var(--lr-border-width-medium) solid transparent;
    margin-block-end: calc(-1 * var(--_lr-tg-track-w));
    padding: var(--lr-tab-group-tab-padding, var(--lr-space-s) var(--lr-space-xs));
    min-inline-size: var(--lr-size-1-5rem);
    min-block-size: var(--lr-tab-group-tab-min-block-size, auto);
    font: inherit;
    font-size: var(--lr-tab-group-tab-font-size, inherit);
    font-weight: var(--lr-font-weight-medium);
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    flex: var(--lr-tab-group-tab-flex, 0 0 auto);
    justify-content: var(--lr-tab-group-tab-justify, normal);
    white-space: var(--lr-tab-group-tab-white-space, nowrap);
    max-inline-size: var(--lr-tab-group-tab-max-inline-size, none);
    /* Rich lr-tab content and its optional close action share one flex row. */
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  /* An uncapped label is as wide as its content, so this cuts nothing until a tab is narrower. Only
     the inline axis clips: a badge or marker may still stand above the label. */
  [data-tab-label] {
    min-inline-size: 0;
    overflow-x: clip;
    text-overflow: ellipsis;
  }
  /* Its own hook, not the shared --lr-color-text token: recoloring the selected tab must never
     repaint hovered-unselected tabs. :where() leaves only :hover, so this is (0,1,0), below the
     [part='tab'][aria-selected='true'] rule's (0,2,0) further down -- the selected tab keeps its
     own colour under the pointer. */
  :where([part="tab"]):hover:where(:not([aria-disabled="true"])),
  ${servedTab(`${SERVED_IDLE}:hover`)} {
    color: var(--lr-tab-group-hover-color, var(--lr-color-text));
  }
  :where([part="tab"]:not(:is([aria-selected="true"], [aria-current="page"]), [aria-disabled="true"])):hover,
  ${servedTab(`${SERVED_IDLE}:hover`)} {
    background: var(--lr-tab-group-tab-hover-bg, transparent);
  }
  /* Press mixes the tab's resting fill towards the theme's mix partner. */
  :where([part="tab"]):active:where(:not([aria-disabled="true"])),
  ${servedTab(`${SERVED_IDLE}:active`)} {
    background: var(
      --lr-tab-group-active-bg,
      ${activeFill('var(--_lr-tab-group-tab-resting-bg)')}
    );
    color: var(
      --lr-tab-group-active-color,
      var(--lr-tab-group-hover-color, var(--lr-color-text))
    );
  }
  /* Only a tab that is not the current one has the hover fill, so only its press steps from it;
     the selected tab keeps pressing from its own selected fill above. */
  :where([part="tab"]:not(:is([aria-selected="true"], [aria-current="page"]), [aria-disabled="true"])):active,
  ${servedTab(`${SERVED_IDLE}:active`)} {
    background: var(
      --lr-tab-group-active-bg,
      ${activeFill('var(--lr-tab-group-tab-hover-bg, var(--_lr-tab-group-tab-resting-bg))')}
    );
  }
  /* Inline var() fallbacks rather than :host-declared properties: a :host declaration would shadow
     a value a consumer set on an ancestor. Unset, each falls back to the token the rule used
     before the hooks existed, so the rendering is unchanged. */
  [part="tab"]:is([aria-selected="true"], [aria-current="page"]),
  ${servedTab(SERVED_ACTIVE)} {
    --_lr-tab-group-tab-resting-bg: var(--lr-tab-group-tab-selected-bg, transparent);
    color: var(--lr-tab-group-selected-color, var(--lr-color-brand));
    border-block-end-color: var(--_lr-tg-indicator);
  }
  [part="active-tab-indicator"] {
    position: absolute;
    inset-inline: 0;
    inset-block-end: calc(-1 * var(--lr-border-width-medium));
    block-size: var(--lr-border-width-medium);
    background: var(--_lr-tg-indicator);
    pointer-events: none;
  }
  ${servedTab(':is(:not([href]), [href=""])')} {
    cursor: default;
  }
  [part="tab"][aria-disabled="true"],
  ${servedTab('[disabled]')} {
    cursor: not-allowed;
    /* pointer-events: none matches the click handler, which already no-ops on a disabled tab. */
    pointer-events: none;
    opacity: var(--lr-opacity-disabled);
  }
  /* The tablist scrolls on both axes and every tab touches its block edges, so an outer ring would
     lose its top and bottom. The ring is drawn inside, stepped past the hairline the tab overhangs
     onto the tablist's clipped rule. */
  [part="tab"]:focus-visible {
    ${focusRingShorthandInsetPastFrame}
    border-radius: var(--lr-tab-group-tab-radius, var(--lr-radius));
  }
  [part="panel"] {
    min-inline-size: 0;
    padding: var(
      --lr-tab-group-panel-padding,
      var(--lr-tab-group-panel-padding-block-start, var(--lr-space-xs)) 0 0 0
    );
    overflow-wrap: break-word;
  }
  [part="body"] {
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: 0;
    overflow: var(--lr-tab-group-body-overflow, auto);
  }
  :host([fill-body]) [part="body"] {
    overflow: clip;
  }
  :host([fill-body]) [part="panel"] {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    min-block-size: 0;
  }
  :host([fill-body]) [part="panel"] ::slotted(${unsafeCSS(tag('tab-panel'))}) {
    --_lr-tab-panel-block-size: 100%;
    --_lr-tab-panel-overflow: auto;
    block-size: 100%;
    box-sizing: border-box;
  }
  /* static-fallback, before hydration: the fragment's panel shows next to the active one, and every
     panel shows on paper and where no script will run. */
  [data-static] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
  }
  [data-static] ::slotted(${unsafeCSS(tag('tab-panel'))}:target) {
    display: block;
  }
  @media print, (scripting: none) {
    [data-static] ::slotted(${unsafeCSS(tag('tab-panel'))}) {
      display: block;
    }
    :host([fill-body]) [part="body"]:has(> [data-static]) {
      overflow: auto;
    }
    :host([fill-body]) [part="panel"][data-static] ::slotted(${unsafeCSS(tag('tab-panel'))}) {
      flex: none;
      block-size: auto;
    }
  }
  /* no-pressed-state: the panel is a container for slotted content, not a target -- :active also
     matches the ancestors of whatever was pressed, so clicking any control inside would flash this
     outline around the whole panel. */
  [part="panel"]:hover:not(:focus-visible) {
    outline-width: var(
      --lr-tab-group-panel-hover-outline-width,
      var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))
    );
    outline-style: var(--lr-tab-group-panel-hover-outline-style, solid);
    outline-color: var(
      --lr-tab-group-panel-hover-outline-color,
      var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))
    );
    ${focusRingOffsetFrom('--lr-tab-group-panel-hover-outline-offset')}
    border-radius: var(--lr-radius);
  }
  /* The panel fills the scrolling body edge to edge, so its focus ring is drawn inside. */
  [part="panel"]:focus-visible {
    ${focusRingInsetOffset}
    border-radius: var(--lr-radius);
  }

  /* Placement: the base flex direction moves the strip relative to the panels. start/end are
     logical, so row/row-reverse mirror under RTL with no :dir() rule; a vertical strip trades its
     block-end rule for the matching inline-end one. */
  :host([placement="bottom"]) [part~="base"] {
    flex-direction: column-reverse;
  }
  :host([placement="bottom"]) [part~="tablist"],
  :host([placement="bottom"]) [part~="scroll-button"] {
    border-block-end: none;
    border-block-start: var(--_lr-tg-track);
  }
  /* Mirrors the top strip: the tab overhangs the rule on the panel side by the track width, and the
     selected border plus its indicator paint the part of that edge the tablist does not clip. */
  :host([placement="bottom"]) [part="tab"],
  :host([placement="bottom"]) ${servedTab()} {
    border-block-end: none;
    border-block-start: var(--lr-border-width-medium) solid transparent;
    margin-block-end: 0;
    margin-block-start: calc(-1 * var(--_lr-tg-track-w));
  }
  :host([placement="bottom"]) [part="tab"]:is([aria-selected="true"], [aria-current="page"]),
  :host([placement="bottom"]) ${servedTab(SERVED_ACTIVE)} {
    border-block-start-color: var(--_lr-tg-indicator);
  }
  :host([placement="bottom"]) [part="active-tab-indicator"] {
    inset-block-start: calc(-1 * var(--lr-border-width-medium));
    inset-block-end: auto;
  }
  /* A vertical strip renders no scroll controls. Its nav keeps natural width for short labels, may
     shrink, and is capped so one unbroken label cannot consume the panel's entire allocation.
     Inline fallback so consumers can set it on the group or an ancestor. */
  :host([placement="start"]) [part="nav"],
  :host([placement="end"]) [part="nav"] {
    flex-direction: column;
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: var(
      --lr-tab-group-vertical-nav-max-inline-size,
      var(--lr-size-12rem)
    );
    max-block-size: 100%;
  }
  :host(:is([placement="start"], [placement="end"])) :where([part="nav-start"], [part="nav-end"]) {
    flex-direction: column;
  }
  :host(:is([placement="start"], [placement="end"])) :where([part="nav-start"]) ::slotted(*) {
    margin-inline-end: 0;
    margin-block-end: var(--_lr-tg-nav-gap);
  }
  :host(:is([placement="start"], [placement="end"])) :where([part="nav-end"]) ::slotted(*) {
    margin-inline-start: 0;
    margin-block-start: var(--_lr-tg-nav-gap);
  }
  :host([placement="start"]) [part~="base"],
  :host([placement="end"]) [part~="base"] {
    flex-direction: row;
    align-items: stretch;
  }
  :host([placement="end"]) [part~="base"] {
    flex-direction: row-reverse;
  }
  :host([placement="start"]) [part~="tablist"],
  :host([placement="end"]) [part~="tablist"] {
    flex-direction: column;
    align-items: stretch;
    flex: 1 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-tab-group-tablist-gap, var(--lr-space-2xs));
    overflow-x: hidden;
    overflow-y: auto;
    min-block-size: 0;
    max-block-size: 100%;
    border-block-end: none;
  }
  /* Deliberately single-line: clipping the visual label keeps a compact side rail, and the full
     label stays the tab's accessible name. Reserve the active inline border edge on unselected
     vertical tabs so selection toggles only paint its colour instead of shifting the box by 3px. */
  :host([placement="start"]) [part="tab"],
  :host([placement="end"]) [part="tab"],
  :host(:is([placement="start"], [placement="end"])) ${servedTab()} {
    min-inline-size: var(--lr-size-1-5rem);
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    border-block-end: none;
    margin-block-end: 0;
  }
  :host([placement="start"]) [part="tab"],
  :host([placement="start"]) ${servedTab()} {
    border-inline-end: var(--lr-border-width-thick) solid transparent;
  }
  :host([placement="end"]) [part="tab"],
  :host([placement="end"]) ${servedTab()} {
    border-inline-start: var(--lr-border-width-thick) solid transparent;
  }
  :host([placement="start"]) [data-tab-label],
  :host([placement="end"]) [data-tab-label] {
    display: block;
    flex: 1 1 auto;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  :host([placement="start"]) [part~="tablist"] {
    border-inline-end: var(--_lr-tg-track);
  }
  :host([placement="end"]) [part~="tablist"] {
    border-inline-start: var(--_lr-tg-track);
  }
  /* The edge fade measures inline overflow; a vertical strip scrolls in block, so the mask would
     dim the wrong ends. */
  :host([placement="start"]) [part~="tablist"][data-scroll-overflow],
  :host([placement="end"]) [part~="tablist"][data-scroll-overflow] {
    mask-image: none;
  }
  /* The selected-tab indicator runs along whichever edge the panels are on. */
  :host([placement="start"]) [part="tab"]:is([aria-selected="true"], [aria-current="page"]),
  :host([placement="end"]) [part="tab"]:is([aria-selected="true"], [aria-current="page"]),
  :host(:is([placement="start"], [placement="end"])) ${servedTab(SERVED_ACTIVE)} {
    box-shadow: none;
    border-block-end-color: transparent;
  }
  :host([placement="start"]) [part="tab"]:is([aria-selected="true"], [aria-current="page"]),
  :host([placement="start"]) ${servedTab(SERVED_ACTIVE)} {
    border-inline-end-color: var(--_lr-tg-indicator);
  }
  :host([placement="end"]) [part="tab"]:is([aria-selected="true"], [aria-current="page"]),
  :host([placement="end"]) ${servedTab(SERVED_ACTIVE)} {
    border-inline-start-color: var(--_lr-tg-indicator);
  }
  :host([placement="start"]) [part="active-tab-indicator"] {
    inset-block: 0;
    inset-inline: auto calc(-1 * var(--lr-border-width-thick));
    inline-size: var(--lr-border-width-thick);
    block-size: auto;
  }
  :host([placement="end"]) [part="active-tab-indicator"] {
    inset-block: 0;
    inset-inline: calc(-1 * var(--lr-border-width-thick)) auto;
    inline-size: var(--lr-border-width-thick);
    block-size: auto;
  }
  :host([placement="start"]) [part="panel"],
  :host([placement="end"]) [part="panel"] {
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  @media (hover: none), (pointer: coarse) {
    [part="tab"],
    :host([placement="start"]) [part="tab"],
    :host([placement="end"]) [part="tab"],
    ${servedTab()},
    :host(:is([placement="start"], [placement="end"])) ${servedTab()} {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--lr-tab-group-tab-min-block-size, var(--_lr-touch-target-min));
    }
  }
  ${forcedColorsPart('[part="tab"]:is([aria-selected="true"], [aria-current="page"]):not([aria-disabled="true"]), [part="overflow-trigger"]:is([aria-selected="true"], [data-current-overflow]):not(:disabled), [part="overflow-item"]:is([aria-checked="true"], [aria-current="page"]):not(:disabled)', { insetFocus: true })}
  ${forcedColorsInteractiveOutline('[part="tab"]:not([aria-selected="true"], [aria-current="page"], [aria-disabled="true"]), [part="overflow-trigger"]:not([aria-selected="true"], [data-current-overflow], :disabled), [part="overflow-item"]:not(:disabled, [aria-checked="true"], [aria-current="page"]), [part~="scroll-button"]:not([data-inactive])')}
  @media (forced-colors: active) {
    ${servedTab(SERVED_ACTIVE)} {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
    ${servedTab(`${SERVED_ACTIVE}:not(:focus-within)`)} {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    ${servedTab(`${SERVED_IDLE}:hover`)} {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part="tab"][aria-disabled="true"],
    ${servedTab('[disabled]')},
    [part="overflow-item"]:disabled,
    [part~="scroll-button"][data-inactive] {
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }
    [part="tab"][aria-disabled="true"]:is([aria-selected="true"], [aria-current="page"]),
    [part="overflow-item"]:disabled:is([aria-checked="true"], [aria-current="page"]) {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  @media print {
    [part="nav"] {
      display: none;
    }
  }
`;
