import { literalSetConverter } from '../../../internal/converters.js';
import { isSvgElement } from '../../../internal/dom-guards.js';
import {
  hasPeerMethods,
  resolveOptionalPeerCapability,
  type HtmlSanitizer,
} from '../../../internal/optional-peer-capabilities.js';
import {
  assertPassiveSvgLimits,
  elementsIncludingTemplateContents,
} from '../../../internal/passive-markup.js';
import { CSS_IMAGE_FUNCTION, sanitizeCssColor } from '../../../internal/safe-css.js';

/** Accepted values for `<lr-diagram-viewer>`'s `format` attribute/property. */
export type LyraDiagramFormat = 'auto' | 'mermaid' | 'flowchart' | 'sequence';

/** Concrete diagram format resolved for rendering or custom renderer registration. */
export type LyraDiagramResolvedFormat = 'mermaid' | 'flowchart' | 'sequence';

/** Resolved theme palette sampled from `--lr-*` design tokens via `getComputedStyle`. */
export interface LyraDiagramTheme {
  readonly mode: 'light' | 'dark';
  readonly surface: string;
  readonly surfaceRaised: string;
  readonly text: string;
  readonly textQuiet: string;
  readonly border: string;
  readonly brand: string;
  readonly brandQuiet: string;
  readonly onBrand: string;
  readonly font: string;
  readonly fontMono: string;
}

/** Context passed to a registered {@link LyraDiagramRenderer}. */
export interface LyraDiagramRenderContext {
  readonly format: LyraDiagramResolvedFormat;
  readonly theme: LyraDiagramTheme;
  readonly direction: 'ltr' | 'rtl';
  readonly locale: string;
  readonly signal?: AbortSignal;
}

/** Function that renders diagram source text into raw SVG markup (sanitized before DOM insertion). */
export type LyraDiagramRenderer = (
  code: string,
  context: LyraDiagramRenderContext,
) => string | Promise<string>;

/** Structural contract for an optional `mermaid`-compatible peer module. */
export interface LyraMermaidLike {
  initialize?(config: Record<string, unknown>): void;
  render(id: string, text: string): Promise<string | { svg: string }> | string | { svg: string };
}

/** Closed-set reflected attribute converter for `format`. */
export const diagramFormatConverter = literalSetConverter<LyraDiagramFormat>(
  ['auto', 'mermaid', 'flowchart', 'sequence'],
  'auto',
);

/** Thrown when diagram source text cannot be parsed or produces no SVG output. */
export class DiagramSyntaxError extends Error {
  constructor(message = 'Diagram syntax could not be parsed.') {
    super(message);
    this.name = 'DiagramSyntaxError';
  }
}

/** Thrown when diagram input exceeds structural complexity or size limits. */
export class DiagramLimitError extends Error {
  constructor(message = 'Diagram exceeds maximum supported size.') {
    super(message);
    this.name = 'DiagramLimitError';
  }
}

/** Sanitized SVG payload ready for shadow-DOM insertion and string export. */
export interface SanitizedDiagramSvg {
  readonly svg: string;
  readonly nodes: readonly Node[];
  readonly width: number | null;
  readonly height: number | null;
}

const VALID_RESOLVED_FORMATS: ReadonlySet<string> = new Set<LyraDiagramResolvedFormat>([
  'mermaid',
  'flowchart',
  'sequence',
]);

const MAX_DIAGRAM_SOURCE_CHARS = 100_000;
const MAX_FLOWCHART_NODES = 200;
const MAX_FLOWCHART_EDGES = 400;
const MAX_SEQUENCE_PARTICIPANTS = 64;
const MAX_SEQUENCE_MESSAGES = 300;
const MAX_LABEL_CHARS = 80;

const FLOWCHART_HEADER_RE = /^(?:flowchart|graph)(?:\s+(TD|TB|BT|LR|RL))?\s*;?$/i;
const SEQUENCE_HEADER_RE = /^sequenceDiagram\s*;?$/i;
const PARTICIPANT_RE = /^(?:participant|actor)\s+([A-Za-z0-9_.-]+)(?:\s+as\s+(.+))?$/i;
// The sender is matched lazily: its name may contain `-`, which would otherwise take a dash of `-->>`.
const SEQUENCE_MSG_RE = /^([A-Za-z0-9_.-]+?)\s*(-->>|->>|-->|->)\s*([A-Za-z0-9_.-]+)\s*:\s*(.*)$/;
const NODE_ID_RE = /^[A-Za-z0-9_.-]+$/;

const FORBIDDEN_SVG_TAGS: ReadonlySet<string> = new Set([
  'a',
  'animate',
  'animatecolor',
  'animatemotion',
  'animatetransform',
  'audio',
  'canvas',
  'discard',
  'embed',
  'feimage',
  'foreignobject',
  'iframe',
  'link',
  'meta',
  'mpath',
  'object',
  'script',
  'set',
  'slot',
  'style',
  'video',
]);

const FORBIDDEN_SVG_ATTRS: ReadonlySet<string> = new Set([
  'autofocus',
  'contenteditable',
  'exportparts',
  'href',
  'inert',
  'part',
  'slot',
  'src',
  'srcdoc',
  'style',
  'tabindex',
  'xlink:href',
]);

const SVG_PAINT_ATTRS: ReadonlySet<string> = new Set([
  'clip-path',
  'fill',
  'filter',
  'marker',
  'marker-end',
  'marker-mid',
  'marker-start',
  'mask',
  'stroke',
]);

const LOCAL_FRAGMENT_URL = /^[ \t\n\r\f]*url\([ \t\n\r\f]*(['"]?)#([A-Za-z_][\w:.-]*)\1[ \t\n\r\f]*\)[ \t\n\r\f]*$/i;

const customRenderers = new Map<LyraDiagramResolvedFormat, LyraDiagramRenderer>();
const registryListeners = new Set<() => void>();
let mermaidRenderCounter = 0;

function notifyRegistryListeners(): void {
  for (const listener of [...registryListeners]) listener();
}

/**
 * Registers a custom renderer for `'mermaid'`, `'flowchart'`, or `'sequence'` diagrams.
 * All SVG output returned by registered renderers is unconditionally sanitized with DOMPurify
 * before entering the shadow DOM. Returns an unregister callback.
 */
export function registerDiagramRenderer(
  format: LyraDiagramResolvedFormat,
  renderer: LyraDiagramRenderer,
): () => void {
  if (!VALID_RESOLVED_FORMATS.has(format)) {
    throw new TypeError(`Unsupported diagram format: ${String(format)}`);
  }
  if (typeof renderer !== 'function') {
    throw new TypeError('Diagram renderer must be a function.');
  }
  customRenderers.set(format, renderer);
  notifyRegistryListeners();
  return () => {
    unregisterDiagramRenderer(format, renderer);
  };
}

/** Removes a registered custom diagram renderer for `format`. */
export function unregisterDiagramRenderer(
  format: LyraDiagramResolvedFormat,
  renderer?: LyraDiagramRenderer,
): void {
  if (!VALID_RESOLVED_FORMATS.has(format)) return;
  if (renderer !== undefined && customRenderers.get(format) !== renderer) return;
  if (customRenderers.delete(format)) notifyRegistryListeners();
}

/** Returns the custom renderer currently registered for `format`, if any. */
export function getDiagramRenderer(
  format: LyraDiagramResolvedFormat,
): LyraDiagramRenderer | undefined {
  return customRenderers.get(format);
}

/** Subscribes a viewer instance to custom-renderer registry mutations. */
export function subscribeDiagramRenderers(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => {
    registryListeners.delete(listener);
  };
}

function isMermaidLike(value: unknown): value is LyraMermaidLike {
  return hasPeerMethods(value, 'render');
}

/**
 * Adapts a `mermaid`-compatible module into a {@link LyraDiagramRenderer} that synchronizes
 * light/dark theme tokens and returns raw SVG markup for DOMPurify sanitization.
 */
export function createMermaidDiagramRenderer(mermaidModule: unknown): LyraDiagramRenderer {
  const peer = resolveOptionalPeerCapability(mermaidModule, isMermaidLike);
  if (!peer) {
    throw new TypeError('Expected a mermaid-compatible module with a render() method.');
  }
  return async (code: string, context: LyraDiagramRenderContext): Promise<string> => {
    peer.initialize?.({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: context.theme.mode === 'dark' ? 'dark' : 'default',
      themeVariables: {
        background: context.theme.surface,
        primaryColor: context.theme.brandQuiet,
        primaryTextColor: context.theme.text,
        primaryBorderColor: context.theme.brand,
        lineColor: context.theme.border,
        secondaryColor: context.theme.surfaceRaised,
        tertiaryColor: context.theme.surface,
        fontFamily: context.theme.font,
      },
    });
    const id = `lr-diagram-${++mermaidRenderCounter}`;
    const rendered = await peer.render(id, code);
    const svg = typeof rendered === 'string'
      ? rendered
      : rendered && typeof rendered === 'object' && typeof rendered.svg === 'string'
        ? rendered.svg
        : '';
    if (!svg.trim()) throw new DiagramSyntaxError('Mermaid renderer returned empty SVG output.');
    return svg;
  };
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;');
}

function truncateLabel(value: string): string {
  const collapsed = value.replace(/\s+/g, ' ').trim();
  const points = Array.from(collapsed);
  return points.length > MAX_LABEL_CHARS
    ? `${points.slice(0, MAX_LABEL_CHARS - 1).join('').trimEnd()}…`
    : collapsed;
}

function safeColor(value: string, fallback: string): string {
  return sanitizeCssColor(value) ?? fallback;
}

function safeFontFamily(value: string, fallback: string): string {
  const cleaned = value.replace(/[<>&"'\\;{}]/g, '').trim();
  return cleaned || fallback;
}

function stripCommentsAndBlankLines(code: string): string[] {
  const result: string[] = [];
  for (const rawLine of code.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('%%')) continue;
    result.push(trimmed);
  }
  return result;
}

/** Detects the concrete diagram format from `format` and the first non-comment line of `code`. */
export function detectDiagramFormat(
  code: string,
  format: LyraDiagramFormat,
): LyraDiagramResolvedFormat {
  if (format !== 'auto') return format;
  const lines = stripCommentsAndBlankLines(code);
  const first = lines[0] ?? '';
  if (SEQUENCE_HEADER_RE.test(first)) return 'sequence';
  if (FLOWCHART_HEADER_RE.test(first)) return 'flowchart';
  return 'mermaid';
}

// ---------------------------------------------------------------------------
// Built-in peer-free Flowchart / Graph SVG renderer
// ---------------------------------------------------------------------------

type FlowDirection = 'TD' | 'BT' | 'LR' | 'RL';
type FlowNodeShape = 'rect' | 'round' | 'diamond';
type FlowEdgeKind = 'solid' | 'line' | 'dashed' | 'thick';

interface FlowNode {
  readonly id: string;
  label: string;
  shape: FlowNodeShape;
  explicitShape: boolean;
}

interface FlowEdge {
  readonly from: string;
  readonly to: string;
  readonly kind: FlowEdgeKind;
  readonly label: string;
}

interface ParsedFlowchart {
  readonly direction: FlowDirection;
  readonly nodes: readonly FlowNode[];
  readonly edges: readonly FlowEdge[];
}

function unquoteLabel(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith('\'') && trimmed.endsWith('\'')))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseNodeToken(
  token: string,
): { id: string; label: string; shape: FlowNodeShape; hasShape: boolean } | null {
  const trimmed = token.trim();
  if (!trimmed) return null;
  const openIndex = trimmed.search(/[[({]/);
  if (openIndex === -1) {
    return NODE_ID_RE.test(trimmed)
      ? { id: trimmed, label: trimmed, shape: 'rect', hasShape: false }
      : null;
  }
  const id = trimmed.slice(0, openIndex).trim();
  if (!NODE_ID_RE.test(id)) return null;
  const opener = trimmed[openIndex]!;
  const closer = opener === '[' ? ']' : opener === '(' ? ')' : '}';
  if (!trimmed.endsWith(closer)) return null;
  const inner = unquoteLabel(trimmed.slice(openIndex + 1, -1));
  if (!inner) return null;
  const shape: FlowNodeShape = opener === '[' ? 'rect' : opener === '(' ? 'round' : 'diamond';
  return { id, label: truncateLabel(inner), shape, hasShape: true };
}

interface EdgeMatch {
  readonly index: number;
  readonly end: number;
  readonly kind: FlowEdgeKind;
  readonly label: string;
}

const ARROW_SPACE_RE = /\s/;

function readPipeEdgeLabel(statement: string, start: number): { end: number; label: string } {
  if (statement[start] !== '|') return { end: start, label: '' };
  let cursor = start + 1;
  while (cursor < statement.length && statement[cursor] !== '|' && statement[cursor] !== '\n') {
    cursor += 1;
  }
  if (cursor > start + 1 && statement[cursor] === '|') {
    return { end: cursor + 1, label: statement.slice(start + 1, cursor) };
  }
  return { end: start, label: '' };
}

function matchInlineLabeledEdge(
  statement: string,
  index: number,
  opener: string,
  closer: string,
  forbidden: string,
  forbidLeadingGt: boolean,
): { end: number; label: string } | null {
  if (!statement.startsWith(opener, index)) return null;
  let cursor = index + opener.length;
  let sawLeadingSpace = false;
  while (cursor < statement.length && ARROW_SPACE_RE.test(statement[cursor]!)) {
    sawLeadingSpace = true;
    cursor += 1;
  }
  if (!sawLeadingSpace || cursor >= statement.length) return null;
  const labelStart = cursor;
  const firstChar = statement[labelStart]!;
  if (firstChar === '\n' || firstChar === forbidden || (forbidLeadingGt && firstChar === '>')) {
    return null;
  }
  cursor += 1;
  while (cursor < statement.length) {
    if (statement.startsWith(closer, cursor) && ARROW_SPACE_RE.test(statement[cursor - 1]!)) {
      let labelEnd = cursor;
      while (labelEnd > labelStart && ARROW_SPACE_RE.test(statement[labelEnd - 1]!)) {
        labelEnd -= 1;
      }
      if (labelEnd > labelStart) {
        return { end: cursor + closer.length, label: statement.slice(labelStart, labelEnd) };
      }
    }
    const ch = statement[cursor]!;
    if (ch === '\n' || ch === forbidden) break;
    cursor += 1;
  }
  return null;
}

const SIMPLE_EDGE_TOKENS: readonly (readonly [string, FlowEdgeKind])[] = [
  ['-->', 'solid'],
  ['-.->', 'dashed'],
  ['==>', 'thick'],
  ['---', 'line'],
];

const INLINE_EDGE_FORMS: readonly (readonly [string, string, string, boolean, FlowEdgeKind])[] = [
  ['--', '-->', '-', true, 'solid'],
  ['-.', '.->', '.', false, 'dashed'],
  ['==', '==>', '=', false, 'thick'],
];

function findTopLevelEdges(statement: string): EdgeMatch[] {
  const matches: EdgeMatch[] = [];
  let depth = 0;
  let quote = '';
  for (let i = 0; i < statement.length; ) {
    const ch = statement[i]!;
    if (quote) {
      if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === '"' || ch === '\'') {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      depth += 1;
      i += 1;
      continue;
    }
    if ((ch === ']' || ch === ')' || ch === '}') && depth > 0) {
      depth -= 1;
      i += 1;
      continue;
    }
    if (depth === 0) {
      let matched = false;
      for (const [token, kind] of SIMPLE_EDGE_TOKENS) {
        if (!statement.startsWith(token, i)) continue;
        const pipe = readPipeEdgeLabel(statement, i + token.length);
        matches.push({ index: i, end: pipe.end, kind, label: truncateLabel(pipe.label) });
        i = pipe.end;
        matched = true;
        break;
      }
      if (matched) continue;
      for (const [opener, closer, forbidden, forbidLeadingGt, kind] of INLINE_EDGE_FORMS) {
        const inlineMatch = matchInlineLabeledEdge(statement, i, opener, closer, forbidden, forbidLeadingGt);
        if (!inlineMatch) continue;
        matches.push({ index: i, end: inlineMatch.end, kind, label: truncateLabel(inlineMatch.label) });
        i = inlineMatch.end;
        matched = true;
        break;
      }
      if (matched) continue;
    }
    i += 1;
  }
  return matches;
}

function splitStatements(line: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === '\'') quote = ch;
    else if (ch === '[' || ch === '(' || ch === '{') depth += 1;
    else if ((ch === ']' || ch === ')' || ch === '}') && depth > 0) depth -= 1;
    else if (ch === ';' && depth === 0) {
      const segment = line.slice(start, i).trim();
      if (segment) parts.push(segment);
      start = i + 1;
    }
  }
  const tail = line.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseFlowchart(code: string): ParsedFlowchart {
  const lines = stripCommentsAndBlankLines(code);
  if (lines.length === 0) throw new DiagramSyntaxError('Empty flowchart diagram.');

  let direction: FlowDirection = 'TD';
  let startIndex = 0;
  const headerMatch = FLOWCHART_HEADER_RE.exec(lines[0]!);
  if (headerMatch) {
    const rawDir = (headerMatch[1] ?? 'TD').toUpperCase();
    direction = rawDir === 'TB' ? 'TD' : (rawDir as FlowDirection);
    startIndex = 1;
  }

  const nodeMap = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];

  const upsertNode = (parsed: {
    id: string;
    label: string;
    shape: FlowNodeShape;
    hasShape: boolean;
  }): FlowNode => {
    const existing = nodeMap.get(parsed.id);
    if (existing) {
      if (parsed.hasShape) {
        existing.label = parsed.label;
        existing.shape = parsed.shape;
        existing.explicitShape = true;
      }
      return existing;
    }
    if (nodeMap.size >= MAX_FLOWCHART_NODES) {
      throw new DiagramLimitError('Flowchart exceeds node limit.');
    }
    const created: FlowNode = {
      id: parsed.id,
      label: parsed.label,
      shape: parsed.shape,
      explicitShape: parsed.hasShape,
    };
    nodeMap.set(parsed.id, created);
    return created;
  };

  for (let i = startIndex; i < lines.length; i += 1) {
    for (const statement of splitStatements(lines[i]!)) {
      const foundEdges = findTopLevelEdges(statement);
      if (foundEdges.length === 0) {
        const single = parseNodeToken(statement);
        if (!single || !single.hasShape) {
          throw new DiagramSyntaxError(`Invalid flowchart statement: ${statement}`);
        }
        upsertNode(single);
        continue;
      }

      const segmentTokens: string[] = [];
      let cursor = 0;
      for (const edge of foundEdges) {
        segmentTokens.push(statement.slice(cursor, edge.index));
        cursor = edge.end;
      }
      segmentTokens.push(statement.slice(cursor));

      const parsedNodes = segmentTokens.map((segment) => parseNodeToken(segment));
      if (parsedNodes.some((node) => node === null)) {
        throw new DiagramSyntaxError(`Invalid flowchart edge statement: ${statement}`);
      }
      for (let edgeIdx = 0; edgeIdx < foundEdges.length; edgeIdx += 1) {
        if (edges.length >= MAX_FLOWCHART_EDGES) {
          throw new DiagramLimitError('Flowchart exceeds edge limit.');
        }
        const from = upsertNode(parsedNodes[edgeIdx]!);
        const to = upsertNode(parsedNodes[edgeIdx + 1]!);
        const edge = foundEdges[edgeIdx]!;
        edges.push({ from: from.id, to: to.id, kind: edge.kind, label: edge.label });
      }
    }
  }

  if (nodeMap.size === 0) {
    throw new DiagramSyntaxError('Flowchart contains no nodes.');
  }

  return { direction, nodes: Array.from(nodeMap.values()), edges };
}

interface BoxMetrics {
  readonly node: FlowNode;
  readonly width: number;
  readonly height: number;
  readonly rank: number;
  cx: number;
  cy: number;
}

function assignFlowRanks(nodes: readonly FlowNode[], edges: readonly FlowEdge[]): Map<string, number> {
  const outgoing = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const node of nodes) {
    outgoing.set(node.id, []);
    inDegree.set(node.id, 0);
  }
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    outgoing.get(edge.from)!.push(edge.to);
    inDegree.set(edge.to, inDegree.get(edge.to)! + 1);
  }

  const rank = new Map<string, number>();
  const queue: string[] = [];
  for (const node of nodes) {
    if (inDegree.get(node.id)! === 0) {
      rank.set(node.id, 0);
      queue.push(node.id);
    }
  }
  if (queue.length === 0) {
    rank.set(nodes[0]!.id, 0);
    queue.push(nodes[0]!.id);
  }

  const processed = new Set<string>();
  let head = 0;
  while (head < queue.length) {
    const id = queue[head++]!;
    processed.add(id);
    const currentRank = rank.get(id)!;
    for (const target of outgoing.get(id)!) {
      const nextRank = Math.min(nodes.length, currentRank + 1);
      if (!processed.has(target)) {
        const prev = rank.get(target) ?? -1;
        if (nextRank > prev) rank.set(target, nextRank);
        const remaining = inDegree.get(target)! - 1;
        inDegree.set(target, remaining);
        if (remaining <= 0) queue.push(target);
      }
    }
  }

  let fallbackRank = 0;
  for (const value of rank.values()) {
    if (value > fallbackRank) fallbackRank = value;
  }
  for (const node of nodes) {
    if (!rank.has(node.id)) {
      rank.set(node.id, fallbackRank);
      fallbackRank += 1;
    }
  }
  return rank;
}

function renderFlowchartSvg(
  code: string,
  context: LyraDiagramRenderContext,
): string {
  const parsed = parseFlowchart(code);
  const rankMap = assignFlowRanks(parsed.nodes, parsed.edges);

  const layersByRank = new Map<number, BoxMetrics[]>();
  const boxes = new Map<string, BoxMetrics>();
  for (const node of parsed.nodes) {
    const rank = rankMap.get(node.id)!;
    const textWidth = Array.from(node.label).length * 7.6;
    const isDiamond = node.shape === 'diamond';
    const width = Math.round(Math.max(isDiamond ? 118 : 104, Math.min(240, textWidth + (isDiamond ? 56 : 36))));
    const height = isDiamond ? 64 : 44;
    const metric: BoxMetrics = { node, width, height, rank, cx: 0, cy: 0 };
    boxes.set(node.id, metric);
    let layer = layersByRank.get(rank);
    if (!layer) {
      layer = [];
      layersByRank.set(rank, layer);
    }
    layer.push(metric);
  }

  const sortedRanks = Array.from(layersByRank.keys()).sort((a, b) => a - b);
  const layers = sortedRanks.map((r) => layersByRank.get(r)!);
  const horizontal = parsed.direction === 'LR' || parsed.direction === 'RL';
  if (parsed.direction === 'BT' || parsed.direction === 'RL') layers.reverse();
  if (!horizontal && context.direction === 'rtl') {
    for (const layer of layers) layer.reverse();
  }

  const padding = 32;
  const crossGap = 28;
  const mainGap = 56;

  let canvasWidth: number;
  let canvasHeight: number;

  if (!horizontal) {
    const layerWidths = layers.map((layer) =>
      layer.reduce((sum, item) => sum + item.width, 0) + crossGap * Math.max(0, layer.length - 1),
    );
    const maxLayerWidth = Math.max(...layerWidths, 120);
    canvasWidth = maxLayerWidth + padding * 2;
    let y = padding;
    for (let li = 0; li < layers.length; li += 1) {
      const layer = layers[li]!;
      const layerHeight = Math.max(...layer.map((item) => item.height));
      let x = (canvasWidth - layerWidths[li]!) / 2;
      for (const item of layer) {
        item.cx = Math.round(x + item.width / 2);
        item.cy = Math.round(y + layerHeight / 2);
        x += item.width + crossGap;
      }
      y += layerHeight + mainGap;
    }
    canvasHeight = Math.max(120, y - mainGap + padding);
  } else {
    const layerHeights = layers.map((layer) =>
      layer.reduce((sum, item) => sum + item.height, 0) + crossGap * Math.max(0, layer.length - 1),
    );
    const maxLayerHeight = Math.max(...layerHeights, 100);
    canvasHeight = maxLayerHeight + padding * 2;
    let x = padding;
    for (let li = 0; li < layers.length; li += 1) {
      const layer = layers[li]!;
      const layerWidth = Math.max(...layer.map((item) => item.width));
      let y = (canvasHeight - layerHeights[li]!) / 2;
      for (const item of layer) {
        item.cx = Math.round(x + layerWidth / 2);
        item.cy = Math.round(y + item.height / 2);
        y += item.height + crossGap;
      }
      x += layerWidth + mainGap;
    }
    canvasWidth = Math.max(160, x - mainGap + padding);
  }

  const surface = safeColor(context.theme.surface, '#ffffff');
  const surfaceRaised = safeColor(context.theme.surfaceRaised, '#fafafa');
  const text = safeColor(context.theme.text, '#0a0a0a');
  const textQuiet = safeColor(context.theme.textQuiet, '#525252');
  const border = safeColor(context.theme.border, '#737373');
  const brand = safeColor(context.theme.brand, '#2563eb');
  const brandQuiet = safeColor(context.theme.brandQuiet, '#eff6ff');
  const font = safeFontFamily(context.theme.font, 'sans-serif');

  const edgeParts: string[] = [];
  for (const edge of parsed.edges) {
    const src = boxes.get(edge.from)!;
    const dst = boxes.get(edge.to)!;
    const strokeWidth = edge.kind === 'thick' ? '2.5' : '1.5';
    const dashAttr = edge.kind === 'dashed' ? ' stroke-dasharray="6 4"' : '';
    const markerAttr = edge.kind === 'line' ? '' : ' marker-end="url(#lr-dv-arrow)"';

    let pathD: string;
    let labelX: number;
    let labelY: number;

    if (edge.from === edge.to) {
      const rx = src.cx + src.width / 2;
      const topY = src.cy - 10;
      const botY = src.cy + 10;
      const loopX = rx + 34;
      pathD = `M ${rx} ${topY} C ${loopX} ${topY - 18}, ${loopX} ${botY + 18}, ${rx} ${botY}`;
      labelX = loopX + 6;
      labelY = src.cy;
    } else if (!horizontal) {
      const goingDown = dst.cy >= src.cy;
      const startY = goingDown ? src.cy + src.height / 2 : src.cy - src.height / 2;
      const endY = goingDown ? dst.cy - dst.height / 2 : dst.cy + dst.height / 2;
      if (goingDown) {
        const midY = Math.round((startY + endY) / 2);
        pathD = src.cx === dst.cx
          ? `M ${src.cx} ${startY} L ${dst.cx} ${endY}`
          : `M ${src.cx} ${startY} C ${src.cx} ${midY}, ${dst.cx} ${midY}, ${dst.cx} ${endY}`;
        labelX = Math.round((src.cx + dst.cx) / 2);
        labelY = midY;
      } else {
        const arcX = Math.max(src.cx + src.width / 2, dst.cx + dst.width / 2) + 28;
        pathD = `M ${src.cx + src.width / 2} ${src.cy} Q ${arcX} ${Math.round((src.cy + dst.cy) / 2)} ${dst.cx + dst.width / 2} ${dst.cy}`;
        labelX = arcX;
        labelY = Math.round((src.cy + dst.cy) / 2);
      }
    } else {
      const goingRight = dst.cx >= src.cx;
      const startX = goingRight ? src.cx + src.width / 2 : src.cx - src.width / 2;
      const endX = goingRight ? dst.cx - dst.width / 2 : dst.cx + dst.width / 2;
      if (goingRight) {
        const midX = Math.round((startX + endX) / 2);
        pathD = src.cy === dst.cy
          ? `M ${startX} ${src.cy} L ${endX} ${dst.cy}`
          : `M ${startX} ${src.cy} C ${midX} ${src.cy}, ${midX} ${dst.cy}, ${endX} ${dst.cy}`;
        labelX = midX;
        labelY = Math.round((src.cy + dst.cy) / 2);
      } else {
        const arcY = Math.max(src.cy + src.height / 2, dst.cy + dst.height / 2) + 28;
        pathD = `M ${src.cx} ${src.cy + src.height / 2} Q ${Math.round((src.cx + dst.cx) / 2)} ${arcY} ${dst.cx} ${dst.cy + dst.height / 2}`;
        labelX = Math.round((src.cx + dst.cx) / 2);
        labelY = arcY;
      }
    }

    edgeParts.push(
      `<path d="${pathD}" fill="none" stroke="${border}" stroke-width="${strokeWidth}"${dashAttr}${markerAttr}/>`,
    );
    if (edge.label) {
      const pillW = Math.round(Array.from(edge.label).length * 7 + 14);
      const pillH = 20;
      edgeParts.push(
        `<rect x="${Math.round(labelX - pillW / 2)}" y="${Math.round(labelY - pillH / 2)}" width="${pillW}" height="${pillH}" rx="4" fill="${surface}" stroke="${border}" stroke-width="1"/>` +
          `<text x="${labelX}" y="${labelY}" text-anchor="middle" dominant-baseline="central" fill="${textQuiet}" font-family="${font}" font-size="12">${escapeXml(edge.label)}</text>`,
      );
    }
  }

  const nodeParts: string[] = [];
  for (const box of boxes.values()) {
    const x = Math.round(box.cx - box.width / 2);
    const y = Math.round(box.cy - box.height / 2);
    const labelXml = escapeXml(box.node.label);
    if (box.node.shape === 'diamond') {
      const points = `${box.cx},${y} ${x + box.width},${box.cy} ${box.cx},${y + box.height} ${x},${box.cy}`;
      nodeParts.push(
        `<g data-node-id="${escapeXml(box.node.id)}">` +
          `<polygon points="${points}" fill="${brandQuiet}" stroke="${brand}" stroke-width="1.5"/>` +
          `<text x="${box.cx}" y="${box.cy}" text-anchor="middle" dominant-baseline="central" fill="${text}" font-family="${font}" font-size="13" font-weight="500">${labelXml}</text>` +
          '</g>',
      );
    } else {
      const rx = box.node.shape === 'round' ? '22' : '8';
      const fill = box.node.shape === 'round' ? brandQuiet : surfaceRaised;
      const stroke = box.node.shape === 'round' ? brand : border;
      nodeParts.push(
        `<g data-node-id="${escapeXml(box.node.id)}">` +
          `<rect x="${x}" y="${y}" width="${box.width}" height="${box.height}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
          `<text x="${box.cx}" y="${box.cy}" text-anchor="middle" dominant-baseline="central" fill="${text}" font-family="${font}" font-size="13" font-weight="500">${labelXml}</text>` +
          '</g>',
      );
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}" viewBox="0 0 ${canvasWidth} ${canvasHeight}">` +
    '<defs>' +
    `<marker id="lr-dv-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
    `<path d="M 0 1 L 10 5 L 0 9 z" fill="${border}"/>` +
    '</marker>' +
    '</defs>' +
    `<rect x="0" y="0" width="${canvasWidth}" height="${canvasHeight}" fill="${surface}"/>` +
    `<g data-layer="edges">${edgeParts.join('')}</g>` +
    `<g data-layer="nodes">${nodeParts.join('')}</g>` +
    '</svg>'
  );
}

// ---------------------------------------------------------------------------
// Built-in peer-free Sequence Diagram SVG renderer
// ---------------------------------------------------------------------------

interface SequenceParticipant {
  readonly id: string;
  label: string;
}

interface SequenceMessage {
  readonly from: string;
  readonly to: string;
  readonly dashed: boolean;
  readonly label: string;
}

function parseSequence(code: string): {
  readonly participants: readonly SequenceParticipant[];
  readonly messages: readonly SequenceMessage[];
} {
  const lines = stripCommentsAndBlankLines(code);
  if (lines.length === 0) throw new DiagramSyntaxError('Empty sequence diagram.');

  let startIndex = 0;
  if (SEQUENCE_HEADER_RE.test(lines[0]!)) {
    startIndex = 1;
  }

  const participantMap = new Map<string, SequenceParticipant>();
  const messages: SequenceMessage[] = [];

  const ensureParticipant = (id: string, label?: string): void => {
    const existing = participantMap.get(id);
    if (existing) {
      if (label !== undefined) existing.label = truncateLabel(label);
      return;
    }
    if (participantMap.size >= MAX_SEQUENCE_PARTICIPANTS) {
      throw new DiagramLimitError('Sequence diagram exceeds participant limit.');
    }
    participantMap.set(id, { id, label: truncateLabel(label ?? id) });
  };

  for (let i = startIndex; i < lines.length; i += 1) {
    const line = lines[i]!;
    const pMatch = PARTICIPANT_RE.exec(line);
    if (pMatch) {
      ensureParticipant(pMatch[1]!, pMatch[2]);
      continue;
    }
    const mMatch = SEQUENCE_MSG_RE.exec(line);
    if (mMatch) {
      if (messages.length >= MAX_SEQUENCE_MESSAGES) {
        throw new DiagramLimitError('Sequence diagram exceeds message limit.');
      }
      const from = mMatch[1]!;
      const arrow = mMatch[2]!;
      const to = mMatch[3]!;
      const label = truncateLabel(mMatch[4] ?? '');
      ensureParticipant(from);
      ensureParticipant(to);
      messages.push({ from, to, dashed: arrow.startsWith('--'), label });
      continue;
    }
    throw new DiagramSyntaxError(`Invalid sequence diagram statement: ${line}`);
  }

  if (participantMap.size === 0) {
    throw new DiagramSyntaxError('Sequence diagram contains no participants.');
  }

  return { participants: Array.from(participantMap.values()), messages };
}

function renderSequenceSvg(
  code: string,
  context: LyraDiagramRenderContext,
): string {
  const parsed = parseSequence(code);
  const ordered = context.direction === 'rtl'
    ? [...parsed.participants].reverse()
    : [...parsed.participants];

  const padding = 28;
  const boxHeight = 40;
  const colGap = 48;
  const rowStep = 52;
  const boxWidths = ordered.map((p) =>
    Math.round(Math.max(108, Math.min(200, Array.from(p.label).length * 7.6 + 32))),
  );

  const centerX = new Map<string, number>();
  let cursorX = padding;
  for (let i = 0; i < ordered.length; i += 1) {
    const w = boxWidths[i]!;
    centerX.set(ordered[i]!.id, Math.round(cursorX + w / 2));
    cursorX += w + colGap;
  }

  const canvasWidth = Math.max(220, cursorX - colGap + padding + (parsed.messages.some((m) => m.from === m.to) ? 48 : 0));
  const topY = padding;
  const lifelineStart = topY + boxHeight;
  const messagesHeight = Math.max(1, parsed.messages.length) * rowStep + 24;
  const bottomBoxY = lifelineStart + messagesHeight;
  const showFooter = parsed.messages.length > 0;
  const canvasHeight = showFooter ? bottomBoxY + boxHeight + padding : lifelineStart + 44 + padding;

  const surface = safeColor(context.theme.surface, '#ffffff');
  const surfaceRaised = safeColor(context.theme.surfaceRaised, '#fafafa');
  const text = safeColor(context.theme.text, '#0a0a0a');
  const textQuiet = safeColor(context.theme.textQuiet, '#525252');
  const border = safeColor(context.theme.border, '#737373');
  const brand = safeColor(context.theme.brand, '#2563eb');
  const font = safeFontFamily(context.theme.font, 'sans-serif');

  const lifelines: string[] = [];
  const headerBoxes: string[] = [];
  const footerBoxes: string[] = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const participant = ordered[i]!;
    const cx = centerX.get(participant.id)!;
    const w = boxWidths[i]!;
    const x = Math.round(cx - w / 2);
    const labelXml = escapeXml(participant.label);
    const lifelineEnd = showFooter ? bottomBoxY : canvasHeight - padding;

    lifelines.push(
      `<line x1="${cx}" y1="${lifelineStart}" x2="${cx}" y2="${lifelineEnd}" stroke="${border}" stroke-width="1.25" stroke-dasharray="5 4"/>`,
    );
    headerBoxes.push(
      `<g data-participant-id="${escapeXml(participant.id)}">` +
        `<rect x="${x}" y="${topY}" width="${w}" height="${boxHeight}" rx="6" fill="${surfaceRaised}" stroke="${brand}" stroke-width="1.5"/>` +
        `<text x="${cx}" y="${Math.round(topY + boxHeight / 2)}" text-anchor="middle" dominant-baseline="central" fill="${text}" font-family="${font}" font-size="13" font-weight="500">${labelXml}</text>` +
        '</g>',
    );
    if (showFooter) {
      footerBoxes.push(
        `<rect x="${x}" y="${bottomBoxY}" width="${w}" height="${boxHeight}" rx="6" fill="${surfaceRaised}" stroke="${border}" stroke-width="1.5"/>` +
          `<text x="${cx}" y="${Math.round(bottomBoxY + boxHeight / 2)}" text-anchor="middle" dominant-baseline="central" fill="${text}" font-family="${font}" font-size="13" font-weight="500">${labelXml}</text>`,
      );
    }
  }

  const messageParts: string[] = [];
  for (let i = 0; i < parsed.messages.length; i += 1) {
    const msg = parsed.messages[i]!;
    const fromX = centerX.get(msg.from)!;
    const toX = centerX.get(msg.to)!;
    const y = lifelineStart + 32 + i * rowStep;
    const dashAttr = msg.dashed ? ' stroke-dasharray="6 4"' : '';

    if (msg.from === msg.to) {
      const loopW = 44;
      const loopH = 22;
      messageParts.push(
        `<path d="M ${fromX} ${y} L ${fromX + loopW} ${y} L ${fromX + loopW} ${y + loopH} L ${fromX} ${y + loopH}" fill="none" stroke="${border}" stroke-width="1.5"${dashAttr} marker-end="url(#lr-dv-seq-arrow)"/>`,
      );
      if (msg.label) {
        messageParts.push(
          `<text x="${fromX + loopW + 6}" y="${Math.round(y + loopH / 2)}" text-anchor="start" dominant-baseline="central" fill="${textQuiet}" font-family="${font}" font-size="12">${escapeXml(msg.label)}</text>`,
        );
      }
    } else {
      messageParts.push(
        `<line x1="${fromX}" y1="${y}" x2="${toX}" y2="${y}" stroke="${border}" stroke-width="1.5"${dashAttr} marker-end="url(#lr-dv-seq-arrow)"/>`,
      );
      if (msg.label) {
        const midX = Math.round((fromX + toX) / 2);
        messageParts.push(
          `<text x="${midX}" y="${y - 10}" text-anchor="middle" dominant-baseline="central" fill="${text}" font-family="${font}" font-size="12">${escapeXml(msg.label)}</text>`,
        );
      }
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}" viewBox="0 0 ${canvasWidth} ${canvasHeight}">` +
    '<defs>' +
    `<marker id="lr-dv-seq-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
    `<path d="M 0 1 L 10 5 L 0 9 z" fill="${border}"/>` +
    '</marker>' +
    '</defs>' +
    `<rect x="0" y="0" width="${canvasWidth}" height="${canvasHeight}" fill="${surface}"/>` +
    `<g data-layer="lifelines">${lifelines.join('')}</g>` +
    `<g data-layer="messages">${messageParts.join('')}</g>` +
    `<g data-layer="participants">${headerBoxes.join('')}${footerBoxes.join('')}</g>` +
    '</svg>'
  );
}

// ---------------------------------------------------------------------------
// Unified diagram resolution + unconditional DOMPurify sanitization
// ---------------------------------------------------------------------------

/** Resolves diagram code into raw SVG markup using registered, built-in, or optional peer renderers. */
export async function resolveDiagramSvg(
  code: string,
  format: LyraDiagramFormat,
  context: Omit<LyraDiagramRenderContext, 'format'>,
): Promise<{ readonly svg: string; readonly format: LyraDiagramResolvedFormat }> {
  if (code.length > MAX_DIAGRAM_SOURCE_CHARS) {
    throw new DiagramLimitError('Diagram source exceeds maximum supported length.');
  }
  const detected = detectDiagramFormat(code, format);
  const renderContext: LyraDiagramRenderContext = { ...context, format: detected };

  const exactCustom = customRenderers.get(detected);
  if (exactCustom) {
    const svg = await exactCustom(code, renderContext);
    return { svg: typeof svg === 'string' ? svg : '', format: detected };
  }

  if (format === 'auto') {
    const mermaidCustom = customRenderers.get('mermaid');
    if (mermaidCustom) {
      const svg = await mermaidCustom(code, { ...context, format: 'mermaid' });
      return { svg: typeof svg === 'string' ? svg : '', format: 'mermaid' };
    }
  }

  if (detected === 'flowchart') {
    return {
      svg: renderFlowchartSvg(code, renderContext),
      format: 'flowchart',
    };
  }

  if (detected === 'sequence') {
    return {
      svg: renderSequenceSvg(code, renderContext),
      format: 'sequence',
    };
  }

  // `detected === 'mermaid'`: when no custom `'mermaid'` renderer is registered via
  // `registerDiagramRenderer()`, fall back to the built-in flowchart/sequence parsers for
  // matching headers before failing closed.
  const lines = stripCommentsAndBlankLines(code);
  const first = lines[0] ?? '';
  if (SEQUENCE_HEADER_RE.test(first)) {
    return { svg: renderSequenceSvg(code, { ...context, format: 'sequence' }), format: 'sequence' };
  }
  if (FLOWCHART_HEADER_RE.test(first)) {
    return { svg: renderFlowchartSvg(code, { ...context, format: 'flowchart' }), format: 'flowchart' };
  }

  throw new DiagramSyntaxError('Unsupported or invalid diagram syntax.');
}

function parsePositiveDimension(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d+)?(?:px)?$/i.test(trimmed)) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function extractSvgDimensions(svgElement: Element): { width: number | null; height: number | null } {
  const attrW = parsePositiveDimension(svgElement.getAttribute('width'));
  const attrH = parsePositiveDimension(svgElement.getAttribute('height'));
  if (attrW !== null && attrH !== null) return { width: attrW, height: attrH };
  const viewBox = svgElement.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2]! > 0 && parts[3]! > 0) {
      return { width: attrW ?? parts[2]!, height: attrH ?? parts[3]! };
    }
  }
  return { width: attrW, height: attrH };
}

/**
 * Unconditionally sanitizes SVG markup through DOMPurify with strict SVG-only allowlisting,
 * followed by a defense-in-depth post-pass and structural complexity checks.
 */
export function sanitizeDiagramSvg(
  sanitizer: HtmlSanitizer,
  rawSvg: string,
  ownerDocument: Document,
): SanitizedDiagramSvg {
  const purified = String(
    sanitizer.sanitize(rawSvg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: [
        'script',
        'foreignObject',
        'iframe',
        'object',
        'embed',
        'style',
        'a',
        'animate',
        'animateTransform',
        'animateMotion',
        'set',
        'use',
        'feImage',
        'slot',
      ],
      FORBID_ATTR: [
        'onload',
        'onerror',
        'onclick',
        'onmouseover',
        'onfocus',
        'onblur',
        'href',
        'xlink:href',
        'style',
      ],
    }),
  );

  const template = ownerDocument.createElement('template');
  template.innerHTML = purified;

  for (const element of elementsIncludingTemplateContents(template.content)) {
    const localName = element.localName.toLowerCase();
    if (FORBIDDEN_SVG_TAGS.has(localName) || localName.includes('-') || !isSvgElement(element)) {
      element.remove();
      continue;
    }
    for (const attributeName of element.getAttributeNames()) {
      const lower = attributeName.toLowerCase();
      const value = element.getAttribute(attributeName) ?? '';
      if (lower.startsWith('on') || FORBIDDEN_SVG_ATTRS.has(lower)) {
        element.removeAttribute(attributeName);
        continue;
      }
      if (SVG_PAINT_ATTRS.has(lower) && (/url\s*\(|\\|\/\*/i.test(value) || CSS_IMAGE_FUNCTION.test(value))) {
        if (!LOCAL_FRAGMENT_URL.test(value)) {
          element.removeAttribute(attributeName);
        }
      }
    }
  }

  assertPassiveSvgLimits(template.content);
  const svgElement = template.content.querySelector('svg');
  if (!svgElement) {
    throw new DiagramSyntaxError('Sanitized diagram output did not contain an SVG document.');
  }

  const { width, height } = extractSvgDimensions(svgElement);
  const serialized = template.innerHTML;
  return {
    svg: serialized,
    nodes: Array.from(template.content.childNodes),
    width,
    height,
  };
}
