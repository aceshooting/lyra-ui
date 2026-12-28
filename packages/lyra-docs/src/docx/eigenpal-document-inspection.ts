import type { DocxEditorInstance, EditorCommand } from '@docx-editor.dev/core';
import type { OoxmlElement, OoxmlNode, OoxmlPackage } from '@docx-editor.dev/core/store';
import type { DocxDocumentCapability, DocxDocumentCapabilityCode, DocxDocumentDiagnosticRule, DocxFragmentBlockKind } from './document-inspection-types.js';
import { DOCX_FRAGMENT_LIMITS } from './document-operations.js';
import type { TableReaders } from './eigenpal-tables.js';
import type { DocxAlignment, DocxResult } from './types.js';
import { OOXML_TREE_LIMITS, WORD_NS as W, WORD_DRAWING_NS as WP, DRAWING_MAIN_NS as A, DRAWING_PICTURE_NS as PIC } from '../shared/ooxml.js';
import { clipText } from './text-clip.js';

export interface DocxEngineOutlineReport {
  readonly items: readonly Readonly<{ token: object; blockIndex: number; level: number; text: string; textTruncated: boolean }>[];
  readonly truncated: boolean;
}
export interface DocxEngineInspectionReport {
  readonly scope: 'body';
  readonly diagnostics: readonly Readonly<{ rule: DocxDocumentDiagnosticRule; data: Readonly<Record<string, string | number>>; token: object | null }>[];
  readonly capabilities: readonly DocxDocumentCapability[];
  readonly truncated: boolean;
}
interface DocxEngineFragmentBlock {
  readonly token: object | null; readonly index: number; readonly kind: DocxFragmentBlockKind; readonly styleId: string | null;
  readonly headingLevel: number | null; readonly text: string; readonly textTruncated: boolean;
}
export interface DocxEngineFragmentReport {
  readonly start: number; readonly blockCount: number; readonly next: number | null; readonly truncated: boolean;
  readonly blocks: readonly DocxEngineFragmentBlock[];
}
/** Start at an index, or at the paragraph a current inspection token addresses. */
export interface DocxEngineFragmentRequest {
  readonly start?: number; readonly token?: object; readonly maxBlocks: number; readonly maxText: number;
}
const LIMITS: Readonly<{ parts: number; nodes: number; depth: number; attributes: number; text: number; items: number; diagnostics: number; label: number; cells: number }> = Object.freeze({ ...OOXML_TREE_LIMITS, text: 1_000_000, items: 512, diagnostics: 256, label: 256, cells: 4_000 });
const refusal = (code: 'unsupported' | 'resource-limit' | 'stale-selection' | 'invalid-option'): DocxResult<never> => ({ ok: false, code });
class InspectionFailure extends Error {
  constructor(readonly code: 'unsupported' | 'resource-limit') { super(code); }
}
function reject(code: 'unsupported' | 'resource-limit' = 'unsupported'): never { throw new InspectionFailure(code); }
function data(value: unknown, key: PropertyKey): unknown {
  if (!value || typeof value !== 'object') return reject();
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !Object.hasOwn(descriptor, 'value')) return reject();
  return descriptor.value;
}
function array(value: unknown, maximum: number): unknown[] {
  if (!Array.isArray(value)) return reject();
  if (value.length > maximum) return reject('resource-limit');
  const copy: unknown[] = [];
  for (let i = 0; i < value.length; i++) copy.push(data(value, i));
  return copy;
}
interface NodeCopy {
  id: string; name: string; ns: string; value: string | null; attributes: Map<string, string>; children: NodeCopy[];
}
interface Frame { node: NodeCopy; path: NodeCopy[] }
const is = (node: NodeCopy, name: string, ns = W) => node.ns === ns && node.name === name;
const attr = (node: NodeCopy, name: string, ns = W) => node.attributes.get(`${ns}|${name}`);
function child(node: NodeCopy, name: string, ns = W): NodeCopy | null {
  let found: NodeCopy | null = null;
  for (const value of node.children) if (is(value, name, ns)) { if (found) reject(); found = value; }
  return found;
}
function readTree(root: OoxmlElement, limits: typeof LIMITS, budget: { nodes: number; text: number }, nodes: Map<string, NodeCopy>): Frame[] {
  const stack: { node: OoxmlNode; path: NodeCopy[]; parent: NodeCopy | null }[] = [{ node: root, path: [], parent: null }], frames: Frame[] = [], visited = new Set<object>();
  while (stack.length) {
    const frame = stack.pop()!, source = frame.node;
    if (++budget.nodes > limits.nodes || frame.path.length >= limits.depth) reject('resource-limit');
    if (visited.has(source)) reject();
    visited.add(source);
    const id = data(source, 'id'), kind = data(source, 'kind');
    if (typeof id !== 'string' || !id || id.length > 256 || nodes.has(id)) reject();
    let node: NodeCopy;
    if (kind === 'textValue') {
      const value = data(source, 'value');
      if (typeof value !== 'string') reject();
      budget.text += value.length; if (budget.text > limits.text) reject('resource-limit');
      node = { id, name: '', ns: '', value, attributes: new Map(), children: [] };
    } else {
      const name = data(source, 'localName'), ns = data(source, 'namespaceUri');
      if (typeof name !== 'string' || typeof ns !== 'string' || name.length > 256 || ns.length > 1024) reject();
      const attributes = new Map<string, string>();
      for (const a of array(data(source, 'attributes'), limits.attributes)) {
        const name = data(a, 'localName'), ns = data(a, 'namespaceUri'), value = data(a, 'value');
        if (typeof name !== 'string' || typeof ns !== 'string' || typeof value !== 'string' || name.length > 256 || ns.length > 1024) reject();
        budget.text += value.length; if (budget.text > limits.text) reject('resource-limit');
        const key = `${ns}|${name}`; if (attributes.has(key)) reject(); attributes.set(key, value);
      }
      const children = array(data(source, 'children'), limits.nodes - budget.nodes - stack.length) as OoxmlNode[];
      node = { id, name, ns, value: null, attributes, children: [] };
      // Siblings share their parent's path; paths are never mutated after creation.
      const path = [...frame.path, node];
      for (let i = children.length - 1; i >= 0; i--) stack.push({ node: children[i]!, path, parent: node });
    }
    // Depth-first pops visit siblings in document order, so each copy lists its children in order.
    frame.parent?.children.push(node);
    nodes.set(id, node); frames.push({ node, path: frame.path });
  }
  return frames;
}
/** Collect descendants of one copied node in document order on demand, avoiding eager maps over plain paragraphs. */
function subtreeEntries(root: NodeCopy): { node: NodeCopy; parent: NodeCopy }[] {
  const entries: { node: NodeCopy; parent: NodeCopy }[] = [];
  const stack: { node: NodeCopy; parent: NodeCopy }[] = [];
  for (let i = root.children.length - 1; i >= 0; i--) stack.push({ node: root.children[i]!, parent: root });
  while (stack.length) {
    const entry = stack.pop()!;
    entries.push(entry);
    for (let i = entry.node.children.length - 1; i >= 0; i--) stack.push({ node: entry.node.children[i]!, parent: entry.node });
  }
  return entries;
}
function clipped(text: string, maximum: number): { text: string; textTruncated: boolean } {
  const clippedText = clipText(text, maximum);
  return { text: clippedText, textTruncated: clippedText.length < text.length };
}
const families: readonly DocxDocumentCapabilityCode[] = ['body-headings', 'inline-image-descriptions', 'simple-table-headers'];
const hiddenNames = new Set(['vanish', 'webHidden', 'specVanish']);
const complexNames = new Set(['ins', 'del', 'moveFrom', 'moveTo', 'sdt', 'fldSimple', 'fldChar', 'instrText', 'pPrChange', 'rPrChange']);
const forbiddenTableNames = new Set([...complexNames, 'gridSpan', 'vMerge', 'hMerge', 'gridBefore', 'gridAfter', 'tblPrChange', 'trPrChange', 'tcPrChange']);

const fragmentLimits = DOCX_FRAGMENT_LIMITS;
/** Characters of one block in a move preview. */
const excerptText = 160;
const elementName = (node: unknown): string | null => data(node, 'kind') === 'textValue' ? null :
  `${String(data(node, 'namespaceUri'))}|${String(data(node, 'localName'))}`;
const wordName = (name: string) => `${W}|${name}`;
const topLevelBlocks = (body: unknown) => array(data(body, 'children'), fragmentLimits.bodyBlocks).filter(value => elementName(value) !== null);
function wordChild(node: unknown, name: string): unknown {
  return array(data(node, 'children'), LIMITS.nodes).find(value => elementName(value) === wordName(name)) ?? null;
}
function wordAttrValue(node: unknown, name: string): string | null {
  for (const a of array(data(node, 'attributes'), LIMITS.attributes)) {
    if (data(a, 'namespaceUri') === W && data(a, 'localName') === name) {
      const value = data(a, 'value');
      return typeof value === 'string' ? value : null;
    }
  }
  return null;
}
const wordValue = (node: unknown) => wordAttrValue(node, 'val');
function paragraphAlignment(value: string | null): DocxAlignment | null {
  if (value === 'left' || value === 'start') return 'left';
  if (value === 'center') return 'center';
  if (value === 'right' || value === 'end') return 'right';
  if (value === 'both' || value === 'distribute') return 'justify';
  return null;
}
function paragraphLineSpacing(spacing: unknown): number | null {
  const rule = wordAttrValue(spacing, 'lineRule');
  if (rule !== null && rule !== 'auto') return null;
  const line = wordAttrValue(spacing, 'line');
  if (!line || !/^\d+$/.test(line)) return null;
  const multiple = Math.round((Number(line) / 240) * 100) / 100;
  return Number.isFinite(multiple) && multiple > 0 ? multiple : null;
}
const outlineLevel = (value: string | null): number | null => value && /^[0-8]$/.test(value) ? Number(value) + 1 : null;

/** Identify the same canonical stylesheet for the fragment and style catalog reads. */
export function paragraphStyleRoot(pkg: OoxmlPackage): OoxmlElement | null {
  let root: OoxmlElement | null = null;
  for (const part of pkg.parts.values()) {
    if (part.name !== '/word/styles.xml' && !part.contentType?.endsWith('.styles+xml')) continue;
    if (root) return null;
    root = part.root;
  }
  return root;
}

/** Lazily copy bounded style definitions. Unresolved or ambiguous metadata has no level. */
export function paragraphStyleLevels(root: () => OoxmlElement | null, limits = LIMITS): (id: string) => number | null {
  let definitions: { styles: Map<string, NodeCopy>; nodes: Map<string, NodeCopy> } | null | undefined;
  const load = () => {
    if (definitions !== undefined) return definitions;
    try {
      const source = root();
      if (!source) return definitions = null;
      const nodes = new Map<string, NodeCopy>(), styles = new Map<string, NodeCopy>();
      const frames = readTree(source, limits, { nodes: 0, text: 0 }, nodes);
      if (!is(frames[0]!.node, 'styles')) reject();
      for (const frame of frames) if (is(frame.node, 'style') && attr(frame.node, 'type') === 'paragraph') {
        const id = attr(frame.node, 'styleId');
        if (!id || styles.has(id)) reject();
        styles.set(id, frame.node);
      }
      definitions = { styles, nodes };
    } catch { definitions = null; }
    return definitions;
  };
  return first => {
    try {
      const loaded = load();
      if (!loaded) return null;
      const seen = new Set<string>();
      for (let id: string | undefined = first; id;) {
        if (seen.has(id) || seen.size >= limits.depth) return null;
        seen.add(id);
        const definition = loaded.styles.get(id);
        if (!definition) return null;
        const properties = child(definition, 'pPr'), level = properties && child(properties, 'outlineLvl');
        if (level) return outlineLevel(attr(level, 'val') ?? null);
        const name = child(definition, 'name'), match = name && /^heading\s+([1-9])$/i.exec(attr(name, 'val') ?? '');
        if (match) return Number(match[1]);
        const base = child(definition, 'basedOn');
        id = base ? attr(base, 'val') : undefined;
      }
      return null;
    } catch { return null; }
  };
}
interface FragmentBudget { nodes: number; text: number }
type ChildFrame = { list: unknown; length: number; index: number; inText: boolean; inCell: boolean; depth: number };
type TextFrame = ChildFrame | { exit: 'p' | 'tc' | 'tr'; inCell: boolean };
/** Deleted or moved-away revision content, field instructions and unpainted compatibility fallbacks are not document text. */
const omittedText = new Set([wordName('del'), wordName('moveFrom'), wordName('instrText'), wordName('delInstrText'),
  'http://schemas.openxmlformats.org/markup-compatibility/2006|Fallback']);
/** A bounded child list, read one element at a time so the walk never copies more than it visits. */
function childFrame(node: unknown, inText: boolean, inCell: boolean, depth: number): ChildFrame {
  const list = data(node, 'children');
  if (!Array.isArray(list)) return reject();
  if (list.length > LIMITS.nodes) return reject('resource-limit');
  return { list, length: list.length, index: 0, inText, inCell, depth };
}
/** Plain text of one block, visiting only its own subtree within the shared node budget. The walk keeps one
 * frame per open ancestor, so its memory follows the tree depth rather than the fan-out. */
function blockText(block: unknown, budget: FragmentBudget): { text: string; textTruncated: boolean; exhausted: boolean } {
  const cap = Math.min(fragmentLimits.blockText, budget.text);
  const stack: TextFrame[] = [{ list: [block], length: 1, index: 0, inText: false, inCell: false, depth: 0 }], visited = new Set<object>();
  let text = '', pending = '', trailing = 0, truncated = false, exhausted = false;
  const append = (value: string) => { if (!value) return; if (text) text += pending; pending = ''; trailing = 0; text += value; };
  while (stack.length) {
    // The delimiter after a cell or row only counts once more text follows it.
    if (text.length - trailing > cap) { truncated = true; break; }
    const frame = stack.at(-1)!;
    if ('exit' in frame) {
      stack.pop();
      if (frame.exit === 'p') { if (text) pending = frame.inCell ? ' ' : '\n'; }
      else if (frame.exit === 'tc') { pending = ''; text += '\t'; trailing = 1; }
      else { pending = ''; if (trailing) text = `${text.slice(0, -1)}\n`; else { text += '\n'; trailing = 1; } }
      continue;
    }
    if (frame.index >= frame.length) { stack.pop(); continue; }
    const node = data(frame.list, frame.index++);
    if (--budget.nodes < 0) { budget.nodes = 0; truncated = exhausted = true; break; }
    // A canonical tree is acyclic and shallow; a shared or cyclic node or excess depth is refused.
    if (!node || typeof node !== 'object' || visited.has(node) || frame.depth >= LIMITS.depth) reject();
    visited.add(node);
    const name = elementName(node);
    if (name === null) {
      const value = data(node, 'value');
      if (frame.inText && typeof value === 'string') append(value);
      continue;
    }
    if (omittedText.has(name)) continue;
    if (name === wordName('tab')) append('\t');
    else if (name === wordName('br') || name === wordName('cr')) append('\n');
    const inCell = frame.inCell || name === wordName('tc');
    if (name === wordName('p') || name === wordName('tc') || name === wordName('tr')) {
      stack.push({ exit: name === wordName('p') ? 'p' : name === wordName('tc') ? 'tc' : 'tr', inCell: frame.inCell });
    }
    stack.push(childFrame(node, name === wordName('t'), inCell, frame.depth + 1));
  }
  if (trailing) text = text.slice(0, -trailing);
  const copy = clipped(text, cap);
  // A block clipped by the fragment's remaining budget, rather than the per-block cap, ends the slice.
  budget.text = (truncated || copy.textTruncated) && cap < fragmentLimits.blockText ? 0 : Math.max(0, budget.text - copy.text.length);
  return { text: copy.text, textTruncated: truncated || copy.textTruncated, exhausted };
}

/** Original bounded canonical metadata queries. No save, fetch, layout getter or native-input settlement. */
export function createDocumentInspection(current: () => DocxEditorInstance,
  navigate: (run: () => DocxResult<void>) => DocxResult<void>, overrides: Partial<typeof LIMITS> = {}) {
  const limits = { ...LIMITS, ...overrides };
  let tokens = new WeakMap<object, { paragraphId: string; valid(): boolean }>(), disposed = false;
  let previousParagraphIndexes: {
    readonly map: ReadonlyMap<string, number>;
    readonly ids: readonly string[];
    readonly positions: readonly number[];
  } | null = null;
  function query() {
    if (disposed) reject();
    for (const value of Object.values(limits)) if (!Number.isSafeInteger(value) || value < 0) reject();
    const editor = current(), surface = editor.surface;
    if (!surface) reject();
    const session = surface.session, generation = editor.mountGeneration, revision = session.packageRevision();
    const valid = () => !disposed && current() === editor && editor.surface === surface && editor.mountGeneration === generation &&
      surface.session === session && session.packageRevision() === revision;
    const pkg = session.currentPackage(), part = session.part();
    if (!valid()) throw new InspectionFailure('unsupported');
    if (pkg.parts.size > limits.parts) reject('resource-limit');
    if (pkg.parts.get(pkg.mainDocumentPart) !== part) reject();
    const nodes = new Map<string, NodeCopy>(), budget = { nodes: 0, text: 0 };
    const frames = readTree(part.root, limits, budget, nodes), root = frames[0]!.node;
    if (!is(root, 'document')) reject();
    const body = child(root, 'body'); if (!body) reject();
    if (body.children.length > fragmentLimits.bodyBlocks) reject('resource-limit');
    const blockIndexes = new Map(body.children.filter(block => block.value === null).map((block, index) => [block.id, index]));
    const styles = new Map<string, NodeCopy>(), styleNodes = new Map<string, NodeCopy>();
    for (const candidate of pkg.parts.values()) {
      if (candidate.name !== '/word/styles.xml' && !candidate.contentType?.endsWith('.styles+xml')) continue;
      if (styles.size || styleNodes.size) reject();
      const styleFrames = readTree(candidate.root, limits, budget, styleNodes), styleRoot = styleFrames[0]!.node;
      if (!is(styleRoot, 'styles')) reject();
      for (const frame of styleFrames) if (is(frame.node, 'style') && attr(frame.node, 'type') === 'paragraph') {
        const id = attr(frame.node, 'styleId'); if (!id || styles.has(id)) reject(); styles.set(id, frame.node);
      }
    }
    const counts = new Map(families.map(code => [code, 0])), refused = new Set<DocxDocumentCapabilityCode>();
    const headings: { paragraph: NodeCopy; blockIndex: number; level: number; text: string; textTruncated: boolean }[] = [];
    // Only a jump from an earlier heading is reported; the first heading may start at any level.
    let previousLevel: number | null = null;
    const findings: { rule: DocxDocumentDiagnosticRule; data: Readonly<Record<string, string | number>>; paragraph: NodeCopy | null }[] = [];
    const limitation = (family: DocxDocumentCapabilityCode) => { if (family === 'body-headings') previousLevel = null; if (!refused.has(family)) findings.push({ rule: 'unsupported-content', data: Object.freeze({ family }), paragraph: null }); refused.add(family); };
    function headingLevel(paragraph: NodeCopy): number | null {
      const pr = child(paragraph, 'pPr'); if (!pr) return null;
      const direct = child(pr, 'outlineLvl');
      if (direct) { const level = attr(direct, 'val'); if (!level || !/^[0-9]$/.test(level)) { limitation('body-headings'); return null; } return level === '9' ? null : Number(level) + 1; }
      const style = child(pr, 'pStyle'); if (!style) return null;
      let id = attr(style, 'val'), depth = 0; const seen = new Set<string>();
      while (id) {
        if (seen.has(id) || ++depth > limits.depth) { limitation('body-headings'); return null; } seen.add(id);
        const definition = styles.get(id); if (!definition) { limitation('body-headings'); return null; }
        const name = child(definition, 'name'), match = name && /^heading\s+([1-9])$/i.exec(attr(name, 'val') ?? '');
        const properties = child(definition, 'pPr'), levelNode = properties && child(properties, 'outlineLvl');
        if (levelNode) { const level = attr(levelNode, 'val'); if (!level || !/^[0-9]$/.test(level)) { limitation('body-headings'); return null; } return level === '9' ? null : Number(level) + 1; }
        if (match) return Number(match[1]);
        const base = child(definition, 'basedOn'); id = base ? attr(base, 'val') : undefined;
      }
      return null;
    }
    let hiddenStyles = false;
    for (const node of styleNodes.values()) {
      if (node.ns === W && hiddenNames.has(node.name) && !['0', 'false', 'off'].includes(attr(node, 'val') ?? '')) {
        hiddenStyles = true;
        break;
      }
    }
    for (const frame of frames) {
      const node = frame.node;
      if (is(node, 'p') && frame.path.length === 2 && frame.path[1]?.id === body.id) {
        const level = headingLevel(node); if (level === null) continue;
        const content = subtreeEntries(node);
        if (hiddenStyles || content.some(({ node }) => node.ns === W && (complexNames.has(node.name) || hiddenNames.has(node.name)))) { limitation('body-headings'); continue; }
        let text = '';
        for (const entry of content) if (entry.node.value !== null && is(entry.parent, 't')) text += entry.node.value;
        else if (is(entry.node, 'tab') || is(entry.node, 'br')) text += ' ';
        headings.push({ paragraph: node, blockIndex: blockIndexes.get(node.id)!, level,
          ...clipped(text.replace(/[\u0000-\u001f]/g, ' '), limits.label) });
        counts.set('body-headings', counts.get('body-headings')! + 1);
        if (previousLevel !== null && level > previousLevel + 1) findings.push({ rule: 'heading-level-skipped', data: Object.freeze({ previousLevel, level }), paragraph: node });
        previousLevel = level;
      }
      if (is(node, 'drawing') && frame.path[1]?.id === body.id) {
        const inline = child(node, 'inline', WP);
        const properties = inline && child(inline, 'docPr', WP);
        const graphic = inline && child(inline, 'graphic', A), graphicData = graphic && child(graphic, 'graphicData', A);
        const picture = graphicData && child(graphicData, 'pic', PIC);
        const paragraph = [...frame.path].reverse().find(value => is(value, 'p')) ?? null;
        if (!inline || !properties || !picture || !graphicData || attr(graphicData, 'uri', '') !== PIC || !paragraph ||
          frame.path.some(value => value.ns === W && complexNames.has(value.name)) ||
          subtreeEntries(paragraph).some(entry => entry.node.ns === W && hiddenNames.has(entry.node.name)) ||
          hiddenStyles || !['0', 'false', 'off'].includes(attr(properties, 'hidden', '') ?? '0')) { limitation('inline-image-descriptions'); continue; }
        counts.set('inline-image-descriptions', counts.get('inline-image-descriptions')! + 1);
        if (!(attr(properties, 'descr', '') ?? '').trim()) findings.push({ rule: 'image-description-missing', data: Object.freeze({}), paragraph });
      }
      if (is(node, 'tbl') && frame.path[1]?.id === body.id) {
        const content = subtreeEntries(node), direct = frame.path.length === 2;
        const rows = node.children.filter(value => is(value, 'tr'));
        const sizes = rows.map(row => { let cells = 0; for (const value of row.children) if (is(value, 'tc')) cells++; return cells; });
        const cells = content.filter(entry => is(entry.node, 'tc'));
        const structural = content.some(entry => entry.node.ns === W && forbiddenTableNames.has(entry.node.name) || is(entry.node, 'tbl'));
        const grid = child(node, 'tblGrid'), columns = grid?.children.length;
        if (!direct || structural || cells.length > limits.cells || !rows.length || !sizes[0] || sizes.some(size => size !== sizes[0]) ||
          columns !== undefined && columns !== sizes[0] ||
          node.children.some(copy => !is(copy, 'tblPr') && !is(copy, 'tblGrid') && !is(copy, 'tr')) ||
          rows.some(row => row.children.some(copy => !is(copy, 'trPr') && !is(copy, 'tc'))) ||
          cells.some(entry => !entry.node.children.some(copy => is(copy, 'p')) ||
            entry.node.children.some(copy => !is(copy, 'tcPr') && !is(copy, 'p')))) { limitation('simple-table-headers'); continue; }
        counts.set('simple-table-headers', counts.get('simple-table-headers')! + 1);
        const properties = child(rows[0]!, 'trPr'), header = properties && child(properties, 'tblHeader');
        if (!header || ['0', 'false', 'off'].includes(attr(header, 'val') ?? '')) {
          const paragraph = content.find(entry => is(entry.node, 'p'))?.node ?? null;
          findings.push({ rule: 'table-header-missing', data: Object.freeze({}), paragraph });
        }
      }
    }
    if (!valid()) throw new InspectionFailure('unsupported');
    const token = (paragraph: NodeCopy) => { const token = Object.freeze({}); tokens.set(token, { paragraphId: paragraph.id, valid }); return token; };
    return { headings, findings, token, capabilities: Object.freeze(families.map(code => Object.freeze({ code, count: counts.get(code)!,
      preserved: 'unverified' as const, renderable: 'unverified' as const, editable: 'unverified' as const, refused: refused.has(code) }))) };
  }
  function failure(error: unknown) { return refusal(error instanceof InspectionFailure ? error.code : 'unsupported'); }
  function bodyElement() {
    if (disposed) reject();
    const editor = current(), surface = editor.surface;
    if (!surface) reject();
    const session = surface.session, generation = editor.mountGeneration, revision = session.packageRevision();
    const valid = () => !disposed && current() === editor && editor.surface === surface && editor.mountGeneration === generation &&
      surface.session === session && session.packageRevision() === revision;
    const pkg = session.currentPackage(), part = session.part();
    if (!valid() || pkg.parts.get(pkg.mainDocumentPart) !== part) reject();
    if (elementName(part.root) !== wordName('document')) reject();
    const bodies = array(data(part.root, 'children'), limits.nodes).filter(value => elementName(value) === wordName('body'));
    if (bodies.length !== 1) reject();
    return { pkg, part, valid, body: bodies[0] };
  }
  function bodyBlocks() {
    const resolved = bodyElement();
    return { ...resolved, blocks: topLevelBlocks(resolved.body) };
  }
  return {
    /** Locate the semantic selection head by ancestry in the admitted canonical body. */
    selectionBlock(readers: TableReaders): DocxResult<number | null> {
      try {
        const editor = current(), surface = editor.surface;
        if (!surface || disposed) reject();
        if (surface.storyScope().kind !== 'body') return { ok: true, value: null };
        const { paragraphId, offset } = surface.state().selection.head;
        if (!paragraphId) return { ok: true, value: null };
        const { pkg, part, body, blocks, valid } = bodyBlocks();
        let block = readers.findNode(part, paragraphId);
        if (block && elementName(block) !== wordName('p')) block = null;
        for (let depth = 0; block; depth++) {
          if (depth >= limits.depth) reject('resource-limit');
          const parent = readers.parentNodeOf(part, block.id);
          if (parent === body) break;
          block = parent;
        }
        const index = blocks.indexOf(block);
        const head = surface.state().selection.head;
        if (editor.surface !== surface || surface.session.currentPackage() !== pkg || surface.session.part() !== part || !valid()) reject();
        if (head.paragraphId !== paragraphId || head.offset !== offset || surface.storyScope().kind !== 'body') return refusal('stale-selection');
        return { ok: true, value: index < 0 ? null : index };
      } catch (error) { return failure(error); }
    },
    /** Join painted paragraph identities to direct body block indexes without reading their text.
     *  Reuses the previous map identity when no body paragraph was added, removed or reordered. */
    paragraphIndexes(): ReadonlyMap<string, number> | null {
      try {
        const { body, valid } = bodyElement();
        const raw = data(body, 'children');
        if (!Array.isArray(raw) || raw.length > fragmentLimits.bodyBlocks) return null;
        const previous = previousParagraphIndexes;
        let same = previous !== null, matched = 0, blockIndex = 0;
        let indexes: Map<string, number> | null = same ? null : new Map<string, number>();
        let ids: string[] | null = same ? null : [];
        let positions: number[] | null = same ? null : [];
        const copyFirst = (count: number) => {
          const map = new Map<string, number>();
          const nextIds: string[] = [];
          const nextPositions: number[] = [];
          for (let i = 0; i < count; i++) {
            const prevId = previous!.ids[i]!, prevIndex = previous!.positions[i]!;
            map.set(prevId, prevIndex);
            nextIds.push(prevId);
            nextPositions.push(prevIndex);
          }
          return { map, ids: nextIds, positions: nextPositions };
        };
        for (let i = 0; i < raw.length; i++) {
          const node = data(raw, i);
          if (data(node, 'kind') === 'textValue') continue;
          const index = blockIndex++;
          const ns = data(node, 'namespaceUri'), local = data(node, 'localName');
          if (ns !== W || local !== 'p') continue;
          const id = data(node, 'id');
          if (typeof id !== 'string' || !id) return null;
          if (same) {
            if (matched < previous!.ids.length && previous!.ids[matched] === id && previous!.positions[matched] === index) {
              matched++;
              continue;
            }
            same = false;
            const prefix = copyFirst(matched);
            indexes = prefix.map;
            ids = prefix.ids;
            positions = prefix.positions;
          }
          if (indexes!.has(id)) return null;
          indexes!.set(id, index);
          ids!.push(id);
          positions!.push(index);
        }
        if (!valid()) return null;
        if (same && matched === previous!.ids.length) return previous!.map;
        const next = indexes ? { map: indexes, ids: ids!, positions: positions! } : copyFirst(matched);
        previousParagraphIndexes = next;
        return next.map;
      } catch { return null; }
    },
    /** Copies a bounded run of top-level body blocks; other blocks' subtrees are never visited. */
    fragment(request: DocxEngineFragmentRequest): DocxResult<DocxEngineFragmentReport> {
      try {
        const { pkg, valid, blocks } = bodyBlocks();
        let start = request.start ?? 0;
        if (request.token !== undefined) {
          const target = tokens.get(request.token);
          if (!target || !target.valid()) return refusal('stale-selection');
          start = blocks.findIndex(block => data(block, 'id') === target.paragraphId);
          if (start < 0) return refusal('stale-selection');
        }
        if (start > blocks.length) return refusal('invalid-option');
        const level = paragraphStyleLevels(() => paragraphStyleRoot(pkg), limits);
        const budget: FragmentBudget = { nodes: fragmentLimits.nodes, text: request.maxText };
        const read: (Omit<DocxEngineFragmentBlock, 'token'> & { id: string | null })[] = [];
        let index = start, truncated = false;
        while (index < blocks.length && read.length < request.maxBlocks && budget.text > 0 && budget.nodes > 0) {
          const block = blocks[index]!, name = elementName(block);
          const kind: DocxFragmentBlockKind = name === wordName('p') ? 'paragraph' : name === wordName('tbl') ? 'table' : 'other';
          let styleId: string | null = null, headingLevel: number | null = null;
          if (kind === 'paragraph') {
            const properties = wordChild(block, 'pPr');
            const style = properties && wordChild(properties, 'pStyle'), direct = properties && wordChild(properties, 'outlineLvl');
            const id = style ? wordValue(style) : null;
            styleId = id && id.length <= 128 ? id : null;
            headingLevel = direct ? outlineLevel(wordValue(direct)) : styleId ? level(styleId) : null;
          }
          const content = blockText(block, budget);
          truncated ||= content.textTruncated;
          const id = data(block, 'id');
          read.push({ id: kind === 'paragraph' && typeof id === 'string' && id ? id : null, index, kind, styleId, headingLevel,
            text: content.text, textTruncated: content.textTruncated });
          index++;
          if (content.exhausted) break;
        }
        if (!valid()) throw new InspectionFailure('unsupported');
        const token = (paragraphId: string) => { const value = Object.freeze({}); tokens.set(value, { paragraphId, valid }); return value; };
        return { ok: true, value: Object.freeze({ start, blockCount: blocks.length, next: index < blocks.length ? index : null, truncated,
          blocks: Object.freeze(read.map(({ id, ...value }) => Object.freeze({ ...value, token: id ? token(id) : null }))) }) };
      } catch (error) { return failure(error); }
    },
    /** The paragraph a current token addresses, or null once any edit or navigation target change invalidated it. */
    resolve(token: object): string | null {
      const target = tokens.get(token);
      return target && target.valid() ? target.paragraphId : null;
    },
    /** Read-only summary of one fragment-targeted paragraph for dry-run edit previews. */
    paragraphSummary(token: object): DocxResult<Readonly<{
      blockIndex: number;
      excerpt: string;
      paragraphStyleId: string | null;
      alignment: DocxAlignment | null;
      lineSpacing: number | null;
    }>> {
      try {
        const target = tokens.get(token);
        if (!target || !target.valid()) return refusal('stale-selection');
        const { blocks, valid } = bodyBlocks();
        const index = blocks.findIndex(block => data(block, 'id') === target.paragraphId);
        if (index < 0) return refusal('stale-selection');
        const block = blocks[index]!;
        if (elementName(block) !== wordName('p')) return refusal('unsupported');
        const properties = wordChild(block, 'pPr');
        const style = properties && wordChild(properties, 'pStyle');
        const jc = properties && wordChild(properties, 'jc');
        const spacing = properties && wordChild(properties, 'spacing');
        const styleId = style ? wordValue(style) : null;
        const content = blockText(block, { nodes: fragmentLimits.nodes, text: 256 });
        if (!valid()) return refusal('stale-selection');
        return {
          ok: true,
          value: Object.freeze({
            blockIndex: index,
            excerpt: content.text,
            paragraphStyleId: styleId && styleId.length <= 128 ? styleId : null,
            alignment: jc ? paragraphAlignment(wordValue(jc)) : null,
            lineSpacing: spacing ? paragraphLineSpacing(spacing) : null,
          }),
        };
      } catch (error) { return failure(error); }
    },
    /** Read-only bounded block excerpts for dry-run block-move previews. */
    blockExcerpts(start: number, end: number): DocxResult<readonly Readonly<{ index: number; kind: DocxFragmentBlockKind; excerpt: string }>[]> {
      try {
        const { blocks, valid } = bodyBlocks();
        const clampedStart = Math.max(0, start), clampedEnd = Math.min(blocks.length, end);
        const budget: FragmentBudget = { nodes: fragmentLimits.nodes, text: fragmentLimits.blocks * excerptText };
        const items: Readonly<{ index: number; kind: DocxFragmentBlockKind; excerpt: string }>[] = [];
        const count = Math.min(clampedEnd - clampedStart, fragmentLimits.blocks), share = Math.floor(fragmentLimits.nodes / fragmentLimits.blocks);
        for (let index = clampedStart; items.length < count; index++) {
          const block = blocks[index]!, name = elementName(block);
          const kind: DocxFragmentBlockKind = name === wordName('p') ? 'paragraph' : name === wordName('tbl') ? 'table' : 'other';
          // Every block that is still to come keeps its share of the nodes.
          const blockNodes = Math.min(budget.nodes - share * (count - items.length - 1), 2000);
          const blockTextCap = Math.min(budget.text, excerptText);
          const sliceBudget: FragmentBudget = { nodes: blockNodes, text: blockTextCap };
          const content = blockTextCap > 0 && blockNodes > 0 ? blockText(block, sliceBudget) : { text: '' };
          budget.nodes = Math.max(0, budget.nodes - (blockNodes - sliceBudget.nodes));
          budget.text = Math.max(0, budget.text - (blockTextCap - sliceBudget.text));
          items.push(Object.freeze({ index, kind, excerpt: content.text }));
        }
        if (!valid()) return refusal('stale-selection');
        return { ok: true, value: Object.freeze(items) };
      } catch (error) { return failure(error); }
    },
    outline(): DocxResult<DocxEngineOutlineReport> {
      try { const report = query(); return { ok: true, value: Object.freeze({ items: Object.freeze(report.headings.slice(0, limits.items).map(({ paragraph, ...value }) =>
        Object.freeze({ ...value, token: report.token(paragraph) }))), truncated: report.headings.length > limits.items }) }; }
      catch (error) { return failure(error); }
    },
    inspectDocument(): DocxResult<DocxEngineInspectionReport> {
      try { const report = query(); return { ok: true, value: Object.freeze({ scope: 'body' as const,
        diagnostics: Object.freeze(report.findings.slice(0, limits.diagnostics).map(({ paragraph, ...value }) => Object.freeze({ ...value, token: paragraph ? report.token(paragraph) : null }))),
        capabilities: report.capabilities, truncated: report.findings.length > limits.diagnostics }) }; }
      catch (error) { return failure(error); }
    },
    select(token: object): DocxResult<void> {
      return navigate(() => {
        try {
          const target = tokens.get(token); if (!target || !target.valid()) return refusal('stale-selection');
          const editor = current(), position = { paragraphId: target.paragraphId, offset: 0 };
          const command: EditorCommand = { type: 'setSelection', range: { anchor: position, head: { ...position } } };
          const allowed = editor.can(command); if (!target.valid()) return refusal('stale-selection');
          if (!allowed.ok) return refusal('unsupported');
          const result = editor.exec(command); if (!target.valid()) return refusal('stale-selection');
          return result.ok ? { ok: true, value: undefined } : refusal('unsupported');
        } catch (error) { return failure(error); }
      });
    },
    invalidate() { tokens = new WeakMap(); },
    dispose() { disposed = true; tokens = new WeakMap(); previousParagraphIndexes = null; },
  };
}
