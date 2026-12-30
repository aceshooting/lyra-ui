import type { OoxmlElement, OoxmlNode, OoxmlPackage } from '@docx-editor.dev/core/store';
import { parseDocxChart, type DocxChartModel } from './chart-model.js';
import { CHART_NS as C, OFFICE_REL_NS as R, resolveOoxmlPart, WORD_NS as W } from '../shared/ooxml.js';

const CHART_RELATIONSHIP = `${R}/chart`;
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const LIMITS = { nodes: 200_000, charts: 32, bytes: 2 * 1024 * 1024 };
const decoder = new TextDecoder('utf-8', { fatal: true });
// Chart parts are never edited, so their bytes objects key the parsed model across revisions.
const models = new WeakMap<Uint8Array, DocxChartModel | null>();
function chartModel(bytes: Uint8Array): DocxChartModel | null {
  let model = models.get(bytes);
  if (model === undefined) {
    try { model = bytes.length > LIMITS.bytes ? null : parseDocxChart(decoder.decode(bytes)); } catch { model = null; }
    models.set(bytes, model);
  }
  return model;
}

export interface DocxChartPlacement {
  /** The painted drawing's `data-drawing-node-id`. */
  readonly drawingId: string;
  readonly model: DocxChartModel;
}

interface ChartRef {
  readonly drawingId: string;
  readonly relId: string;
}

interface SubtreeChartEntry {
  readonly refs: readonly ChartRef[];
  readonly visited: number;
}

interface WalkFrame {
  readonly node: OoxmlElement;
  readonly drawing: string | null;
  readonly canCache: boolean;
  readonly startVisited: number;
  index: number;
  refs: ChartRef[] | undefined;
}

const EMPTY_REFS: readonly ChartRef[] = Object.freeze([]);
/** Cached chart refs per immutable OOXML subtree outside a `<w:drawing>`, keyed by frozen element identity. */
const subtreeChartRefs = new WeakMap<OoxmlElement, SubtreeChartEntry>();
/** Stable frozen placement wrappers per `(model, drawingId)` so unchanged charts preserve identity across prose edits. */
const placementCache = new WeakMap<DocxChartModel, Map<string, DocxChartPlacement>>();

function chartPlacement(drawingId: string, model: DocxChartModel): DocxChartPlacement {
  let byDrawing = placementCache.get(model);
  if (!byDrawing) {
    byDrawing = new Map();
    placementCache.set(model, byDrawing);
  }
  let entry = byDrawing.get(drawingId);
  if (!entry) {
    entry = Object.freeze({ drawingId, model });
    byDrawing.set(drawingId, entry);
  }
  return entry;
}

const element = (node: OoxmlNode): node is OoxmlElement => node.kind !== 'textValue';

function appendRefs(target: WalkFrame, refs: readonly ChartRef[]): void {
  if (!refs.length) return;
  if (!target.refs) target.refs = [...refs];
  else for (let i = 0; i < refs.length; i += 1) target.refs.push(refs[i]!);
}

function collectChartRefs(root: OoxmlNode): readonly ChartRef[] {
  if (!element(root) || (root.namespaceUri === MC && root.localName === 'Fallback')) return EMPTY_REFS;
  if (Object.isFrozen(root)) {
    const cached = subtreeChartRefs.get(root);
    if (cached !== undefined) return cached.refs;
  }
  const rootDrawing = root.namespaceUri === W && root.localName === 'drawing' ? root.id : null;
  const frames: WalkFrame[] = [{
    node: root,
    drawing: rootDrawing,
    canCache: Object.isFrozen(root),
    startVisited: 0,
    index: 0,
    refs: undefined,
  }];
  let visited = 1;
  let truncated = false;
  let allRefs: readonly ChartRef[] = EMPTY_REFS;
  while (frames.length) {
    const frame = frames[frames.length - 1]!;
    if (frame.index < frame.node.children.length) {
      if (visited >= LIMITS.nodes) { truncated = true; break; }
      const child = frame.node.children[frame.index++]!;
      // Markup-compatibility fallbacks are never painted; their content duplicates the chosen alternative.
      if (!element(child) || (child.namespaceUri === MC && child.localName === 'Fallback')) {
        visited += 1;
        continue;
      }
      const canCache = frame.drawing === null && Object.isFrozen(child);
      if (canCache) {
        const cached = subtreeChartRefs.get(child);
        if (cached !== undefined && visited + cached.visited <= LIMITS.nodes) {
          visited += cached.visited;
          appendRefs(frame, cached.refs);
          continue;
        }
      }
      visited += 1;
      const owner = child.namespaceUri === W && child.localName === 'drawing' ? child.id : frame.drawing;
      if (owner && child.namespaceUri === C && child.localName === 'chart') {
        const relId = child.attributes.find(attribute => attribute.namespaceUri === R && attribute.localName === 'id')?.value;
        if (relId) appendRefs(frame, [{ drawingId: owner, relId }]);
        continue;
      }
      if (child.children.length) {
        frames.push({ node: child, drawing: owner, canCache, startVisited: visited - 1, index: 0, refs: undefined });
      } else if (canCache) {
        subtreeChartRefs.set(child, { refs: EMPTY_REFS, visited: 1 });
      }
      continue;
    }
    frames.pop();
    const result = frame.refs ? Object.freeze(frame.refs) : EMPTY_REFS;
    if (frame.canCache && !truncated) {
      subtreeChartRefs.set(frame.node, { refs: result, visited: visited - frame.startVisited });
    }
    if (frames.length) appendRefs(frames[frames.length - 1]!, result);
    else allRefs = result;
  }
  if (truncated) {
    // Collect any chart refs already found on unfinished ancestor frames before the node cap.
    const partial: ChartRef[] = [];
    for (let i = 0; i < frames.length; i += 1) {
      const refs = frames[i]!.refs;
      if (refs) for (let j = 0; j < refs.length; j += 1) partial.push(refs[j]!);
    }
    return partial;
  }
  return allRefs;
}

/** Body charts with their cached series, read once per package revision; never throws. */
export function chartPlacements(pkg: OoxmlPackage): readonly DocxChartPlacement[] {
  try {
    const main = pkg.parts.get(pkg.mainDocumentPart);
    if (!main) return [];
    const relationships = pkg.relationships.get(main.name) ?? [];
    const chartRels = new Map<string, string>();
    for (let i = 0; i < relationships.length; i += 1) {
      const entry = relationships[i]!;
      if (entry.type === CHART_RELATIONSHIP && entry.targetMode !== 'External') {
        if (!chartRels.has(entry.id)) chartRels.set(entry.id, entry.rawTarget);
      }
    }
    if (chartRels.size === 0) return [];
    const refs = collectChartRefs(main.root);
    if (!refs.length) return [];
    const placements: DocxChartPlacement[] = [];
    const placed = new Set<string>();
    for (let i = 0; i < refs.length && placements.length < LIMITS.charts; i += 1) {
      const ref = refs[i]!;
      if (placed.has(ref.drawingId)) continue;
      const rawTarget = chartRels.get(ref.relId);
      const part = rawTarget ? resolveOoxmlPart(main.name, rawTarget) : null;
      const bytes = part ? pkg.partBytes.get(part) : undefined;
      const model = bytes ? chartModel(bytes) : null;
      if (model) {
        placed.add(ref.drawingId);
        placements.push(chartPlacement(ref.drawingId, model));
      }
    }
    return Object.freeze(placements);
  } catch { return []; }
}
