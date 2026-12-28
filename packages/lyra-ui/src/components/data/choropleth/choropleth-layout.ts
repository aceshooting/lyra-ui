import { finiteMidpoint, finiteNumber, finiteRatio, minMax } from '../../../internal/numbers.js';
import type { ChoroplethPolygon, ChoroplethRegion } from './choropleth-geometry.js';

export type LyraChoroplethProjection = 'equirectangular' | 'mercator';
export type LyraChoroplethPalette = 'sequential' | 'diverging';

export interface ChoroplethMark {
  id: string;
  label: string;
  value: number | null;
  path: string;
  labelWidth: number;
  labelX: number | null;
  labelY: number | null;
  position: number | null;
}

export interface ChoroplethLayoutResult {
  regions: ChoroplethMark[];
  /** True when decoded regions exist but no polygon has area or the projected bounds are degenerate. */
  invalid: boolean;
  /** Decoded regions left out of the plot because none of their polygons has drawable area. */
  omitted: ChoroplethRegion[];
  domain: readonly [number, number] | null;
  stops: { offset: number; value: number }[];
}

type Point = [number, number];

interface Polygon {
  rings: Point[][];
  center: number;
  area: number;
}

const MERCATOR_LIMIT = 85.05112878;
const DEGREES = 180 / Math.PI;

function project(polygon: ChoroplethPolygon, mercator: boolean): Polygon | undefined {
  const rings: Point[][] = [];
  let center = 0;
  let area = 0;
  for (const ring of polygon) {
    if (ring.length < 3) return;
    const projected: Point[] = [];
    let previous = 0;
    let shift = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const [lon, lat] of ring) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return;
      const jump = lon - previous;
      // A full turn explicitly traces the world boundary. Other dateline crossings use the short edge.
      if (projected.length && Math.abs(jump) > 180 && Math.abs(jump) < 360) shift -= Math.sign(jump) * 360;
      const x = lon + shift;
      const y = mercator
        ? -DEGREES * Math.asinh(Math.tan(Math.max(-MERCATOR_LIMIT, Math.min(MERCATOR_LIMIT, lat)) / DEGREES))
        : -lat;
      projected.push([x, y]);
      min = Math.min(min, x);
      max = Math.max(max, x);
      previous = lon;
    }
    const middle = (min + max) / 2;
    if (!rings.length) center = middle;
    const align = 360 * Math.round((center - middle) / 360);
    // Relative coordinates preserve area for small shapes far from the origin.
    const [ox, oy] = projected[0]!;
    let twiceArea = 0;
    for (let i = 0; i < projected.length; i++) {
      const a = projected[i]!;
      const b = projected[(i + 1) % projected.length]!;
      twiceArea += (a[0] - ox) * (b[1] - oy) - (a[1] - oy) * (b[0] - ox);
    }
    if (align) for (const p of projected) p[0] += align;
    area += (rings.length ? -1 : 1) * Math.abs(twiceArea);
    // One nonzero path draws the whole region: outer rings turn one way and holes the other, so a hole
    // empties only its own polygon and overlapping polygons stay filled.
    if ((twiceArea > 0) === (rings.length === 0)) projected.reverse();
    rings.push(projected);
  }
  return rings.length && area > 0 ? { rings, center, area } : undefined;
}

/** Place the map seam in the largest unoccupied gap between polygon centers. */
function alignPolygons(polygons: Polygon[]): void {
  const normalized = (lon: number) => ((lon % 360) + 360) % 360;
  const centers = polygons.map(p => normalized(p.center)).sort((a, b) => a - b);
  let cut = centers[0]!;
  let largest = cut + 360 - centers.at(-1)!;
  for (let i = 1; i < centers.length; i++) {
    const gap = centers[i]! - centers[i - 1]!;
    if (gap > largest) {
      cut = centers[i]!;
      largest = gap;
    }
  }
  for (const p of polygons) {
    const center = normalized(p.center);
    const shift = 360 * Math.round((center + (center < cut ? 360 : 0) - p.center) / 360);
    if (shift) for (const ring of p.rings) for (const point of ring) point[0] += shift;
  }
}

/** Find a filled horizontal interval of one polygon; its holes count by the even-odd rule. */
function interior(polygon: Polygon): [number, number, number] | undefined {
  let low = Infinity;
  let high = -Infinity;
  for (const p of polygon.rings[0]!) {
    low = Math.min(low, p[1]);
    high = Math.max(high, p[1]);
  }
  const collectCuts = (scanY: number, rejectVertex: boolean): number[] | undefined => {
    const cuts: number[] = [];
    for (const ring of polygon.rings) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!;
        if (rejectVertex && a[1] === scanY) return undefined;
        const b = ring[(i + 1) % ring.length]!;
        if ((a[1] > scanY) === (b[1] > scanY)) continue;
        cuts.push(a[0] + (scanY - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
    }
    return cuts;
  };
  let levels: number[] | undefined;
  let best = 0;
  let point: [number, number, number] | undefined;
  for (const fraction of [0.5, 0.375, 0.625, 0.25, 0.75, 0.125, 0.875, 0.0625, 0.9375]) {
    let y = low + fraction * (high - low);
    let cuts = collectCuts(y, true);
    if (!cuts) {
      // At a vertex an even-odd interval can coincide with a horizontal boundary.
      levels ??= [...new Set(polygon.rings.flatMap(ring => ring.map(p => p[1])))].sort((a, b) => a - b);
      const level = levels.indexOf(y);
      const above = level >= 0 ? levels[level + 1] : undefined;
      if (above === undefined) continue;
      y += (above - y) / 2;
      if (!(y > levels[level]! && y < above)) continue;
      cuts = collectCuts(y, false)!;
    }
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i += 2) {
      const left = cuts[i - 1]!;
      const width = cuts[i]! - left;
      const x = left + width / 2;
      if (width > best && x > left && x < cuts[i]!) {
        best = width;
        point = [x, y, width];
      }
    }
  }
  return point;
}

interface ProjectedRegion {
  readonly region: ChoroplethRegion;
  readonly polygons: readonly Polygon[];
  /** The widest filled horizontal span of the largest polygon, as `[x, y, width]` projected units. */
  readonly label: readonly [number, number, number] | undefined;
}

/** Projected geometry, which depends on neither the plot size nor the palette. */
export interface ChoroplethProjection {
  readonly entries: readonly ProjectedRegion[];
  /** Decoded regions left out of the plot because none of their polygons has drawable area. */
  readonly omitted: readonly ChoroplethRegion[];
  /** True when decoded regions exist but no polygon has area or the projected bounds are degenerate. */
  readonly invalid: boolean;
  readonly bounds: { readonly minX: number; readonly minY: number; readonly dx: number; readonly dy: number } | null;
}

/**
 * Projects decoded geographic polygons once: projection trigonometry, seam alignment, areas,
 * bounds and label spans are independent of the plot size and palette, so resizing the plot or
 * switching palettes only re-runs `fitChoropleth()`.
 */
export function projectChoropleth(
  regions: readonly ChoroplethRegion[],
  projection: LyraChoroplethProjection = 'equirectangular',
): ChoroplethProjection {
  const entries: { region: ChoroplethRegion; polygons: Polygon[] }[] = [];
  const omitted: ChoroplethRegion[] = [];
  for (const region of regions) {
    const polygons = region.polygons.map(p => project(p, projection === 'mercator')).filter((p): p is Polygon => !!p);
    if (polygons.length) entries.push({ region, polygons });
    else omitted.push(region);
  }
  if (!entries.length) return { entries: [], omitted, invalid: regions.length > 0, bounds: null };
  const polygons = entries.flatMap(entry => entry.polygons);
  alignPolygons(polygons);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of polygons) for (const ring of p.rings) for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const dx = maxX - minX;
  const dy = maxY - minY;
  if (!(dx > 0 && dy > 0)) return { entries: [], omitted, invalid: true, bounds: null };
  return {
    entries: entries.map(({ region, polygons: parts }) => ({
      region,
      polygons: parts,
      label: interior(parts.reduce((a, b) => a.area >= b.area ? a : b)),
    })),
    omitted,
    invalid: false,
    bounds: { minX, minY, dx, dy },
  };
}

/** Fitted SVG paths and label anchors, independent of the active color palette. */
export interface ChoroplethGeometryFit {
  readonly regions: readonly Omit<ChoroplethMark, 'position'>[];
  /** True when decoded regions exist but no polygon has area or the projected bounds are degenerate. */
  readonly invalid: boolean;
  /** Decoded regions left out of the plot because none of their polygons has drawable area. */
  readonly omitted: readonly ChoroplethRegion[];
  /** Finite numeric extent across fitted regions, or `null` when all values are missing. */
  readonly extent: readonly [number, number] | null;
}

/** Fit projected polygons into SVG coordinates with one scale for both projected axes. */
export function fitChoroplethGeometry(
  projected: ChoroplethProjection,
  width = 1,
  height = 1,
): ChoroplethGeometryFit {
  if (finiteNumber(width, 0) <= 0 || finiteNumber(height, 0) <= 0) {
    return { regions: [], invalid: false, omitted: [], extent: null };
  }
  const omitted = [...projected.omitted];
  const { entries, bounds } = projected;
  if (!bounds) {
    return { regions: [], invalid: projected.invalid, omitted, extent: null };
  }
  const { minX, minY, dx, dy } = bounds;
  const ratio = dx / dy;
  const w = Math.min(width, height * ratio);
  const h = Math.min(height, width / ratio);
  const px = (x: number) => (width - w) / 2 + (x - minX) / dx * w;
  const py = (y: number) => (height - h) / 2 + (y - minY) / dy * h;
  const values: number[] = [];
  const regions: Omit<ChoroplethMark, 'position'>[] = [];
  for (const { region, polygons: parts, label } of entries) {
    const path = parts.flatMap(p => p.rings.map(ring =>
      ring.map(([x, y], i) => `${i ? 'L' : 'M'}${px(x)},${py(y)}`).join('') + 'Z'
    )).join('');
    const value = region.value !== null && Number.isFinite(region.value) ? region.value + 0 : null;
    if (value !== null) values.push(value);
    regions.push({
      id: region.id,
      label: region.label,
      value,
      path,
      labelWidth: label ? label[2] / dx * w : 0,
      labelX: label ? px(label[0]) : null,
      labelY: label ? py(label[1]) : null,
    });
  }
  return { regions, invalid: false, omitted, extent: minMax(values) ?? null };
}

/** Map fitted regions and legend stops onto a sequential or diverging color scale. */
export function colorChoropleth(
  fitted: ChoroplethGeometryFit,
  palette: LyraChoroplethPalette = 'sequential',
): ChoroplethLayoutResult {
  let domain: readonly [number, number] | null = null;
  let stops: { offset: number; value: number }[] = [];
  if (fitted.extent) {
    const [low, high] = fitted.extent;
    const extent = Math.max(Math.abs(low), Math.abs(high));
    const [min, max]: [number, number] = palette === 'diverging' ? [extent ? -extent : 0, extent] : [low, high];
    domain = [min, max];
    stops = min === max ? [{ offset: 0.5, value: min }] : [
      { offset: 0, value: min },
      { offset: 0.5, value: finiteMidpoint(min, max) },
      { offset: 1, value: max },
    ];
  }
  const regions: ChoroplethMark[] = fitted.regions.map(region => ({
    ...region,
    position: region.value !== null && domain ? finiteRatio(region.value, domain[0], domain[1], 0.5) : null,
  }));
  return { regions, invalid: fitted.invalid, omitted: [...fitted.omitted], domain, stops };
}

/** Fit projected polygons into SVG coordinates with one scale for both projected axes. */
function fitChoropleth(
  projected: ChoroplethProjection, width = 1, height = 1,
  palette: LyraChoroplethPalette = 'sequential',
): ChoroplethLayoutResult {
  return colorChoropleth(fitChoroplethGeometry(projected, width, height), palette);
}

/** @internal Project and fit in one step. */
export function layoutChoropleth(
  regions: readonly ChoroplethRegion[], width = 1, height = 1,
  projection: LyraChoroplethProjection = 'equirectangular',
  palette: LyraChoroplethPalette = 'sequential',
): ChoroplethLayoutResult {
  return fitChoropleth(projectChoropleth(regions, projection), width, height, palette);
}
