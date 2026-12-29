import { css, type CSSResultGroup } from 'lit';
import { themedScrollbar } from '../../../internal/themed-scrollbar.styles.js';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';

export const styles: CSSResultGroup = [css`
  /* --_lr-menu-max-inline-size is the ceiling hook's sanitising indirection. It is REGISTERED, as
     <length-percentage> with a 100% initial value and inherits: false, by registerMenuWidthScale()
     in menu.class.ts -- from script, because an @property rule inside a shadow-root stylesheet
     registers nothing in any current engine (verified: the rule parses and is then ignored, which
     is exactly the silently-inert CSS this library refuses to ship). The registration is what
     makes the guarantee below true. --lr-menu-max-inline-size takes a length or a percentage, but
     "none" is what every sibling width hook in this library takes as "uncap", so it is the first
     value a consumer reaches for -- and read straight into the min() below, "none" is not a valid
     min() term: the whole declaration is invalid at computed-value time and max-inline-size falls
     back to its initial value, which IS none, discarding the viewport clamp and the container
     allocation along with the hook. Assigned to the registered name first, an out-of-syntax value
     is invalid at computed-value time for that name alone and computes to its 100% initial value,
     which is precisely the "uncap to the container" the consumer meant. */
  :host {
    position: relative;
    display: flex;
    flex-direction: column;
    /* Both width names are read ONLY through these var() fallbacks and are never declared by the
       component, so a value set on an ancestor theme wrapper or on :root still reaches the menu.
       They move as a pair: the 10rem floor used to be unreachable too, so capping a menu narrower
       than 10rem did nothing at all, and a max name on its own would have shipped half-working.
       The viewport clamp and the 100% allocation term stay outside the hook deliberately -- they
       are overflow safety, not a style choice, so no value of the hook can make a menu wider than
       its container or the viewport. Take 100% or none to uncap to the container. */
    --_lr-menu-max-inline-size: var(--lr-menu-max-inline-size, var(--lr-size-20rem));
    min-inline-size: min(
      var(--lr-menu-min-inline-size, var(--lr-size-10rem)),
      var(--lr-popover-viewport-clamp),
      100%
    );
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--_lr-menu-max-inline-size),
      100%
    );
    /* The shared overlay-surface family (internal/overlay-surface.styles.ts): a standalone menu is
       a floating surface, and it now retints with every other popup instead of with the page. */
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--lr-color-surface-container-high));
    ${overlaySurface}
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part='list'] {
    --_lr-menu-max-b: var(--lr-menu-max-block-size, var(--lr-size-20rem));
  }
  /* A dropdown supplies the visible surface; a submenu supplies the private surface below. */
  :host([data-contained]),
  :host([data-submenu]) {
    display: contents;
    min-inline-size: 0;
    max-inline-size: none;
    background: transparent;
    border: 0;
  }
  .submenu-surface {
    position: fixed;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    display: flex;
    flex-direction: column;
    /* The submenu is this same component's own floating surface, so it answers to the same two
       public names -- a consumer who narrows lr-menu and finds its submenus still 20rem wide has
       been given half a hook. It re-assigns the sanitising registered name rather than inheriting
       the host's copy -- that name is registered with inherits: false precisely so the fallback is
       a deterministic 100% here rather than whatever an ancestor menu happened to carry. */
    --_lr-menu-max-inline-size: var(--lr-menu-max-inline-size, var(--lr-size-20rem));
    --_lr-menu-max-b: var(--lr-menu-max-block-size, var(--lr-size-20rem));
    min-inline-size: min(
      var(--lr-menu-min-inline-size, var(--lr-size-10rem)),
      var(--lr-popover-viewport-clamp),
      var(--lr-positioner-available-inline-size, 100vw)
    );
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--_lr-menu-max-inline-size),
      var(--lr-positioner-available-inline-size, 100vw)
    );
    /* Same block-size cap as the list below, so a raised --lr-menu-max-block-size is not clipped
       by the submenu's own surface. */
    max-block-size: min(
      var(--_lr-menu-max-b),
      var(--lr-positioner-available-block-size, var(--_lr-menu-max-b))
    );
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--lr-color-surface-container-high));
    ${overlaySurface}
    /* Anchored overlay: a positioner-placed submenu floating over page content, on the same
       elevation tier as every other anchored popup. */
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    /* Retain layout during the outgoing transition. Once it settles, the paired [hidden] rule
       above removes the closed surface from layout so its stale placed position cannot enlarge
       an ancestor's scrollable overflow (see menu.class.ts's presentationHidden). */
    visibility: hidden;
    opacity: 0;
    transform: translateY(var(--lr-size-neg-0-25rem));
    transition: var(--_lr-motion-animation, opacity var(--lr-transition-fast),
      transform var(--lr-transition-fast), visibility var(--lr-transition-fast));
  }
  /* --submenu-offset counts away from the parent row on the side where the submenu really opened.
     Above or below it, a negative offset closes the gap but never covers the row. */
  .submenu-surface[data-side='right'] {
    translate: calc(var(--_lr-menu-item-submenu-distance, 0px)) 0;
  }
  .submenu-surface[data-side='left'] {
    translate: calc(-1 * var(--_lr-menu-item-submenu-distance, 0px)) 0;
  }
  .submenu-surface[data-side='bottom'] {
    translate: 0 max(calc(-1 * var(--lr-size-4px)), var(--_lr-menu-item-submenu-distance, 0px));
  }
  .submenu-surface[data-side='top'] {
    translate: 0 min(var(--lr-size-4px), calc(-1 * var(--_lr-menu-item-submenu-distance, 0px)));
  }
  .submenu-surface.open {
    visibility: visible;
    opacity: 1;
    /* The transition end state; none interpolates identically and is not a containing block. */
    transform: none;
    transition: var(--_lr-motion-animation, opacity var(--lr-transition-fast),
      transform var(--lr-transition-fast));
  }
  /* Composed content deliberately NOT a menu item, rendered outside the role="menu" list --
     arbitrary content inside role="menu" is an aria-required-children violation. Both wrappers
     collapse to no box while their slot is unfilled, so a menu using neither renders as before.
     :empty cannot drive that: Chromium's :empty does not ignore the whitespace-only text nodes Lit
     leaves inside a part, so the rule would never match -- the host attributes below come from the
     slots' own slotchange. */
  [part='header'],
  [part='footer'] {
    flex: 0 0 auto;
    padding: var(--lr-space-xs);
  }
  :host(:not([data-has-header])) [part='header'],
  :host(:not([data-has-footer])) [part='footer'] {
    display: none;
  }
  /* The divider only earns its keep when there are items on the other side -- a header above an
     empty list would otherwise draw a stray rule. */
  :host(:not([data-list-empty])) [part='header'] {
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  :host(:not([data-list-empty])) [part='footer'] {
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part='list'] {
    display: flex;
    flex-direction: column;
    /* The list, not a filled header/footer, scrolls when the popup runs out of room --
       min-block-size:0 lets it shrink below its content height inside the popup's own column. */
    flex: 0 1 auto;
    min-block-size: 0;
    /* --lr-menu-max-block-size moves the 20rem cap; the positioned available space (a dropdown's
       or submenu's) stays a hard limit on top. A standalone menu has no positioner, so that arm
       falls back to the token itself rather than to 20rem. */
    max-block-size: min(
      var(--_lr-menu-max-b),
      var(--lr-positioner-available-block-size, var(--_lr-menu-max-b))
    );
    overflow-x: hidden;
    overflow-y: auto;
    ${themedScrollbar()}
    /* Density hooks read only through var() fallbacks, so a theme wrapper or the menu itself can
       retune them; unset they are the spacing this list always used. */
    gap: var(--lr-menu-gap, 0);
    padding: var(--lr-menu-padding, var(--lr-space-xs));
    outline: none;
  }
  /* submenu-layout="drilldown": the open level stands in its row, and everything beside that row is
     hidden. !important, because an author's own display on a row would win over ::slotted(). */
  :host([data-drilled]) :is([part='header'], [part='footer'], [part='back']),
  :host([data-drilled]) ::slotted(:not([data-drilled])) {
    display: none !important;
  }
  :host([data-drilled]) [part='list'] {
    max-block-size: none;
    /* The level slides in from outside. */
    overflow: visible;
    overflow-x: clip;
    gap: 0;
    padding: 0;
  }
  .submenu-surface.drill {
    /* Wins over what an earlier placement wrote. */
    position: static !important;
    min-inline-size: 0;
    max-inline-size: none;
    max-block-size: none;
    background: none;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    translate: none;
    transform: none;
    transition: none;
    animation: var(--_lr-motion-animation, lr-menu-drill var(--lr-transition-base));
  }
  .submenu-surface.drill:not(.open) {
    display: none;
  }
  :host([data-returned]) [part='list'] {
    --_lr-menu-drill-from: calc(-1 * var(--lr-size-1rem));
    animation: var(--_lr-motion-animation, lr-menu-drill var(--lr-transition-base));
  }
  .submenu-surface.drill:dir(rtl) {
    --_lr-menu-drill-from: calc(-1 * var(--lr-size-1rem));
  }
  :host([data-returned]) [part='list']:dir(rtl) {
    --_lr-menu-drill-from: var(--lr-size-1rem);
  }
  @keyframes lr-menu-drill {
    from {
      opacity: 0;
      transform: translateX(var(--_lr-menu-drill-from, var(--lr-size-1rem)));
    }
  }
  [part='back'] > span {
    display: inline-flex;
    transform: scaleX(-1);
  }
  [part='back']:dir(rtl) > span {
    transform: none;
  }
  /* A plain <hr> divider between item groups: native <hr> already carries the implicit ARIA role
     "separator", exactly what role="menu" expects between groups of menuitem children, so no role
     attribute is needed. */
  ::slotted(hr) {
    border: none;
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    margin: var(--lr-space-xs) var(--lr-space-xs);
  }

`, glassIndependentRootStyles, ...glassSurfaceFor(':host(:not([data-contained]):not([data-submenu])), .submenu-surface:not(.drill)')];
