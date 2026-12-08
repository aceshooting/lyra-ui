import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import { activeFill } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  /* An inline text-fragment swap is a consumer override of
     "lr-random-content { display: inline; }", not baked in: "display: contents" on the host risks
     a11y-tree inconsistencies across engines, and this family defaults to "display: block". */
  [part='base'] {
    min-inline-size: 0;
  }
  /* Show the FIRST candidate until selection is applied. Selection runs in firstUpdated(), which a
     server renderer never executes, so a declarative-shadow-DOM page would otherwise flash the
     whole pool and collapse to one on hydration. Not a first-render seeding problem: selection
     mutates light-DOM siblings' hidden/aria-hidden, which Lit's hydration diffing never reads, so
     only CSS can answer before script runs. First candidate rather than none keeps the
     pre-hydration and script-never-ran paint a sensible "one of these", not an empty box, and
     keeps source order the documented no-JS fallback. With items > 1 it is still one candidate --
     a smaller shift than the whole pool, not an exact match. A pool behind a direct forwarding
     <slot> is one child, so all its projected content shows. */
  [part='base'][data-unselected] ::slotted(:not(:first-child)) {
    display: none;
  }
  [part='base'][data-multiple] {
    display: flex;
    flex-wrap: wrap;
    align-items: var(--lr-random-content-item-alignment, flex-start);
    gap: var(--lr-random-content-item-gap, var(--lr-space-s));
  }
  ${outlinedActionStyles(':is([part=\'pause-button\'], [part=\'next-button\'])', {
    padding: 'var(--lr-space-xs)',
    radius: 'var(--lr-icon-button-radius, var(--lr-radius))',
    // The glyph-only actions follow the shared icon-button resting tokens over the outlined recipe.
    extra: 'margin-block-start: var(--lr-space-xs); ' +
      'border: var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border)); ' +
      'background: var(--lr-icon-button-bg, var(--lr-color-surface)); ' +
      'color: var(--lr-icon-button-color, var(--lr-color-text));',
    hoverBackground: 'var(--lr-random-content-action-hover-bg, var(--lr-color-surface))',
    activeBackground: `var(--lr-random-content-action-active-bg, ${activeFill('var(--lr-random-content-action-hover-bg, var(--lr-color-surface))').cssText})`,
  })}
  /* The actions render flush (no template space between them), so their separation is a token. */
  [part='next-button'] + [part='pause-button'] {
    margin-inline-start: var(--lr-space-xs);
  }
  /* The outlined-action recipe sets no display; the glyph-only actions centre their icon here,
     after the recipe's font: inherit so the centring line-height wins at equal specificity. */
  [part='pause-button'],
  [part='next-button'] {
    display: inline-flex;
    ${iconCentring}
  }
  :is([part='pause-button'], [part='next-button']):where(:not(:disabled)):hover {
    border-color: var(--lr-color-brand);
    color: var(--lr-random-content-action-hover-color, var(--lr-color-brand));
  }
  :is([part='pause-button'], [part='next-button']):where(:not(:disabled)):active {
    border-color: var(--lr-color-brand);
    color: var(--lr-random-content-action-active-color, var(--lr-color-brand));
  }
  @media (forced-colors: active) {
    :is([part='pause-button'], [part='next-button']):where(:not(:disabled)):is(:hover, :active) {
      background: Highlight;
      color: HighlightText;
    }
  }
  ::slotted(*) {
    /* Inline candidates need a transformable box for directional entrance effects; inline-block
       keeps their ordinary inline sizing while the base's flex context owns multi-item layout. */
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    animation-duration: var(--_lr-motion-duration, var(
      --animation-duration,
      var(--lr-animation-duration, var(--lr-random-content-animation-duration, 300ms))
    ));
    animation-timing-function: var(
      --animation-easing,
      var(--lr-animation-easing, var(--lr-random-content-animation-easing, ease))
    );
  }
  /* The declaration above beats the UA stylesheet's "[hidden] { display: none }" -- author origin
     wins over user-agent origin -- so without this a candidate carrying hidden and
     aria-hidden="true" stayed painted, leaving every rotation visually inert with only assistive
     technology seeing the selection. "until-found" is excluded as the UA rule excludes it, so a
     candidate marked that way stays find-in-page revealable.

     '!important' is required rather than stylistic, and only because THIS component owns the
     flag: applyManagedSelection() writes hidden itself as rotation state, not as an author
     declaration. Per CSS Cascade 5's encapsulation-context ordering a normal-weight rule in the
     candidate's own (light-DOM) tree already outranks a same-specificity ::slotted() rule declared
     here, so any author 'display' rule matching the candidate would silently re-show every
     rotated-out one; only '!important' reverses that ordering in this (inner) tree's favour. The
     library's other ::slotted([hidden]) overrides deliberately stay normal-weight, because there
     the hidden flag is the AUTHOR's own -- matching lr-multi-split's owned panels, lr-toast's
     queued items and lr-avatar-group's overflow, which all force their own state the same way. */
  ::slotted([hidden]:not([hidden='until-found' i])) {
    display: none !important;
  }
  :host(:where([animation='fade'])) ::slotted(:not([hidden])) {
    animation-name: var(--_lr-motion-animation, lr-random-content-fade-in);
  }
  :host(:where([animation='fade-up'])) ::slotted(:not([hidden])) {
    animation-name: var(--_lr-motion-animation, lr-random-content-fade-in-up);
  }
  :host(:where([animation='fade-down'])) ::slotted(:not([hidden])) {
    animation-name: var(--_lr-motion-animation, lr-random-content-fade-in-down);
  }
  :host(:where([animation='fade-left'])) ::slotted(:not([hidden])) {
    animation-name: var(--_lr-motion-animation, lr-random-content-fade-in-left);
  }
  :host(:where([animation='fade-right'])) ::slotted(:not([hidden])) {
    animation-name: var(--_lr-motion-animation, lr-random-content-fade-in-right);
  }
  @keyframes lr-random-content-fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @keyframes lr-random-content-fade-in-up {
    from {
      opacity: 0;
      transform: translateY(
        var(
          --animation-translate,
          var(--lr-animation-translate, var(--lr-random-content-animation-translate, var(--lr-size-0-5em)))
        )
      );
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  @keyframes lr-random-content-fade-in-down {
    from {
      opacity: 0;
      transform: translateY(
        calc(
          -1 * var(--animation-translate, var(--lr-animation-translate, var(--lr-random-content-animation-translate, var(--lr-size-0-5em))))
        )
      );
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  /* fade-left/fade-right are physical-direction transforms (upstream's naming), not
     "previous/next" semantics, so they are deliberately not flipped under :host(:dir(rtl)). */
  @keyframes lr-random-content-fade-in-left {
    from {
      opacity: 0;
      transform: translateX(
        var(
          --animation-translate,
          var(--lr-animation-translate, var(--lr-random-content-animation-translate, var(--lr-size-0-5em)))
        )
      );
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }
  @keyframes lr-random-content-fade-in-right {
    from {
      opacity: 0;
      transform: translateX(
        calc(
          -1 * var(--animation-translate, var(--lr-animation-translate, var(--lr-random-content-animation-translate, var(--lr-size-0-5em))))
        )
      );
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }
  /* tokens.styles.ts's shared reduced-motion rule (:host *, :host *::before, ...) reaches only the
     *shadow* tree; slotted elements live in the host's light DOM, so guard this explicitly. */
  @media (prefers-reduced-motion: reduce) {
    ::slotted(*) {
      animation: none !important;
    }
  }
`;
