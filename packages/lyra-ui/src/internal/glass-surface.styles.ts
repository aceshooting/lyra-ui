import { css, unsafeCSS, type CSSResult } from 'lit';
import { GLASS_FOCUS_RING_DECLARATIONS } from './document-tokens.generated.js';

// The document token layer resolves the focus ring at the theme scope, where no glass weight
// exists. The glass host restates the two outputs that read its qualified colour, outside forced
// colours, where the host's preference arm owns them.
const glassFocusRing = unsafeCSS(GLASS_FOCUS_RING_DECLARATIONS);

const DEFAULT_GLASS_FILL = css`var(--_lr-glass-surface-fill)`;
const DEFAULT_GLASS_RESTING_FILL = css`var(--_lr-glass-surface-resting-fill, var(--_lr-glass-surface-fill))`;

/**
 * Shared `:host` and `[data-lr-surface]` scope rules for every glass-bearing component.
 * Composed as a Constructable Stylesheet singleton via `static styles` / `CSSResultGroup`
 * so browsers parse and store one `CSSStyleSheet` instance across all glass components.
 */
export const glassHostStyles: CSSResult = css`
    :host([data-lr-surface='solid']) {
      --_lr-surface-enabled: 0;
      --_lr-surface-root-filter: none;
      --_lr-surface-content: none;
      --_lr-surface-isolation: auto;
      --_lr-surface-child-filter: initial;
      --_lr-surface-child-opacity: 0;
    }
    :host([data-lr-surface='solid']), [data-lr-surface='solid'] {
      --_lr-glass-parent-opacity: 0;
      --_lr-next-glass-opacity: 0;
      --_lr-glass-blocker: none;
    }
    :host([data-lr-surface='glass']), [data-lr-surface='glass'] {
      --_lr-glass-blocker: initial;
    }
    @supports ((backdrop-filter: blur(0)) or (-webkit-backdrop-filter: blur(0))) {
      :host {
        /* Resolve the default on the host where public focus aliases and the shorthand are
           composed. Resetting either public token on the surface would mask host overrides. */
        --_lr-glass-qualified-focus-ring-color: color-mix(
          in srgb,
          var(--_lr-glass-original-focus-ring-color, var(--lr-color-text)),
          var(--lr-color-text) calc(var(--_lr-surface-foreground-weight, 99%) * var(--_lr-surface-enabled, 1) * (1 - var(--_lr-glass-parent-opacity, 0)) * (1 - var(--_lr-preference-glass-opacity, 0)))
        );
      }
      @media (forced-colors: none) {
        :host {
          ${glassFocusRing};
        }
      }
    }
    @media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
      :host {
        --_lr-glass-qualified-focus-ring-color: initial;
      }
    }
`;

function buildGlassSurfaceRules(
  selector: string,
  fill: CSSResult,
  restingFill: CSSResult,
  scrolling: boolean | 'auto',
): CSSResult {
  const rawSelectors = selector.split(',').map(part => part.trim());
  const canCompact = rawSelectors.length > 1 && rawSelectors.every(part => !part.includes(':host'));
  const selectors = canCompact ? [`:is(${rawSelectors.join(', ')})`] : rawSelectors;
  const normalized = selectors.join(', ');
  const surface = unsafeCSS(normalized);
  const children = unsafeCSS(`:where(${selectors.map(part => `${part} > *`).join(', ')})`);
  const layer = unsafeCSS(
    scrolling === 'auto'
      ? `${normalized}:not([data-lr-glass-surface='scroll'])::before, [data-lr-glass-surface='scroll'] > .glass-scroll-layer::before`
      : selectors.map(part => `${part}${scrolling ? ' > .glass-scroll-layer' : ''}::before`).join(', '),
  );
  const scrollLayerSize = scrolling === 'auto'
    ? css`[data-lr-glass-surface='scroll'] > .glass-scroll-layer::before { inline-size: var(--_lr-glass-viewport-width, 100%); block-size: var(--_lr-glass-viewport-height, 100%); }`
    : css``;
  const captureSurface = unsafeCSS(`:where(${normalized})`);
  const scopedSelectors = selectors.map(part => /^:host\((.*)\)$/.test(part)
    ? part.replace(/^:host\((.*)\)$/, ':host($1[data-lr-surface=\'glass\'])')
    : `${part}[data-lr-surface='glass']`);
  const captureScope = unsafeCSS(`:where(${scopedSelectors.join(', ')})`);
  const captureChildren = unsafeCSS(`:where(${scopedSelectors.map(part => `${part} > *`).join(', ')})`);
  const resetRestingFill = restingFill === DEFAULT_GLASS_RESTING_FILL
    ? css`--_lr-glass-surface-resting-fill: initial;`
    : css``;
  return css`
    ${surface} {
      background: ${restingFill};
      --_lr-glass-filter-value: blur(calc(clamp(0px, var(--lr-theme-surface-blur, var(--_lr-surface-default-blur)), var(--_lr-surface-maximum-blur, var(--_lr-surface-default-maximum-blur))) * (1 - var(--_lr-glass-parent-opacity, 0)))) saturate(calc(1 + (clamp(0, var(--lr-theme-surface-saturation, 1.1), 2) - 1) * (1 - var(--_lr-glass-parent-opacity, 0))));
      --_lr-glass-current-filter: var(--_lr-preference-glass-filter, var(--_lr-glass-blocker, var(--_lr-glass-filter-value, none)));
      --_lr-glass-active: initial;
      --_lr-glass-foreground-weight: initial;
      --_lr-glass-border-weight: initial;
      --_lr-next-glass-blocker: var(--_lr-surface-child-filter, none);
    }
    ${captureSurface} {
      --_lr-next-glass-opacity: var(--_lr-surface-child-opacity, 1);
    }
    ${captureScope} {
      /* Read the ancestor's captured opacity before this painted scope establishes its own. */
      --_lr-next-glass-opacity: inherit;
    }
    ${captureChildren} {
      --_lr-next-glass-opacity: 1;
    }
    ${children} {
      --_lr-glass-blocker: var(--_lr-next-glass-blocker, initial);
      --_lr-glass-parent-opacity: var(--_lr-next-glass-opacity, initial);
      ${resetRestingFill}
    }
    @supports ((backdrop-filter: blur(0)) or (-webkit-backdrop-filter: blur(0))) {
      @media (forced-colors: none) {
        ${surface} {
          --lr-color-text-quiet: var(--_lr-glass-qualified-text-quiet, var(--_lr-glass-original-text-quiet));
          --lr-color-border: var(--_lr-glass-qualified-border, var(--_lr-glass-original-border));
          --lr-color-border-strong: var(--_lr-glass-qualified-border-strong, var(--_lr-glass-original-border-strong));
        }
      }
      ${surface} {
        isolation: var(--_lr-surface-isolation, isolate);
        --_lr-glass-effective-opacity: var(--_lr-preference-glass-opacity, max(var(--_lr-glass-parent-opacity, 0), clamp(var(--_lr-surface-min-opacity, 0), var(--lr-theme-surface-opacity, 0.6), 1)));
        --_lr-glass-active: calc(var(--_lr-surface-enabled, 1) * (1 - var(--_lr-glass-parent-opacity, 0)) * (1 - var(--_lr-preference-glass-opacity, 0)));
        --_lr-glass-border-weight: clamp(0%, calc(var(--_lr-surface-border-weight, 285%) * var(--_lr-surface-enabled, 1) * (1 - var(--_lr-glass-effective-opacity))), var(--_lr-surface-foreground-weight, 99%));
        --_lr-glass-foreground-weight: calc(var(--_lr-surface-foreground-weight, 99%) * var(--_lr-glass-active));
        --_lr-glass-chromatic-light-l: var(--_lr-surface-chromatic-light-l, 0.2);
        --_lr-glass-chromatic-light-c: var(--_lr-surface-chromatic-light-c, 0.8);
        --_lr-glass-chromatic-dark-l: var(--_lr-surface-chromatic-dark-l, 0.97);
        --_lr-glass-chromatic-dark-c: var(--_lr-surface-chromatic-dark-c, 0.25);
        --_lr-glass-qualified-text-quiet: color-mix(in srgb, var(--_lr-glass-original-text-quiet, var(--lr-color-text)), var(--lr-color-text) var(--_lr-glass-foreground-weight));
        --_lr-glass-qualified-border: color-mix(in srgb, var(--_lr-glass-original-border, var(--lr-color-text)), var(--lr-color-text) var(--_lr-glass-border-weight));
        --_lr-glass-qualified-border-strong: color-mix(in srgb, var(--_lr-glass-original-border-strong, var(--_lr-glass-original-border, var(--lr-color-text))), var(--lr-color-text) var(--_lr-glass-border-weight));
        --_lr-glass-brand-text: color-mix(in srgb, var(--lr-color-brand), var(--lr-color-text) var(--_lr-glass-foreground-weight));
        --_lr-glass-danger-text: color-mix(in srgb, var(--lr-color-danger), var(--lr-color-text) var(--_lr-glass-foreground-weight));
      }
      @supports (color: oklch(from red l c h)) {
        ${surface} {
          /* Chromatic foregrounds qualify lightness in OKLCH so hue stays distinct from neutral text
             over translucent chrome while clearing 4.5:1 over both extreme backdrops. Solid, nested
             and increased-contrast surfaces drive --_lr-glass-active to 0 so the mix returns the
             unmodified semantic colour. */
          --_lr-glass-brand-text: color-mix(in srgb, var(--lr-color-brand), var(--_lr-dark-on, oklch(from var(--lr-color-brand) min(l, var(--_lr-glass-chromatic-light-l)) calc(c * var(--_lr-glass-chromatic-light-c)) h)) var(--_lr-light-on, oklch(from var(--lr-color-brand) max(l, var(--_lr-glass-chromatic-dark-l)) calc(c * var(--_lr-glass-chromatic-dark-c)) h)) calc(var(--_lr-glass-active) * 100%));
          --_lr-glass-danger-text: color-mix(in srgb, var(--lr-color-danger), var(--_lr-dark-on, oklch(from var(--lr-color-danger) min(l, var(--_lr-glass-chromatic-light-l)) calc(c * var(--_lr-glass-chromatic-light-c)) h)) var(--_lr-light-on, oklch(from var(--lr-color-danger) max(l, var(--_lr-glass-chromatic-dark-l)) calc(c * var(--_lr-glass-chromatic-dark-c)) h)) calc(var(--_lr-glass-active) * 100%));
        }
      }
      @supports (color: color-mix(in srgb, Canvas, CanvasText)) {
        ${surface} {
          /* Dark material needs a deeper fill at lower alpha to keep light text readable over bright backdrops.
             The deepening anchor is the theme surface at 10% toward black, not pure black, so a lifted
             dark palette lifts the glass with it. The share is capped by the 4.5:1 text contrast over
             a white backdrop that the stock palettes are qualified for; opacity from 70% keeps the
             fill's own colour. --lr-theme-surface-glass-dark-share is the public input for that share. */
          --_lr-glass-dark-fill-weight: clamp(20%, calc(var(--_lr-glass-effective-opacity) * 800% - 460%), 100%);
          --_lr-glass-fill: var(--_lr-dark-on, ${fill}) var(--_lr-light-on, color-mix(in srgb, ${fill} var(--_lr-glass-dark-fill-weight), color-mix(in srgb, var(--lr-color-surface, var(--_lr-glass-dark-anchor)) clamp(0%, var(--lr-theme-surface-glass-dark-share, 10%), 100%), var(--_lr-glass-dark-anchor))));
          --_lr-glass-background: color-mix(
            in srgb,
            ${restingFill} calc((1 - var(--_lr-surface-enabled, 1) * (1 - var(--_lr-preference-glass-opacity, 0))) * 100%),
            color-mix(
              in srgb,
              var(--_lr-glass-fill) calc(var(--_lr-glass-effective-opacity) * 100%),
              transparent
            )
          );
          background: var(--_lr-glass-background, ${restingFill});
        }
      }
      ${layer} {
        content: var(--_lr-preference-glass-content, var(--_lr-surface-content, ''));
        position: absolute;
        inset: 0;
        inline-size: ${scrolling === true ? css`var(--_lr-glass-viewport-width, 100%)` : css`auto`};
        block-size: ${scrolling === true ? css`var(--_lr-glass-viewport-height, 100%)` : css`auto`};
        /* The filter layer sits one shared content level below the surface. */
        z-index: calc(var(--lr-layer-base) - var(--lr-layer-content));
        pointer-events: none;
        border-radius: inherit;
        -webkit-backdrop-filter: var(--_lr-glass-current-filter);
        backdrop-filter: var(--_lr-glass-current-filter);
        box-shadow: inset 0 var(--lr-border-width-thin) 0 var(--lr-theme-surface-highlight, var(--_lr-surface-default-highlight));
      }
      ${scrollLayerSize}
    }
    @media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
      ${surface} {
        background: ${restingFill};
        --_lr-glass-active: initial;
        --_lr-glass-foreground-weight: initial;
        --_lr-glass-border-weight: initial;
      }
      ${layer} {
        content: none;
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
      }
    }
    @media (forced-colors: active) {
      ${surface} { background: Canvas; }
    }
  `;
}

/**
 * Shared Constructable Stylesheet singleton targeting `[data-lr-glass-surface]` (plain) and
 * `[data-lr-glass-surface='scroll']` (with `> .glass-scroll-layer`). Each surface rule supplies
 * `--_lr-glass-surface-fill` (and optionally `--_lr-glass-surface-resting-fill`).
 */
export const glassSurfaceStyles: CSSResult = /* @__PURE__ */ buildGlassSurfaceRules(
  '[data-lr-glass-surface]',
  DEFAULT_GLASS_FILL,
  DEFAULT_GLASS_RESTING_FILL,
  'auto',
);

/**
 * Complete shared glass material Constructable Stylesheet pair (`glassSurfaceStyles` +
 * `glassHostStyles`) for `static styles` / `CSSResultGroup` composition.
 */
export const glassSurfaceSheet: readonly [CSSResult, CSSResult] = [
  glassSurfaceStyles,
  glassHostStyles,
];

const cachedSurfaceSheets = /* @__PURE__ */ new Map<string, CSSResult>();

/**
 * Memoized surface-only Constructable Stylesheet for a selector-targeted glass surface reading
 * `--_lr-glass-surface-fill` (and optional `--_lr-glass-surface-resting-fill`), without repeating
 * `glassHostStyles`. Identical `(selector, scrolling)` pairs return the same `CSSResult` instance.
 */
export function glassSurfaceRules(selector: string, scrolling = false): CSSResult {
  const key = `${selector}\0${scrolling ? '1' : '0'}`;
  let sheet = cachedSurfaceSheets.get(key);
  if (!sheet) {
    sheet = buildGlassSurfaceRules(selector, DEFAULT_GLASS_FILL, DEFAULT_GLASS_RESTING_FILL, scrolling);
    cachedSurfaceSheets.set(key, sheet);
  }
  return sheet;
}

/**
 * Complete shared glass material pair (memoized `glassSurfaceRules` + `glassHostStyles`) for
 * selector-targeted surfaces composed via `static styles` / `CSSResultGroup`.
 */
export function glassSurfaceFor(selector: string, scrolling = false): readonly [CSSResult, CSSResult] {
  return [glassSurfaceRules(selector, scrolling), glassHostStyles];
}

/**
 * Opt-in treatment for a component's chrome surface. Content panels must not compose this sheet.
 * Prefer composing `glassSurfaceSheet` (with `data-lr-glass-surface`) or `glassSurfaceFor(...)`
 * via `CSSResultGroup` so browsers share one `CSSStyleSheet` across components.
 * @internal
 */
export function glassSurface(selector: string, fill: CSSResult, restingFill: CSSResult = fill, scrolling = false): CSSResult {
  return css`
    ${buildGlassSurfaceRules(selector, fill, restingFill, scrolling)}
    ${glassHostStyles}
  `;
}

/**
 * Emits an OKLCH lightness-qualified glass foreground declaration guarded by `@supports` so a
 * component reading a chromatic role colour (such as `--lr-color-fill-loud` or `--lr-color-danger`)
 * preserves hue while clearing 4.5:1 on active glass surfaces and resolves to guaranteed-invalid
 * outside glass (falling through to its sRGB or unqualified fallback). Both arguments are
 * library-owned CSS tokens, never user input.
 */
export function glassChromaticForeground(property: string, color: string): CSSResult {
  return unsafeCSS(`
    @supports (color: oklch(from red l c h)) {
      :host {
        ${property}: color-mix(
          in srgb,
          ${color},
          var(--_lr-dark-on, oklch(from ${color} min(l, var(--_lr-glass-chromatic-light-l)) calc(c * var(--_lr-glass-chromatic-light-c)) h))
          var(--_lr-light-on, oklch(from ${color} max(l, var(--_lr-glass-chromatic-dark-l)) calc(c * var(--_lr-glass-chromatic-dark-c)) h))
          calc(var(--_lr-glass-active) * 100%)
        );
      }
    }
  `);
}
