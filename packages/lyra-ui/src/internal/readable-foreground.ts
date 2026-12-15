import { readCanvasRgba, resolveCanvasColor, type CanvasRgba } from './canvas-color.js';
import { contrastRatio, type Rgb } from './color-math.js';

/** WCAG AA contrast for normal-size text. */
const READABLE_CONTRAST = 4.5;

/** Cap the per-resolver fill cache so unbounded dynamic fills cannot grow memory without bound. */
const MAX_MEMO_ENTRIES = 512;

/** Foregrounds tried in order: the theme's own pairings first, so a brand-like fill keeps the
 *  library's on-brand text, then the two absolute extremes. */
const DEFAULT_FOREGROUND_CANDIDATES: readonly string[] = [
  'var(--lr-color-on-brand)',
  'var(--lr-color-text)',
  '#ffffff',
  '#000000',
];

/** `css` resolved in `scope`'s live theme to RGBA channels; `undefined` when it cannot resolve. */
function resolveRgba(scope: Element, css: string): CanvasRgba | undefined {
  const resolved = resolveCanvasColor(scope, css, '');
  return resolved ? readCanvasRgba(scope.ownerDocument, resolved) : undefined;
}

/** Alpha-composites a 4-channel sRGB color over an opaque RGB backdrop. */
function compositeOver(foreground: CanvasRgba, backdrop: Rgb): Rgb {
  const alpha = foreground[3];
  if (alpha >= 1) return [foreground[0], foreground[1], foreground[2]];
  return [
    foreground[0] * alpha + backdrop[0] * (1 - alpha),
    foreground[1] * alpha + backdrop[1] * (1 - alpha),
    foreground[2] * alpha + backdrop[2] * (1 - alpha),
  ];
}

/**
 * The first candidate reaching 4.5:1 against `fill`, else the highest-contrast one; `undefined`
 * with no candidates. Translucent 4-channel candidates are composited over `fill` first.
 */
export function pickReadableForeground<T>(
  fill: Rgb,
  candidates: readonly (readonly [T, Rgb | CanvasRgba])[],
): T | undefined {
  let best: T | undefined;
  let bestRatio = 0;
  for (const [candidate, value] of candidates) {
    const resolved = value.length === 4 ? compositeOver(value, fill) : value;
    const ratio = contrastRatio(fill, resolved);
    if (ratio >= READABLE_CONTRAST) return candidate;
    if (ratio > bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
  }
  return best;
}

/**
 * Picks a readable foreground for a caller-supplied fill in the host's live theme: the first
 * candidate (CSS color strings, theme tokens allowed) reaching 4.5:1, else the highest-contrast
 * one. A translucent fill is composited over `--lr-color-surface` first (itself over white when
 * translucent), and translucent candidates are composited over that resolved fill. Resolutions are memoized per fill string (bounded) until
 * `clear()` (call it on theme changes), since every resolution forces a style recalculation.
 * Returns `undefined` when the fill cannot be resolved (detached host, no canvas), leaving the
 * caller's default in charge.
 */
export class ReadableForegroundResolver {
  private readonly memo = new Map<string, string | undefined>();
  private candidates?: readonly (readonly [string, CanvasRgba])[];
  private surface?: Rgb;

  constructor(
    private readonly scope: Element,
    private readonly candidateColors: readonly string[] = DEFAULT_FOREGROUND_CANDIDATES,
  ) {}

  clear(): boolean {
    const had = this.memo.size > 0;
    this.memo.clear();
    this.candidates = undefined;
    this.surface = undefined;
    return had;
  }

  resolve(background: string): string | undefined {
    if (this.memo.has(background)) {
      const cached = this.memo.get(background);
      this.memo.delete(background);
      this.memo.set(background, cached);
      return cached;
    }
    if (!this.scope.isConnected) return undefined;
    const value = this.derive(background);
    if (this.memo.size >= MAX_MEMO_ENTRIES) {
      const oldest = this.memo.keys().next();
      if (!oldest.done) this.memo.delete(oldest.value);
    }
    this.memo.set(background, value);
    return value;
  }

  private derive(background: string): string | undefined {
    const fill = resolveRgba(this.scope, background);
    if (!fill) return undefined;
    let rgb: Rgb = [fill[0], fill[1], fill[2]];
    if (fill[3] < 1) {
      if (!this.surface) {
        const surface = resolveRgba(this.scope, 'var(--lr-color-surface)');
        this.surface = surface ? compositeOver(surface, [255, 255, 255]) : [255, 255, 255];
      }
      rgb = compositeOver(fill, this.surface);
    }
    this.candidates ??= this.candidateColors.flatMap((candidate) => {
      const value = resolveRgba(this.scope, candidate);
      return value ? [[candidate, value] as const] : [];
    });
    return pickReadableForeground(rgb, this.candidates);
  }
}
