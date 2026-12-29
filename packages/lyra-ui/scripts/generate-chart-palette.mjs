// Generates the 8-series categorical chart fallbacks and optional chart preset arrays.
// Canonical theme values are validated; style-axes alone writes src/theme.css.
// The old ramp failed twice over, and `scripts/check-contrast.mjs` now measures both:
//   1. SC 1.4.11. A chart series is a non-text graphical object conveying data, so it needs 3:1
//      against the surface it is drawn on. Four of the eight light-mode series were below that, the
//      worst (`chart-8`, a pale grey) at 1.54:1 — effectively invisible on white.
//   2. Colour-vision deficiency. Series 5-8 were literally lighter tints of series 1-4, i.e. the
//      same four hues twice. Under dichromacy that is worse than it sounds: hue is exactly the
//      channel that collapses, so pairs which merely differ in hue become identical. 20 of 28 dark
//      pairs and 7 of 28 light pairs were indistinguishable.
// THE FIX IS STRUCTURAL, not a nudge. A categorical ramp that survives dichromacy cannot rely on
// hue alone: it has to separate on LIGHTNESS too, because lightness is the one channel every form
// of colour blindness preserves. The ramp is therefore selected by greedy farthest-point search
// over a candidate pool that already clears the contrast floor, maximising worst-case separation
// under all three dichromacies. That is also why the result is not a "prettier" version of the old
// ramp: an evenly-lit categorical ramp cannot satisfy the constraint at all. The search itself
// lives in chart-palette-solver.mjs, which the accent-seeded ramps reuse.
// Run: node scripts/generate-chart-palette.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { assertCanonicalPalette, canonicalPaletteColor, readCanonicalPalette } from './palette-canonical.mjs';
import { CVD_MIN_DISTANCE, NON_TEXT_CONTRAST, SERIES, solveCanonicalRamp as solve, worstSeparation } from './chart-palette-solver.mjs';
import { contrastRatio as contrast } from './palette-canonical.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const specialistTokensPath = join(packageDir, 'src', 'internal', 'tokens', 'specialist-tokens.styles.ts');

/**
 * Rewrites the matching opt-in fallbacks in `src/internal/tokens/specialist-tokens.styles.ts` so they
 * stay byte-identical to `theme.css`.
 *
 * That equality is a real contract, not tidiness: `theme.css` is optional, and a consumer who never
 * imports it gets the hardcoded fallback instead. If the two drift, importing the theme silently
 * changes colours that were supposed to be identical — which is exactly what `tokens.test.ts`'s
 * bridged-token assertions catch. Generating both from one source is what makes the drift
 * impossible rather than merely detected.
 *
 * Marker-delimited mode blocks make the write fail closed if the specialist sheet changes shape;
 * a replacement count of zero must never be reported as successful generation.
 */
function writeTokenFallbacks(filePath, valuesByMode) {
  let text = readFileSync(filePath, 'utf8');
  for (const mode of ['light', 'dark']) {
    const block = Object.entries(valuesByMode[mode] ?? {})
      .map(([name, hex]) => `    --lr-${name}: var(--lr-theme-${name}, ${hex});`)
      .join('\n');
    const pattern = new RegExp(
      `(/\\* chart fallback ramp: generated \\(${mode}\\) -- see scripts/generate-chart-palette\\.mjs \\*/\\n)[\\s\\S]*?(\\n[ \\t]*/\\* chart fallback ramp: end \\*/)`,
    );
    if (!pattern.test(text)) {
      throw new Error(`missing generated chart-fallback markers for ${mode} in specialist-tokens.styles.ts`);
    }
    text = text.replace(pattern, `$1${block}$2`);
  }
  writeFileSync(filePath, text, 'utf8');
}

const canonical = readCanonicalPalette(packageDir);
const lightSurface = canonicalPaletteColor(canonical, '--lr-theme-color-surface-default', 'light');
const darkSurface = canonicalPaletteColor(canonical, '--lr-theme-color-surface-default', 'dark');
const ramps = { light: solve(lightSurface, 'light'), dark: solve(darkSurface, 'dark') };
assertCanonicalPalette(canonical, Object.fromEntries(Object.entries(ramps).map(([mode, hexes]) =>
  [mode, Object.fromEntries(hexes.map((hex, index) => [`--lr-theme-color-chart-${index + 1}`, hex]))],
)));

// The chart component keeps its own JS copy of the light ramp, reached when the tokens cannot be
// resolved at all (no DOM, or an unparseable custom property). Hand-written, it silently outlived
// two regenerations of the CSS ramp and went on shipping colours that fail both the contrast and
// the colour-vision-deficiency guarantees this script exists to hold. Generated, it cannot.
const fallbackPath = join(packageDir, 'src', 'components', 'charts', 'chart', 'chart-colors.ts');
const fallbackBlock = ramps.light.map((hex) => `  '${hex}',`).join('\n');
const fallbackText = readFileSync(fallbackPath, 'utf8');
const fallbackPattern =
  /(\/\* chart fallback: generated -- see scripts\/generate-chart-palette\.mjs \*\/\nconst FALLBACK_SERIES_PALETTE = \[\n)[\s\S]*?(\n\] as const;)/;
if (!fallbackPattern.test(fallbackText)) throw new Error('missing chart-fallback markers in chart-colors.ts');
writeFileSync(fallbackPath, fallbackText.replace(fallbackPattern, `$1${fallbackBlock}$2`), 'utf8');

const optionPath = join(packageDir, 'src', 'theme', 'options', 'charts.ts');
const optionSource = readFileSync(optionPath, 'utf8');
const optionPattern = /(\/\* categorical options: generated -- see scripts\/generate-chart-palette\.mjs \*\/\n)[\s\S]*?(\n\/\* categorical options: end \*\/)/;
if (!optionPattern.test(optionSource)) throw new Error('missing categorical option markers in charts.ts');
const optionBlock = Object.entries(ramps).map(([mode, hexes]) =>
  `const ${mode.toUpperCase()}_CATEGORIES = Object.freeze([\n  ${hexes.map(hex => `'${hex}'`).join(', ')},\n]);`
).join('\n');
writeFileSync(optionPath, optionSource.replace(optionPattern, `$1${optionBlock}$2`), 'utf8');

writeTokenFallbacks(
  specialistTokensPath,
  Object.fromEntries(
    Object.entries(ramps).map(([mode, hexes]) => [
      mode,
      Object.fromEntries(hexes.map((hex, i) => [`color-chart-${i + 1}`, hex])),
    ]),
  ),
);

for (const [mode, hexes] of Object.entries(ramps)) {
  const surface = mode === 'light' ? lightSurface : darkSurface;
  const minContrast = Math.min(...hexes.map((hex) => contrast(hex, surface)));
  console.log(
    `${mode}: ${SERIES} series, min contrast ${minContrast.toFixed(2)}:1 (floor ${NON_TEXT_CONTRAST}), ` +
      `worst CVD separation ${worstSeparation(hexes).toFixed(3)} (floor ${CVD_MIN_DISTANCE})`,
  );
}

