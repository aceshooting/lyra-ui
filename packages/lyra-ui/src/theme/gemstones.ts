import { css, type CSSResult, type TemplateResult } from 'lit';
import { renderGemstoneGlyph } from '../internal/gemstone-glyph.js';

export {
  DEFAULT_GEMSTONE,
  GEMSTONE_KEYS,
  GEMSTONES,
} from './gemstones-data.js';
export type { GemstoneAccent, GemstoneKey } from './gemstones-data.js';

/** The canonical faceted gemstone glyph used by `lr-swatch-picker mode="gemstone"`. `color`
 * defaults to `currentColor` so the glyph can inherit its fill from CSS `color` (matching the
 * `1em` sizing convention of `src/internal/icons.ts`) when a caller doesn't need a baked-in
 * literal fill. */
export function gemstoneGlyph(color = 'currentColor'): TemplateResult {
  return renderGemstoneGlyph(color);
}

/**
 * The shared "selected" presentation for a rendered `gemstoneGlyph()` -- a themeable coloured
 * drop-shadow halo plus one shine when the attribute appears -- applied to any element carrying the
 * `data-lr-gemstone-selected` boolean attribute (typically the element wrapping the glyph, since
 * `filter`/`drop-shadow` follows the alpha shape of everything painted inside it regardless of
 * which ancestor carries the declaration).
 *
 * `lr-swatch-picker mode="gemstone"` sets this same attribute on its own checked swatch icon and
 * includes this exact stylesheet rather than keeping a private copy, so the two presentations
 * cannot drift. A consumer rendering the same glyph outside a picker -- for example a header
 * trigger button showing the currently selected accent, which opens the picker in a popover --
 * gets the identical treatment by adding this export to their own component's `static styles` and
 * setting the attribute, with no need to fork the keyframes, the halo, or the reduced-motion rule.
 *
 * Set `--lr-gemstone-selected-animation: none` on a common ancestor to turn off only the shine
 * while retaining the static halo and selection. Removing that override restores the default
 * shine. Application reduced motion (with `preferences.css`) and OS reduced motion take
 * precedence over this hook, including an explicitly supplied animation.
 *
 * The shine plays once and animates only `opacity`, so a persistent glyph costs nothing at rest.
 * `--lr-gemstone-selected-animation: lr-gemstone-selected-shine 1.8s infinite` keeps it looping.
 * Under `prefers-reduced-motion: reduce` every animation stops (`animation: none`).
 *
 * @cssprop [--lr-gemstone-selected-color=var(--lr-color-brand)] - Halo colour.
 * @cssprop [--lr-gemstone-selected-blur=var(--lr-size-0-5rem)] - Halo blur radius.
 * @cssprop [--lr-gemstone-selected-shine-duration=var(--lr-transition-ambient)] - Shine
 *   duration.
 * @cssprop --lr-gemstone-selected-animation - Selected glyph animation shorthand; unset uses
 *   the single shared shine. Set `none` to stop the shine while keeping the halo.
 */
export const gemstoneSelectedGlyphStyles: CSSResult = css`
  [data-lr-gemstone-selected] {
    filter: drop-shadow(
        0 0
          var(--lr-gemstone-selected-blur, var(--lr-size-0-5rem))
          var(--lr-gemstone-selected-color, var(--lr-color-brand))
      )
      brightness(1);
    animation: var(--_lr-motion-animation, var(--lr-gemstone-selected-animation, lr-gemstone-selected-shine
      var(--lr-gemstone-selected-shine-duration, var(--lr-transition-ambient))));
  }
  /* Opacity alone: the compositor runs it over the painted halo, so no frame repaints the filter. */
  @keyframes lr-gemstone-selected-shine {
    50% {
      opacity: 0.55;
    }
  }
  /* An application's own animation may loop, so reduced motion stops it instead of shortening it. */
  @media (prefers-reduced-motion: reduce) {
    [data-lr-gemstone-selected] {
      animation: none;
    }
  }
`;
