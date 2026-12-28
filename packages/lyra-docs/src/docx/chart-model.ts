import { SaxesParser } from 'saxes';
import { CHART_NS as C, DRAWING_MAIN_NS as A } from '../shared/ooxml.js';
import { clipText } from './text-clip.js';

const LIMITS = { bytes: 2 * 1024 * 1024, nodes: 50_000, depth: 64, series: 64, points: 2_000, text: 256 };
const BAR = new Set(['barChart', 'bar3DChart']);
const LINE = new Set(['lineChart', 'line3DChart', 'areaChart', 'area3DChart']);

/** Cached values of one DrawingML chart, in the vocabulary `lr-lite-chart` paints. */
export interface DocxChartModel {
  readonly type: 'bar' | 'line';
  readonly stacked: boolean;
  readonly title: string;
  readonly labels: readonly string[];
  readonly series: readonly Readonly<{ label: string; data: readonly (number | null)[] }>[];
}

interface Node { readonly uri: string; readonly name: string; readonly attributes: Record<string, string>; readonly children: Node[]; text: string }

/** Parse with explicit node, depth and size bounds; DTDs and processing instructions refuse. */
function tree(xml: string): Node | null {
  if (xml.length > LIMITS.bytes) return null;
  const parser = new SaxesParser({ xmlns: true });
  const root: Node = { uri: '', name: '#root', attributes: Object.create(null), children: [], text: '' };
  const stack: Node[] = [root];
  let nodes = 0, failed = false;
  const fail = () => { failed = true; };
  parser.on('error', fail);
  parser.on('doctype', fail);
  parser.on('processinginstruction', fail);
  parser.on('opentag', tag => {
    if (failed) return;
    if (++nodes > LIMITS.nodes || stack.length > LIMITS.depth) { fail(); return; }
    const attributes: Record<string, string> = Object.create(null);
    for (const attribute of Object.values(tag.attributes)) if (!attribute.uri) attributes[attribute.local] = attribute.value;
    const node: Node = { uri: tag.uri, name: tag.local, attributes, children: [], text: '' };
    stack.at(-1)!.children.push(node);
    stack.push(node);
  });
  // Keep enough of a node's text for surrounding whitespace to trim away, however many chunks deliver it.
  const append = (text: string) => {
    if (failed || stack.length < 2) return;
    const node = stack.at(-1)!;
    node.text += text.slice(0, Math.max(0, LIMITS.text * 2 - node.text.length));
  };
  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', () => { if (!failed) stack.pop(); });
  try { parser.write(xml).close(); } catch { return null; }
  // Without a failure the parser has seen exactly one root element: a missing one is an error it reports.
  return failed ? null : root.children[0]!;
}

const child = (node: Node | undefined, uri: string, name: string) => node?.children.find(entry => entry.uri === uri && entry.name === name);
const children = (node: Node, uri: string, name: string) => node.children.filter(entry => entry.uri === uri && entry.name === name);
function descendants(node: Node | undefined, uri: string, name: string, found: Node[] = []): Node[] {
  for (const entry of node?.children ?? []) {
    if (entry.uri === uri && entry.name === name) found.push(entry);
    descendants(entry, uri, name, found);
  }
  return found;
}
const clip = (text: string) => clipText(text.trim(), LIMITS.text);

/** Cached points (`c:strCache`/`c:numCache`) keyed by their declared index. A multi-level category
 * cache contributes only its first `c:lvl`, the leaf labels; outer grouping levels would overwrite them.
 * Null when a point lies beyond the limit. */
function points(reference: Node | undefined): Map<number, string> | null {
  const values = new Map<number, string>();
  const multiLevel = descendants(reference, C, 'multiLvlStrCache')[0];
  const source = multiLevel ? child(multiLevel, C, 'lvl') : reference;
  for (const point of descendants(source, C, 'pt')) {
    const declared = point.attributes['idx'] ?? '';
    if (!/^\d+$/.test(declared)) continue;
    const index = Number(declared);
    // Also an index far beyond the limit counts: without its point the chart would look complete.
    if (index >= LIMITS.points) return null;
    const value = child(point, C, 'v');
    if (value) values.set(index, value.text);
  }
  return values;
}

/** Read a supported bar, column, line or area chart from its own cached values; anything else is null. */
export function parseDocxChart(xml: string): DocxChartModel | null {
  const root = tree(xml);
  if (!root || root.uri !== C || root.name !== 'chartSpace') return null;
  const chart = child(root, C, 'chart'), plot = child(chart, C, 'plotArea');
  // A plot that combines chart kinds keeps the placeholder too: only one of its groups could be painted.
  const [group, ...others] = plot?.children.filter(entry => entry.uri === C && entry.name.endsWith('Chart')) ?? [];
  if (!group || others.length || !(BAR.has(group.name) || LINE.has(group.name))) return null;
  const grouping = child(group, C, 'grouping')?.attributes['val'] ?? '';
  // The painter has no percentage axis: the raw values would show wrong proportions.
  if (grouping === 'percentStacked') return null;
  const series = children(group, C, 'ser');
  // A chart over a limit keeps the placeholder: a part of its data would look like the whole.
  if (!series.length || series.length > LIMITS.series) return null;
  let count = 0;
  const parsed: { label: string; categories: Map<number, string>; values: Map<number, string> }[] = [];
  for (const [index, entry] of series.entries()) {
    const label = clip(descendants(child(entry, C, 'tx'), C, 'v')[0]?.text ?? '') || String(index + 1);
    const categories = points(child(entry, C, 'cat'));
    const values = points(child(entry, C, 'val'));
    if (!categories || !values) return null;
    for (const key of [...categories.keys(), ...values.keys()]) count = Math.max(count, key + 1);
    parsed.push({ label, categories, values });
  }
  if (!count) return null;
  const labels = Array.from({ length: count }, (_, index) =>
    clip(parsed.find(entry => entry.categories.has(index))?.categories.get(index) ?? String(index + 1)));
  const data = parsed.map(entry => Object.freeze({ label: entry.label, data: Object.freeze(Array.from({ length: count }, (_, index) => {
    const value = entry.values.get(index);
    const number = value === undefined || value.trim() === '' ? NaN : Number(value);
    return Number.isFinite(number) ? number : null;
  })) }));
  if (data.every(entry => entry.data.every(value => value === null))) return null;
  const title = child(chart, C, 'title');
  // Rich text runs first; a title linked to a cell keeps its cached value in `c:strRef`.
  const titleRuns = descendants(title, A, 't').map(run => run.text).join('') ||
    descendants(child(child(child(title, C, 'tx'), C, 'strRef'), C, 'strCache'), C, 'v')[0]?.text || '';
  return Object.freeze({
    type: BAR.has(group.name) ? 'bar' : 'line',
    stacked: BAR.has(group.name) && grouping === 'stacked',
    title: clip(titleRuns || (data.length === 1 && child(chart, C, 'autoTitleDeleted')?.attributes['val'] !== '1' ? data[0]!.label : '')),
    labels: Object.freeze(labels),
    series: Object.freeze(data),
  });
}
