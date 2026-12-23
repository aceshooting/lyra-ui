import { requireOwnDataValue } from '../../../internal/data-descriptors.js';
import { DEFAULT_MAX_RESOURCE_BYTES, LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { utf8ByteLength } from '../../../internal/utf8.js';

export const MAX_NODES = 50_000;
const MAX_DEPTH = 256;

export type PathSegment = number | string;

export interface PathResolutionBudget {
  remaining: number;
}

/** Namespaces in which engines synthesize `<parsererror>`; an author's own unqualified
 *  `<parsererror>` element is ordinary content. */
const PARSER_ERROR_NAMESPACES = new Set([
  'http://www.mozilla.org/newlayout/xml/parsererror.xml',
  'http://www.w3.org/1999/xhtml',
]);

function isParserError(element: Element | null | undefined): element is Element {
  return element?.localName === 'parsererror' && PARSER_ERROR_NAMESPACES.has(element.namespaceURI ?? '');
}

/** Detects the `<parsererror>` document `DOMParser` produces instead of throwing. */
export function findParserError(doc: Document): string | null {
  const root = doc.documentElement;
  const first = root?.firstElementChild;
  const body = root?.localName === 'html'
    && root.namespaceURI === 'http://www.w3.org/1999/xhtml'
    && first?.localName === 'body'
    ? first.firstElementChild
    : undefined;
  const errorEl = [root, first, body].find(isParserError);
  return errorEl ? errorEl.textContent : null;
}

export class XmlDoctypeError extends Error {
  constructor() {
    super('XML document type declarations are not supported.');
    this.name = 'XmlDoctypeError';
  }
}

/** Markup the preflight scan already knows no XML parser accepts. */
export class XmlSyntaxError extends Error {
  constructor() {
    super('Invalid XML markup');
    this.name = 'XmlSyntaxError';
  }
}

/** Rejects resource amplification before constructing a document. Quoted attributes and
 *  comment/CDATA payloads are skipped as units, so markup-looking text cannot inflate the count. */
export function preflightXml(
  raw: string,
  maxBytes = DEFAULT_MAX_RESOURCE_BYTES,
  maxNodes = MAX_NODES,
  byteBounded = false,
): void {
  if (raw.length > maxBytes || (!byteBounded && utf8ByteLength(raw) > maxBytes)) {
    throw new LyraResourceLimitError();
  }
  let nodes = 1;
  let depth = 0;
  const count = (): void => { if (++nodes > maxNodes) throw new LyraResourceLimitError(); };
  for (let offset = 0; offset < raw.length;) {
    const open = raw.indexOf('<', offset);
    if (open < 0) {
      if (depth > 0 && offset < raw.length) count();
      break;
    }
    if (depth > 0 && open > offset) count();
    const nextChar = raw.charCodeAt(open + 1);
    if (nextChar === 33) {
      const comment = raw.startsWith('<!--', open);
      const cdata = !comment && raw.startsWith('<![CDATA[', open);
      if (comment || cdata) {
        const terminator = comment ? '-->' : ']]>';
        count();
        const end = raw.indexOf(terminator, open + (comment ? 4 : 9));
        if (end < 0) break;
        offset = end + terminator.length;
        continue;
      }
      if (raw.slice(open, open + 9).toUpperCase() === '<!DOCTYPE') throw new XmlDoctypeError();
    } else if (nextChar === 63) {
      if (!/^<\?xml(?:\s|\?)/.test(raw.slice(open, open + 8))) count();
      const end = raw.indexOf('?>', open + 2);
      if (end < 0) break;
      offset = end + 2;
      continue;
    }
    let quote = '';
    let end = open + 1;
    for (; end < raw.length; end++) {
      const character = raw[end]!;
      if (quote) {
        if (character === quote) quote = '';
      } else if (character === '"' || character === '\'') {
        quote = character;
      } else if (character === '<') {
        throw new XmlSyntaxError();
      } else if (character === '>') {
        break;
      }
    }
    if (end === raw.length) break;
    if (raw[open + 1] === '/') depth = Math.max(0, depth - 1);
    else {
      count();
      if (depth + 1 > MAX_DEPTH) throw new LyraResourceLimitError();
      if (raw[end - 1] !== '/') depth++;
    }
    offset = end + 1;
  }
}

export function parseXmlDocument(
  raw: string,
  ownerDocument: Document,
  maxBytes: number,
  maxNodes: number,
  prepared = false,
): Document {
  if (!prepared) preflightXml(raw, maxBytes, maxNodes);
  const DOMParserCtor = ownerDocument.defaultView?.DOMParser;
  if (!DOMParserCtor) throw new Error('DOMParser is unavailable without a browsing context.');
  return new DOMParserCtor().parseFromString(raw, 'application/xml');
}

export function isRenderedXmlChild(node: Node): boolean {
  return node.nodeType === Node.ELEMENT_NODE
    || (node.nodeType === Node.TEXT_NODE && Boolean((node as Text).data.trim()))
    || node.nodeType === Node.COMMENT_NODE
    || node.nodeType === Node.CDATA_SECTION_NODE
    || node.nodeType === Node.PROCESSING_INSTRUCTION_NODE;
}

export function validateDocumentComplexity(node: Node, maxNodes: number): WeakMap<Node, number> {
  const childCounts = new WeakMap<Node, number>();
  const pendingNodes: Node[] = [node];
  const pendingDepths: number[] = [0];
  let count = 0;
  while (pendingNodes.length) {
    const currentNode = pendingNodes.pop()!;
    const currentDepth = pendingDepths.pop()!;
    count++;
    if (count > maxNodes || currentDepth > MAX_DEPTH) throw new LyraResourceLimitError();
    let child: ChildNode | null = currentNode.lastChild;
    let children = 0;
    const childDepth = currentDepth + 1;
    while (child) {
      if (isRenderedXmlChild(child)) children++;
      if (count + pendingNodes.length >= maxNodes) throw new LyraResourceLimitError();
      pendingNodes.push(child);
      pendingDepths.push(childDepth);
      child = child.previousSibling;
    }
    childCounts.set(currentNode, children);
  }
  return childCounts;
}

/** Resolves a `node-path` (element child-indices, with an optional trailing `'@attrName'` segment). */
export function resolvePath(
  root: Element,
  path: unknown,
  budget?: PathResolutionBudget,
): { element: Element; attr?: string } | null {
  if (!Array.isArray(path)) return null;
  if (budget && budget.remaining-- <= 0) return null;
  let current: Element = root;
  for (let i = 0; i < path.length; i++) {
    if (budget && budget.remaining-- <= 0) return null;
    const segment = path[i]!;
    if (typeof segment === 'string') {
      if (!segment.startsWith('@') || i !== path.length - 1) return null;
      const attr = segment.slice(1);
      if (!attr || !current.hasAttribute(attr)) return null;
      return { element: current, attr };
    }
    const children = current.children;
    if (!Number.isInteger(segment) || segment < 0 || segment >= children.length) return null;
    current = children.item(segment)!;
  }
  return { element: current };
}

export function sourcePathKey(path: unknown): string | undefined {
  if (!Array.isArray(path) || path.length > MAX_DEPTH) return undefined;
  const segments: PathSegment[] = [];
  for (let index = 0; index < path.length; index++) {
    const segment = requireOwnDataValue(path, String(index), 'Invalid hierarchy field');
    if (typeof segment === 'number' && Number.isSafeInteger(segment) && segment >= 0) segments.push(segment);
    else if (
      typeof segment === 'string'
      && index === path.length - 1
      && segment.startsWith('@')
      && segment.length > 1
      && segment.length <= 65_536
    ) {
      segments.push(segment);
    } else return undefined;
  }
  const key = JSON.stringify(segments);
  return key.length <= 65_536 ? key : undefined;
}
