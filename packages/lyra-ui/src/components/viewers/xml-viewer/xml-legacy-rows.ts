import { isRenderedXmlChild, type PathSegment } from './xml-document-parser.js';

/** Visible row count above which legacy inline XML projects through `<lr-virtual-list>`. */
const XML_LEGACY_VIRTUAL_THRESHOLD = 250;

interface XmlElementFlatRow {
  readonly kind: 'element';
  readonly key: string;
  readonly element: Element;
  readonly pathKey: string;
  readonly depth: number;
  readonly childCount: number;
  readonly expanded: boolean;
}

interface XmlLeafFlatRow {
  readonly kind: 'text' | 'comment' | 'cdata' | 'pi';
  readonly key: string;
  readonly node: Node;
  readonly parentPathKey: string;
  readonly depth: number;
}

export type XmlFlatRow = XmlElementFlatRow | XmlLeafFlatRow;

export interface XmlFlatProjection {
  readonly rows: readonly XmlFlatRow[];
  readonly truncated: boolean;
  readonly rowIndexByPath: ReadonlyMap<string, number>;
}

type WalkEntry =
  | { readonly kind: 'element'; readonly element: Element; readonly path: readonly PathSegment[]; readonly depth: number }
  | { readonly kind: 'leaf'; readonly node: Node; readonly parentPathKey: string; readonly depth: number; readonly ordinal: number };

function leafKind(node: Node): XmlLeafFlatRow['kind'] {
  if (node.nodeType === Node.TEXT_NODE) return 'text';
  if (node.nodeType === Node.COMMENT_NODE) return 'comment';
  if (node.nodeType === Node.CDATA_SECTION_NODE) return 'cdata';
  return 'pi';
}

/**
 * Checks in preorder whether the currently expanded legacy XML document exceeds `limit` visible
 * rows, stopping as soon as `limit + 1` rows are seen so small trees return in bounded time and
 * never stringify hidden descendant paths.
 */
export function exceedsXmlRowThreshold(
  root: Element,
  maxRows: number,
  childCounts: WeakMap<Node, number>,
  isExpanded: (pathKey: string, depth: number) => boolean,
  threshold = XML_LEGACY_VIRTUAL_THRESHOLD,
): boolean {
  const cap = Math.min(maxRows, threshold);
  const stack: WalkEntry[] = [{ kind: 'element', element: root, path: [], depth: 0 }];
  let seen = 0;

  while (stack.length > 0) {
    const entry = stack.pop()!;
    seen += 1;
    if (seen > cap) return true;
    if (entry.kind !== 'element') continue;
    const childCount = childCounts.get(entry.element) ?? 0;
    if (childCount === 0) continue;
    const pathKey = JSON.stringify(entry.path);
    if (!isExpanded(pathKey, entry.depth)) continue;

    const children: WalkEntry[] = [];
    let elementIndex = 0;
    let ordinal = 0;
    for (let node = entry.element.firstChild; node; node = node.nextSibling) {
      if (!isRenderedXmlChild(node)) continue;
      if (node.nodeType === Node.ELEMENT_NODE) {
        children.push({
          kind: 'element',
          element: node as Element,
          path: [...entry.path, elementIndex++],
          depth: entry.depth + 1,
        });
      } else {
        children.push({
          kind: 'leaf',
          node,
          parentPathKey: pathKey,
          depth: entry.depth,
          ordinal: ordinal++,
        });
      }
      if (seen + children.length > cap) return true;
    }
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push(children[index]!);
    }
  }
  return false;
}

/**
 * Projects the currently expanded legacy XML document into a flat preorder row array bounded by
 * `maxRows`, matching the recursive renderer's exact row order, indentation depth, and truncation
 * semantics.
 */
export function flattenXmlRows(
  root: Element,
  maxRows: number,
  childCounts: WeakMap<Node, number>,
  isExpanded: (pathKey: string, depth: number) => boolean,
): XmlFlatProjection {
  const rows: XmlFlatRow[] = [];
  const rowIndexByPath = new Map<string, number>();
  const stack: WalkEntry[] = [{ kind: 'element', element: root, path: [], depth: 0 }];
  let remaining = maxRows;
  let truncated = false;

  while (stack.length > 0) {
    const entry = stack.pop()!;
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    remaining -= 1;

    if (entry.kind === 'leaf') {
      const kind = leafKind(entry.node);
      rows.push({
        kind,
        key: `${entry.parentPathKey}:${kind}:${entry.ordinal}`,
        node: entry.node,
        parentPathKey: entry.parentPathKey,
        depth: entry.depth,
      });
      continue;
    }

    const pathKey = JSON.stringify(entry.path);
    const childCount = childCounts.get(entry.element) ?? 0;
    const expanded = childCount > 0 && isExpanded(pathKey, entry.depth);
    rowIndexByPath.set(pathKey, rows.length);
    rows.push({
      kind: 'element',
      key: pathKey,
      element: entry.element,
      pathKey,
      depth: entry.depth,
      childCount,
      expanded,
    });

    if (!expanded) continue;
    const children: WalkEntry[] = [];
    let elementIndex = 0;
    let ordinal = 0;
    for (let node = entry.element.firstChild; node; node = node.nextSibling) {
      if (!isRenderedXmlChild(node)) continue;
      if (children.length >= remaining) {
        truncated = true;
        break;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        children.push({
          kind: 'element',
          element: node as Element,
          path: [...entry.path, elementIndex++],
          depth: entry.depth + 1,
        });
      } else {
        children.push({
          kind: 'leaf',
          node,
          parentPathKey: pathKey,
          depth: entry.depth,
          ordinal: ordinal++,
        });
      }
    }
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push(children[index]!);
    }
  }

  return { rows, truncated, rowIndexByPath };
}
