// Categorical chart ramp search shared by the canonical ramp (generate-chart-palette.mjs) and the
// accent-seeded ramps every named accent ships (style-axes-model.mjs).
// A ramp that survives dichromacy cannot rely on hue alone: lightness is the one channel every form
// of colour blindness preserves. Each ramp is therefore grown by greedy farthest-point search over
// a candidate pool that already clears the contrast floor, maximising worst-case separation under
// all three dichromacies. The search is deterministic, so generated files stay fresh.

import { checkAdjacentLightChartSeries } from './chart-palette-contract.mjs';
import { srgbToLinear, linearToSrgb, toSrgbHex } from './palette-canonical.mjs';

export const SERIES = 8;
export const NON_TEXT_CONTRAST = 3;
export const CVD_MIN_DISTANCE = 0.1;
// Headroom over the gate's own thresholds (3 and 0.1), so a later hand-tweak of a surface token
// does not immediately push a generated value under the line. The CVD figure is modest on purpose:
// eight mutually-distinguishable series is close to the practical ceiling for one ramp, and asking
// for much more separation than the gate requires simply makes the search unsatisfiable.
const CONTRAST_TARGET = 3.35;
const CVD_TARGET = 0.115;

const channels = (hex) => [0, 2, 4].map((i) => srgbToLinear(parseInt(hex.slice(1 + i, 3 + i), 16) / 255));
const luminance = (hex) => {
  const [r, g, b] = channels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

const CVD = {
  protanopia: [0.170556992, 0.829443014, 0, 0.170556991, 0.829443008, 0, -0.004517144, 0.004517144, 1],
  deuteranopia: [0.33066007, 0.66933993, 0, 0.33066007, 0.66933993, 0, -0.02785538, 0.02785538, 1],
  tritanopia: [1, 0.1273989, -0.1273989, 0, 0.8739093, 0.1260907, 0, 0.8739093, 0.1260907],
};

function simulate(hex, kind) {
  const [r, g, b] = channels(hex);
  const m = CVD[kind];
  const out = [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
  return `#${out.map((c) => Math.round(Math.min(1, Math.max(0, linearToSrgb(c))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function oklab(hex) {
  const [r, g, b] = channels(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

// Simulated OKLab coordinates per dichromacy, memoised: the searches compare the same colours often.
const pointCache = new Map();
function points(hex) {
  if (!pointCache.has(hex)) pointCache.set(hex, Object.keys(CVD).map((kind) => oklab(simulate(hex, kind))));
  return pointCache.get(hex);
}

/** Closest OKLab distance between two colours under any of the three dichromacies. */
function gap(a, b) {
  const pa = points(a);
  const pb = points(b);
  let result = Infinity;
  for (let k = 0; k < pa.length; k += 1) {
    const l = pa[k][0] - pb[k][0], a = pa[k][1] - pb[k][1], b = pa[k][2] - pb[k][2];
    result = Math.min(result, l * l + a * a + b * b);
  }
  return Math.sqrt(result);
}

/** OKLCH hue angle in degrees. */
const hueCache = new Map();
function hue(hex) {
  if (!hueCache.has(hex)) {
    const [, a, b] = oklab(hex);
    hueCache.set(hex, ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360);
  }
  return hueCache.get(hex);
}

/** Closest pair, under any dichromacy, between one colour and a set. */
function separationFrom(hex, chosen) {
  let score = Infinity;
  for (const taken of chosen) score = Math.min(score, gap(hex, taken));
  return score;
}

/** Worst-case separation of a candidate set: the closest pair under any dichromacy. */
export function worstSeparation(hexes) {
  let worst = Infinity;
  for (let i = 1; i < hexes.length; i += 1) worst = Math.min(worst, separationFrom(hexes[i], hexes.slice(0, i)));
  return worst;
}

// Accent ramps need this resolution too: a coarser grid cannot meet the floors on every surface.
const FINE_GRID = { hue: 5, lightness: 0.02, chroma: [0.08, 0.12, 0.16, 0.2] };

/**
 * Hue x lightness x chroma candidates that clear the contrast target on the primary surface and the
 * non-text floor on every other given surface.
 */
function candidatePool([primary, ...others], grid = FINE_GRID) {
  const pool = [];
  for (let h = 0; h < 360; h += grid.hue) {
    for (let l = 0.25; l <= 0.95; l += grid.lightness) {
      for (const chroma of grid.chroma) {
        const hex = toSrgbHex({ L: l, C: chroma, H: h });
        if (contrast(hex, primary) >= CONTRAST_TARGET && others.every((surface) => contrast(hex, surface) >= NON_TEXT_CONTRAST)) pool.push(hex);
      }
    }
  }
  return pool;
}

/**
 * Grows `chosen` to eight entries. Without `harmony` each step takes the candidate farthest (under
 * every dichromacy) from everything chosen. With `harmony`, any candidate within `slack` of that
 * best separation qualifies, and the one whose hue sits closest to a harmony angle wins.
 */
function grow(pool, chosen, { harmony = [], slack = 0 } = {}) {
  const hueGap = (hex) => Math.min(...harmony.map((angle) => Math.abs(((hue(hex) - angle + 540) % 360) - 180)));
  while (chosen.length < SERIES) {
    const scored = pool.filter((hex) => !chosen.includes(hex)).map((hex) => [hex, separationFrom(hex, chosen)]);
    const best = Math.max(...scored.map(([, score]) => score));
    let pick = scored.find(([, score]) => score === best)[0];
    if (harmony.length && slack) {
      const qualified = scored.filter(([, score]) => score >= best * (1 - slack));
      pick = qualified.reduce((winner, entry) => (hueGap(entry[0]) < hueGap(winner[0]) ? entry : winner))[0];
    }
    chosen.push(pick);
  }
  return chosen;
}

/** Alternate lower and upper luminance halves so adjacent thin marks differ in tone. */
function alternate(sorted) {
  const half = sorted.length / 2;
  return sorted.slice(0, half).flatMap((hex, index) => [hex, sorted[index + half]]);
}

/**
 * The canonical ramp for one mode: seeded with the entry farthest from the surface, so the first
 * series is unambiguously visible rather than merely compliant.
 */
export function solveCanonicalRamp(surface, mode) {
  const dark = luminance(surface) < 0.2;
  const pool = candidatePool([surface]);
  if (pool.length < SERIES) throw new Error(`no candidates clear the contrast floor for the ${mode} ramp`);
  const chosen = grow(pool, [pool.reduce((best, hex) => (contrast(hex, surface) > contrast(best, surface) ? hex : best), pool[0])]);
  const separation = worstSeparation(chosen);
  if (separation < CVD_TARGET) throw new Error(`the ${mode} ramp only reached ${separation.toFixed(3)} separation, below ${CVD_TARGET}`);
  const sorted = chosen.sort((a, b) => dark ? luminance(b) - luminance(a) : luminance(a) - luminance(b));
  if (dark) return sorted;
  const alternating = alternate(sorted);
  const findings = checkAdjacentLightChartSeries(alternating);
  if (findings.length) throw new Error(findings.join('\n'));
  return alternating;
}

/** Analogous, split-complementary and complementary angles around the accent hue. */
const HARMONY_OFFSETS = [0, 30, -30, 150, -150, 180];
const HARMONY_SLACK = 0.15;

/**
 * An accent ramp: series 1 is the accent's own loud brand fill; the other seven are grown by the
 * same farthest-point search, preferring hues in harmony with the accent while staying within 15%
 * of the best available separation. Every series clears the contrast target on every reference
 * surface of the mode, since a named accent combines with any look.
 */
export function solveAccentRamp(brand, surfaces, mode, label) {
  const dark = surfaces.every((surface) => luminance(surface) < 0.2);
  if (contrast(brand, surfaces[0]) < CONTRAST_TARGET || surfaces.some((surface) => contrast(brand, surface) < NON_TEXT_CONTRAST)) throw new Error(`${label}: ${mode} brand fill misses the chart contrast target`);
  const pool = candidatePool(surfaces);
  if (pool.length < SERIES) throw new Error(`${label}: no ${mode} chart candidates clear the contrast floor`);
  const harmony = HARMONY_OFFSETS.map((offset) => (hue(brand) + offset + 360) % 360);
  let chosen = refine(pool, grow(pool, [brand], { harmony, slack: HARMONY_SLACK }));
  if (worstSeparation(chosen) < CVD_TARGET) {
    const plain = refine(pool, grow(pool, [brand]));
    if (worstSeparation(plain) > worstSeparation(chosen)) chosen = plain;
  }
  // A fixed first series costs the search some freedom, so an accent ramp is held to the gate's own
  // floor rather than the canonical ramp's headroom target.
  const separation = worstSeparation(chosen);
  if (separation < CVD_MIN_DISTANCE) throw new Error(`${label}: the ${mode} ramp only reached ${separation.toFixed(3)} separation, below ${CVD_MIN_DISTANCE}`);
  const rest = chosen.slice(1).sort((a, b) => dark ? luminance(b) - luminance(a) : luminance(a) - luminance(b));
  if (dark) return [brand, ...rest];
  // Light marks alternate in tone. Series 1 is fixed, so place the rest to maximise the weakest
  // neighbouring tonal step, then require the shared 1.5:1 contract.
  const order = bestAdjacentOrder(brand, rest);
  const findings = checkAdjacentLightChartSeries(order);
  if (findings.length) throw new Error(`${label}: ${findings.join('\n')}`);
  return order;
}

/**
 * Greedy growth is order-dependent and a fixed first series constrains it, so improve the result by
 * single replacements: any series but the first may swap for a pool candidate that raises the
 * worst-case separation, until no swap does.
 */
function refine(pool, chosen) {
  const worst = (set) => {
    let result = Infinity;
    for (let i = 0; i < set.length; i += 1) for (let j = i + 1; j < set.length; j += 1) result = Math.min(result, gap(set[i], set[j]));
    return result;
  };
  let current = [...chosen];
  let score = worst(current);
  for (let improved = true; improved;) {
    improved = false;
    for (let index = 1; index < current.length; index += 1) {
      const others = current.filter((_, other) => other !== index);
      for (const hex of pool) {
        if (current.includes(hex)) continue;
        let candidate = Infinity;
        for (const other of others) candidate = Math.min(candidate, gap(hex, other));
        if (candidate <= score) continue;
        const next = current.map((entry, other) => (other === index ? hex : entry));
        const nextScore = worst(next);
        if (nextScore > score) [current, score, improved] = [next, nextScore, true];
      }
    }
  }
  return current;
}

function bestAdjacentOrder(first, rest) {
  let best = null;
  let bestScore = -Infinity;
  const visit = (order, remaining) => {
    if (!remaining.length) {
      let score = Infinity;
      for (let i = 1; i < order.length; i += 1) score = Math.min(score, contrast(order[i - 1], order[i]));
      if (score > bestScore) [best, bestScore] = [order, score];
      return;
    }
    remaining.forEach((hex, index) => visit([...order, hex], remaining.filter((_, other) => other !== index)));
  };
  visit([first], rest);
  return best;
}
