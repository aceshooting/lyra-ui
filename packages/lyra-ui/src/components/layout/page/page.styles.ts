import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--lr-color-text);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="page"],
  [part~="body"],
  [part~="banner"],
  [part~="header"],
  [part~="subheader"],
  [part~="menu"],
  [part~="main"],
  [part~="aside"] {
    --_lr-page-aside-width: var(--aside-width, auto);
    --_lr-page-banner-height: var(--banner-height, calc(0 * var(--lr-size-1px)));
    --_lr-page-header-height: var(--header-height, calc(0 * var(--lr-size-1px)));
    --_lr-page-main-width: var(--main-width, 1fr);
    --_lr-page-menu-width: var(--menu-width, auto);
    --_lr-page-subheader-height: var(--subheader-height, calc(0 * var(--lr-size-1px)));
    --_lr-page-aside-w: var(--lr-page-aside-width, var(--_lr-page-aside-width));
    --_lr-page-banner-h: var(--lr-page-banner-height, var(--_lr-page-banner-height));
    --_lr-page-header-h: var(--lr-page-header-height, var(--_lr-page-header-height));
    --_lr-page-main-w: var(--lr-page-main-width, var(--_lr-page-main-width));
    --_lr-page-menu-w: var(--lr-page-menu-width, var(--_lr-page-menu-width));
    --_lr-page-subheader-h: var(--lr-page-subheader-height, var(--_lr-page-subheader-height));
  }

  [part~="page"] {
    --_lr-page-banner-measured-size: initial;
    --_lr-page-header-measured-size: initial;
    --_lr-page-subheader-measured-size: initial;
    --_lr-page-banner-offset: var(--_lr-page-banner-measured-size, var(--_lr-page-banner-h));
    --_lr-page-header-offset: var(--_lr-page-header-measured-size, var(--_lr-page-header-h));
    --_lr-page-subheader-offset: var(--_lr-page-subheader-measured-size, var(--_lr-page-subheader-h));
    --_lr-page-above-subheader: calc(var(--_lr-page-banner-offset) + var(--_lr-page-header-offset));
    --_lr-page-above-body: calc(var(--_lr-page-above-subheader) + var(--_lr-page-subheader-offset));
    --_lr-page-sticky-viewport: 100dvh;
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    min-block-size: 100dvh;
    overflow-x: clip;
    overflow-y: clip;
    background: var(--lr-color-surface);
  }

  :host([auto-sticky-offsets]) [part~="page"] {
    --_lr-page-sticky-viewport: 100dvb;
  }
  /* A zero length, never a percentage: the offsets feed the sticky menu and aside max-block-size,
     where a percentage against the indefinite body height would disable it entirely. */
  :host([auto-sticky-offsets][disable-sticky~="banner"]) [part~="page"] {
    --_lr-page-banner-offset: calc(0 * var(--lr-size-1px));
  }
  :host([auto-sticky-offsets][disable-sticky~="header"]) [part~="page"] {
    --_lr-page-header-offset: calc(0 * var(--lr-size-1px));
  }
  :host([auto-sticky-offsets][disable-sticky~="subheader"]) [part~="page"] {
    --_lr-page-subheader-offset: calc(0 * var(--lr-size-1px));
  }

  [part~="skip-to-content"] {
    position: fixed;
    inset-block-start: max(var(--lr-space-s), var(--lr-safe-area-top));
    inset-inline-start: max(
      var(--lr-space-s),
      var(--lr-safe-area-inline-start)
    );
    z-index: var(--lr-layer-toast);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    padding-inline: var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    opacity: 0;
    pointer-events: none;
    background: var(--lr-color-surface-overlay);
    color: var(--lr-color-text);
    box-shadow: var(--lr-shadow-m);
    text-decoration: none;
    transform: translateY(calc(-100% - var(--lr-space-l)));
    transition: var(--_lr-motion-animation, opacity var(--lr-transition-fast),
      transform var(--lr-transition-fast),
      background-color var(--lr-transition-fast));
    cursor: pointer;
  }
  [part~="skip-to-content"]:where(:hover) {
    background: var(
      --lr-page-skip-to-content-hover-bg,
      var(--lr-color-brand-quiet)
    );
    color: var(--lr-page-skip-to-content-hover-color, var(--lr-color-brand));
  }
  [part~="skip-to-content"]:where(:active) {
    background: var(
      --lr-page-skip-to-content-active-bg,
      ${activeFill('var(--lr-page-skip-to-content-hover-bg, var(--lr-color-brand-quiet))')}
    );
    color: var(--lr-page-skip-to-content-active-color, var(--lr-color-brand));
  }
  [part~="skip-to-content"]:where(:focus-visible) {
    opacity: 1;
    pointer-events: auto;
    ${focusRing}
    transform: none;
  }

  [part~="banner"],
  [part~="header"],
  [part~="subheader"],
  [part~="menu"],
  [part~="navigation-header"],
  [part~="navigation-footer"],
  [part~="main-header"],
  [part~="main-content"],
  [part~="main-footer"],
  [part~="aside"],
  [part~="footer"] {
    min-inline-size: 0;
    overflow-wrap: break-word;
  }

  [part~="banner"] {
    min-block-size: var(--_lr-page-banner-h);
  }
  [part~="header"] {
    position: var(--lr-page-header-position, static);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
    min-block-size: var(--_lr-page-header-h);
  }
  [part~="subheader"] {
    min-block-size: var(--_lr-page-subheader-h);
  }

  /* The stuck top regions sit on the sticky layer, above positioned page content (a later sibling
     at the content layer would otherwise win the tie, paint over the bar and take its clicks) and
     below dropdowns, popovers, modals and toasts. Menu and aside stay unlayered: they keep their
     own grid tracks and slide under these regions at the end of the body. */
  :host(:not([disable-sticky~="banner"])) [part~="banner"] {
    position: sticky;
    background: var(--lr-page-banner-bg, var(--lr-color-surface));
    inset-block-start: 0;
    z-index: var(--lr-layer-sticky);
  }
  :host(:not([disable-sticky~="header"])) [part~="header"] {
    position: var(--lr-page-header-position, sticky);
    background: var(--lr-page-header-bg, var(--lr-color-surface));
    inset-block-start: var(--_lr-page-banner-offset);
    z-index: var(--lr-layer-sticky);
  }
  :host(:not([disable-sticky~="subheader"])) [part~="subheader"] {
    position: sticky;
    background: var(--lr-page-subheader-bg, var(--lr-color-surface));
    inset-block-start: var(--_lr-page-above-subheader);
    z-index: var(--lr-layer-sticky);
  }

  .navigation-toggle-container {
    display: none;
    flex: 0 0 auto;
  }
  :host([view="mobile"]) .navigation-toggle-container:not([hidden]) {
    display: block;
  }
  [part~="navigation-toggle"] {
    display: inline-flex;
    ${iconHitTarget}
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  :host(:is([without-navigation-toggle], [disable-navigation-toggle])) [part~="navigation-toggle"] {
    display: none;
  }
  [part~="navigation-toggle"]:where(:hover),
  ::slotted([slot="navigation-toggle"]:hover:not(:disabled):not([disabled]):not([aria-disabled="true"])) {
    background: var(
      --lr-page-navigation-toggle-hover-bg,
      var(--lr-color-brand-quiet)
    );
    color: var(--lr-page-navigation-toggle-hover-color, var(--lr-color-brand));
  }
  [part~="navigation-toggle"]:where(:active),
  ::slotted([slot="navigation-toggle"]:active:not(:disabled):not([disabled]):not([aria-disabled="true"])) {
    background: var(
      --lr-page-navigation-toggle-active-bg,
      ${activeFill('var(--lr-page-navigation-toggle-hover-bg, var(--lr-color-brand-quiet))')}
    );
    color: var(--lr-page-navigation-toggle-active-color, var(--lr-color-brand));
  }
  [part~="navigation-toggle"]:where(:focus-visible),
  ::slotted([slot="navigation-toggle"]:focus-visible) {
    ${focusRing}
  }
  ::slotted([slot="navigation-toggle"]) {
    ${iconHitTarget}
    cursor: pointer;
  }
  [part~="navigation-toggle-icon"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }
  [part~="navigation-toggle-icon"] svg {
    display: block;
  }

  [part~="body"] {
    display: grid;
    flex: 1 1 auto;
    grid-template-areas: "menu navigation main aside";
    grid-template-columns:
      var(--_lr-page-menu-w)
      auto
      minmax(0, var(--_lr-page-main-w))
      var(--_lr-page-aside-w);
    min-inline-size: 0;
    align-items: stretch;
  }
  :host([navigation-placement="end"]) [part~="body"] {
    grid-template-areas: "menu main aside navigation";
    grid-template-columns:
      var(--_lr-page-menu-w)
      minmax(0, var(--_lr-page-main-w))
      var(--_lr-page-aside-w)
      auto;
  }

  [part~="menu"] {
    grid-area: menu;
    inline-size: var(--_lr-page-menu-w);
  }
  [part~="dialog-wrapper"],
  [part~="drawer"] {
    display: contents;
  }
  [part~="navigation"] {
    grid-area: navigation;
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }
  [part~="navigation"] > slot[name="navigation"] {
    flex: 1 1 auto;
  }
  [part~="main"] {
    grid-area: main;
    min-inline-size: 0;
    inline-size: var(--_lr-page-main-w);
    max-inline-size: 100%;
    outline: none;
  }
  :host([fill-main]) [part~="page"] {
    block-size: 100%;
  }
  :host([fill-main]) [part~="body"] {
    min-block-size: 0;
  }
  :host([fill-main]) [part~="main"],
  :host([fill-main]) [part~="main-content"] {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }
  :host([fill-main]) [part~="main-header"],
  :host([fill-main]) [part~="main-footer"] {
    flex: 0 0 auto;
  }
  :host([fill-main]) [part~="main-content"] {
    flex: 1 1 auto;
  }
  [part~="aside"] {
    grid-area: aside;
    inline-size: var(--_lr-page-aside-w);
    max-inline-size: 100%;
  }

  :host(:not([disable-sticky~="menu"])) [part~="menu"] {
    background: var(--lr-page-menu-bg, var(--lr-color-surface));
  }
  :host(:not([disable-sticky~="aside"])) [part~="aside"] {
    background: var(--lr-page-aside-bg, var(--lr-color-surface));
  }

  :host(:not([disable-sticky~="menu"])) [part~="menu"],
  :host(:not([disable-sticky~="aside"])) [part~="aside"] {
    position: sticky;
    inset-block-start: var(--_lr-page-above-body);
    align-self: start;
    max-block-size: calc(var(--_lr-page-sticky-viewport) - var(--_lr-page-above-body));
    overflow-y: auto;
    overflow-x: clip;
  }

  :host([view="mobile"]) [part~="body"] {
    display: flex;
    flex-direction: column;
  }
  :host([view="mobile"]) [part~="main"] {
    flex: 1 0 auto;
  }
  :host([view="mobile"][fill-main]) [part~="main"] {
    flex: 1 1 auto;
    min-block-size: 0;
  }
  :host([view="mobile"]) [part~="menu"],
  :host([view="mobile"]) [part~="main"],
  :host([view="mobile"]) [part~="aside"] {
    inline-size: 100%;
  }
  :host([view="mobile"]) [part~="dialog-wrapper"] {
    position: fixed;
    inset: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-modal));
    display: block;
    visibility: hidden;
    pointer-events: none;
    background: transparent;
    transition: var(--_lr-motion-animation, background-color var(--lr-transition-base),
      visibility var(--lr-transition-base));
  }
  :host([view="mobile"]:is([without-navigation-toggle], [disable-navigation-toggle]):not([nav-open])) [part~="dialog-wrapper"] {
    display: none !important;
  }
  :host([view="mobile"][nav-open]) [part~="dialog-wrapper"] {
    visibility: visible;
    pointer-events: auto;
    background: var(--lr-page-navigation-backdrop-bg, var(--lr-color-overlay));
    transition: var(--_lr-motion-animation, background-color var(--lr-transition-base), visibility 0s);
  }
  :host([view="mobile"]) [part~="drawer"] {
    position: absolute;
    inset-block: 0;
    display: flex;
    flex-direction: column;
    inline-size: min(var(--lr-size-18rem), calc(100% - var(--lr-space-l)));
    max-inline-size: 100%;
    min-inline-size: 0;
    padding-block-start: var(--lr-safe-area-top);
    padding-block-end: var(--lr-safe-area-bottom);
    padding-inline-start: var(--lr-safe-area-inline-start);
    padding-inline-end: var(--lr-safe-area-inline-end);
    /* Shared modal surface family behind the component hooks, like lr-drawer. */
    background: var(
      --lr-page-navigation-drawer-bg,
      var(--lr-overlay-surface, var(--lr-color-surface-container-highest))
    );
    box-shadow: var(
      --lr-page-navigation-drawer-shadow,
      var(--lr-overlay-shadow-modal, var(--lr-shadow-l))
    );
    overflow-y: auto;
    overflow-x: clip;
    transition: var(--_lr-motion-animation, transform var(--lr-transition-base));
  }
  /* Start is also the edge while navigation-placement is absent or unsupported. */
  :host([view="mobile"]:not([navigation-placement="end"])) [part~="drawer"] {
    inset-inline-start: 0;
  }
  :host([view="mobile"][navigation-placement="end"]) [part~="drawer"] {
    inset-inline-end: 0;
  }
  :host(
      [view="mobile"]:not([nav-open]):not([navigation-placement="end"]):not(
          :dir(rtl)
        )
    )
    [part~="drawer"],
  :host([view="mobile"]:not([nav-open])[navigation-placement="end"]:dir(rtl))
    [part~="drawer"] {
    transform: translateX(-100%);
  }
  :host(
      [view="mobile"]:not([nav-open])[navigation-placement="end"]:not(:dir(rtl))
    )
    [part~="drawer"],
  :host([view="mobile"]:not([nav-open]):not([navigation-placement="end"]):dir(rtl))
    [part~="drawer"] {
    transform: translateX(100%);
  }
  :host([view="mobile"][nav-open]) [part~="drawer"] {
    transform: none;
  }
  :host([view="mobile"]) [part~="navigation"] {
    flex: 1 1 auto;
    min-block-size: 0;
  }

  /* Forced colors drop the drawer shadow and flatten its fill and the backdrop to Canvas, so a
     system-colour edge keeps the open drawer distinguishable from the page behind it. */
  @media (forced-colors: active) {
    :host([view="mobile"]) [part~="drawer"] {
      border-inline: var(--lr-border-width-thin) solid CanvasText;
    }
  }
  /* The skip link takes the pointer only while it has the focus ring, so its fill shows the hover. */
  @media (forced-colors: active) {
    [part~="skip-to-content"]:hover {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
    [part~="skip-to-content"]:active {
      forced-color-adjust: none;
      background: HighlightText;
      color: Highlight;
    }
  }
  ${forcedColorsInteractiveOutline('[part~="navigation-toggle"]')}

  ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
  }

`;
