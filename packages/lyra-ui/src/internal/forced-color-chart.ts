import { css, nothing, svg, type TemplateResult } from 'lit';

/**
 * The per-series encodings applied while `(forced-colors: active)` matches, shared by every chart
 * in this family so a consumer sees one vocabulary across `<lr-chart>`, `<lr-box-plot>`, and
 * `<lr-lite-chart>`.
 *
 * Forced-colors mode exposes only a handful of system colors, so the eight-entry
 * `--lr-color-chart-*` ramp is deliberately remapped onto a repeating three-value cycle in
 * `internal/tokens/specialist-tokens.styles.ts`. Series 1/4/7 then paint in literally the same color.
 * Texture, line dash, and point shape are the channels that keep those repeated colors apart
 * without substituting an arbitrary author color the user's high-contrast theme never asked for.
 * Nothing here is opt-in: the encodings only exist while the media query matches.
 */
export const FORCED_COLOR_ENCODINGS = [
  { name: 'solid', dash: [] as number[], pointStyle: 'circle' },
  { name: 'horizontal', dash: [2, 2], pointStyle: 'rect' },
  { name: 'vertical', dash: [8, 3], pointStyle: 'triangle' },
  { name: 'diagonal', dash: [8, 3, 2, 3], pointStyle: 'rectRot' },
  { name: 'reverse-diagonal', dash: [1, 3], pointStyle: 'cross' },
  { name: 'crosshatch', dash: [10, 2], pointStyle: 'crossRot' },
  { name: 'dots', dash: [6, 2, 1, 2], pointStyle: 'star' },
  { name: 'checker', dash: [12, 3, 3, 3], pointStyle: 'line' },
] as const;

export type ForcedColorEncodingName = (typeof FORCED_COLOR_ENCODINGS)[number]['name'];

/** The encoding for a series index, cycling once the ramp runs out. */
export function forcedColorEncoding(index: number): (typeof FORCED_COLOR_ENCODINGS)[number] {
  const count = FORCED_COLOR_ENCODINGS.length;
  const normalized = Number.isFinite(index) ? (((Math.trunc(index) % count) + count) % count) : 0;
  return FORCED_COLOR_ENCODINGS[normalized]!;
}

/**
 * Whether the view is rendering under a forced-color palette. Wrapped in `try`/`catch` because a
 * detached or cross-origin-restricted view can throw on `matchMedia`, and a missing accommodation
 * must never take the chart down with it.
 */
export function forcedColorsActive(view?: Window | null): boolean {
  try {
    return !!view?.matchMedia?.('(forced-colors: active)').matches;
  } catch {
    return false;
  }
}

/** Fixed bitmap geometry: part of the encoding algorithm, not a component design dimension. */
const TILE_SIZE = 8;

/**
 * Builds a small deterministic `CanvasPattern` for a series index, painting `texture` over
 * `background`. Returns `background` unchanged whenever a pattern cannot be produced (no 2d
 * context, `createPattern()` declining), so a caller can always assign the result straight to a
 * Chart.js color slot.
 */
export function createForcedColorPattern(
  doc: Document,
  index: number,
  background: string,
  texture: string,
): CanvasPattern | string {
  const tile = doc.createElement('canvas');
  const size = TILE_SIZE;
  const half = size / 2;
  tile.width = size;
  tile.height = size;
  const context = tile.getContext('2d');
  if (!context) return background;

  context.fillStyle = background;
  context.fillRect(0, 0, size, size);
  context.fillStyle = texture;
  context.strokeStyle = texture;
  context.lineWidth = 1;

  switch (forcedColorEncoding(index).name) {
    case 'solid':
      break;
    case 'horizontal':
      context.fillRect(0, half, size, 1);
      break;
    case 'vertical':
      context.fillRect(half, 0, 1, size);
      break;
    case 'diagonal':
      context.beginPath();
      context.moveTo(-half, size);
      context.lineTo(half, 0);
      context.moveTo(half, size);
      context.lineTo(size + half, 0);
      context.stroke();
      break;
    case 'reverse-diagonal':
      context.beginPath();
      context.moveTo(-half, 0);
      context.lineTo(half, size);
      context.moveTo(half, 0);
      context.lineTo(size + half, size);
      context.stroke();
      break;
    case 'crosshatch':
      context.fillRect(0, half, size, 1);
      context.fillRect(half, 0, 1, size);
      break;
    case 'dots':
      context.beginPath();
      context.arc(half, half, 1.5, 0, Math.PI * 2);
      context.fill();
      break;
    case 'checker':
      context.fillRect(0, 0, half, half);
      context.fillRect(half, half, half, half);
      break;
  }
  return context.createPattern(tile, 'repeat') ?? background;
}


/** The same texture as the canvas tile, expressed in an SVG paint server. */
export function renderForcedColorPattern(id: string, index: number, background: string, texture: string): TemplateResult {
  const size = TILE_SIZE;
  const half = size / 2;
  const horizontal = svg`<rect y=${half} width=${size} height="1" fill=${texture}></rect>`;
  const vertical = svg`<rect x=${half} width="1" height=${size} fill=${texture}></rect>`;
  let shape: TemplateResult | typeof nothing = nothing;
  switch (forcedColorEncoding(index).name) {
    case 'solid': break;
    case 'horizontal': shape = horizontal; break;
    case 'vertical': shape = vertical; break;
    case 'diagonal':
      shape = svg`<path d=${`M${-half},${size} L${half},0 M${half},${size} L${size + half},0`} stroke=${texture} stroke-width="1"></path>`;
      break;
    case 'reverse-diagonal':
      shape = svg`<path d=${`M${-half},0 L${half},${size} M${half},0 L${size + half},${size}`} stroke=${texture} stroke-width="1"></path>`;
      break;
    case 'crosshatch': shape = svg`${horizontal}${vertical}`; break;
    case 'dots': shape = svg`<circle cx=${half} cy=${half} r="1.5" fill=${texture}></circle>`; break;
    case 'checker':
      shape = svg`<rect width=${half} height=${half} fill=${texture}></rect>
        <rect x=${half} y=${half} width=${half} height=${half} fill=${texture}></rect>`;
      break;
  }
  return svg`<pattern id=${id} width=${size} height=${size} patternUnits="userSpaceOnUse">
    <rect width=${size} height=${size} fill=${background}></rect>${shape}
  </pattern>`;
}

/** HTML counterpart to the canvas and SVG tiles. Apply the texture where data is painted. */
export const forcedColorTextureStyles = css`
  [data-encoding] {
    --_lr-chart-pattern-step: var(--lr-chart-pattern-step, var(--lr-space-2xs));
    --_lr-chart-pattern-ink: var(--lr-color-surface);
  }
  [data-encoding='solid'] { --_lr-chart-pattern: none; }
  [data-encoding='horizontal'] {
    --_lr-chart-pattern: repeating-linear-gradient(
      0deg,
      transparent 0 calc(var(--_lr-chart-pattern-step) - var(--lr-border-width-thin)),
      var(--_lr-chart-pattern-ink) calc(var(--_lr-chart-pattern-step) - var(--lr-border-width-thin))
        var(--_lr-chart-pattern-step)
    );
  }
  [data-encoding='vertical'] {
    --_lr-chart-pattern: repeating-linear-gradient(
      90deg,
      transparent 0 calc(var(--_lr-chart-pattern-step) - var(--lr-border-width-thin)),
      var(--_lr-chart-pattern-ink) calc(var(--_lr-chart-pattern-step) - var(--lr-border-width-thin))
        var(--_lr-chart-pattern-step)
    );
  }
  [data-encoding='diagonal'] {
    --_lr-chart-pattern: repeating-linear-gradient(
      45deg,
      transparent 0 calc(var(--_lr-chart-pattern-step) - var(--lr-border-width-thin)),
      var(--_lr-chart-pattern-ink) calc(var(--_lr-chart-pattern-step) - var(--lr-border-width-thin))
        var(--_lr-chart-pattern-step)
    );
  }
  [data-encoding='reverse-diagonal'] {
    --_lr-chart-pattern: repeating-linear-gradient(
      -45deg,
      transparent 0 calc(var(--_lr-chart-pattern-step) - var(--lr-border-width-thin)),
      var(--_lr-chart-pattern-ink) calc(var(--_lr-chart-pattern-step) - var(--lr-border-width-thin))
        var(--_lr-chart-pattern-step)
    );
  }
  [data-encoding='crosshatch'] {
    --_lr-chart-pattern:
      linear-gradient(
        0deg,
        transparent calc(50% - var(--lr-border-width-thin)),
        var(--_lr-chart-pattern-ink) calc(50% - var(--lr-border-width-thin)) 50%,
        transparent 50%
      ),
      linear-gradient(
        90deg,
        transparent calc(50% - var(--lr-border-width-thin)),
        var(--_lr-chart-pattern-ink) calc(50% - var(--lr-border-width-thin)) 50%,
        transparent 50%
      );
  }
  [data-encoding='dots'] {
    --_lr-chart-pattern: radial-gradient(
      circle,
      var(--_lr-chart-pattern-ink) 0 var(--lr-border-width-thin),
      transparent var(--lr-border-width-medium)
    );
  }
  [data-encoding='checker'] {
    --_lr-chart-pattern: conic-gradient(
      var(--_lr-chart-pattern-ink) 0 25%,
      transparent 25% 50%,
      var(--_lr-chart-pattern-ink) 50% 75%,
      transparent 75%
    );
  }
`;
