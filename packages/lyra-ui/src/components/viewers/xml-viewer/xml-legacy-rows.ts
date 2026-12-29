import { isRenderedXmlChild } from './xml-document-parser.js';

/** Visible row count above which legacy inline XML projects through `<lr-virtual-list>`. */
const XML_LEGACY_VIRTUAL_THRESHOLD = 200;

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
  readonly rowIndexByKey: ReadonlyMap<string, number>;
}

type WalkEntry =
  | { readonly kind: 'element'; readonly element: Element; readonly pathKey: string; readonly depth: number }
  | { readonly kind: 'leaf'; readonly node: Node; readonly parentPathKey: string; readonly depth: number; readonly ordinal: number };

function leafKind(node: Node): XmlLeafFlatRow['kind'] {
  if (node.nodeType === Node.TEXT_NODE) return 'text';
  if (node.nodeType === Node.COMMENT_NODE) return 'comment';
  if (node.nodeType === Node.CDATA_SECTION_NODE) return 'cdata';
  return 'pi';
}

function collectXmlChildren(
  element: Element,
  pathKey: string,
  depth: number,
  remaining: number,
): { children: WalkEntry[]; truncated: boolean } {
  const prefix = pathKey === '[]' ? '[' : `${pathKey.slice(0, -1)},`;
  const children: WalkEntry[] = [];
  let elementIndex = 0;
  let ordinal = 0;
  let truncated = false;
  for (let node = element.firstChild; node; node = node.nextSibling) {
    if (!isRenderedXmlChild(node)) continue;
    if (children.length >= remaining) {
      truncated = true;
      break;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      children.push({
        kind: 'element',
        element: node as Element,
        pathKey: `${prefix}${elementIndex++}]`,
        depth: depth + 1,
      });
    } else {
      children.push({
        kind: 'leaf',
        node,
        parentPathKey: pathKey,
        depth,
        ordinal: ordinal++,
      });
    }
  }
  return { children, truncated };
}

function buildXmlRowIndexes(rows: readonly XmlFlatRow[]): {
  rowIndexByPath: Map<string, number>;
  rowIndexByKey: Map<string, number>;
} {
  const rowIndexByPath = new Map<string, number>();
  const rowIndexByKey = new Map<string, number>();
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    rowIndexByKey.set(row.key, index);
    if (row.kind === 'element') rowIndexByPath.set(row.pathKey, index);
  }
  return { rowIndexByPath, rowIndexByKey };
}

/**
 * Projects the currently expanded legacy XML document into a flat preorder row array bounded by
 * `maxRows` in a single pass, returning `null` when visible rows stay at or below `threshold` so
 * small trees keep direct non-virtualized DOM without a second walk.
 */
export function flattenXmlRowsIfLarge(
  root: Element,
  maxRows: number,
  childCounts: WeakMap<Node, number>,
  isExpanded: (pathKey: string, depth: number) => boolean,
  threshold = XML_LEGACY_VIRTUAL_THRESHOLD,
): XmlFlatProjection | null {
  if (maxRows <= threshold) return null;
  const rows: XmlFlatRow[] = [];
  const rowIndexByPath = new Map<string, number>();
  const rowIndexByKey = new Map<string, number>();
  const stack: WalkEntry[] = [{ kind: 'element', element: root, pathKey: '[]', depth: 0 }];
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
      const key = `${entry.parentPathKey}:${kind}:${entry.ordinal}`;
      rowIndexByKey.set(key, rows.length);
      rows.push({
        kind,
        key,
        node: entry.node,
        parentPathKey: entry.parentPathKey,
        depth: entry.depth,
      });
      continue;
    }

    const { pathKey, depth, element } = entry;
    const childCount = childCounts.get(element) ?? 0;
    const expanded = childCount > 0 && isExpanded(pathKey, depth);
    rowIndexByPath.set(pathKey, rows.length);
    rowIndexByKey.set(pathKey, rows.length);
    rows.push({
      kind: 'element',
      key: pathKey,
      element,
      pathKey,
      depth,
      childCount,
      expanded,
    });

    if (!expanded) continue;
    const collected = collectXmlChildren(element, pathKey, depth, remaining);
    if (collected.truncated) truncated = true;
    for (let index = collected.children.length - 1; index >= 0; index -= 1) {
      stack.push(collected.children[index]!);
    }
  }

  if (rows.length <= threshold) return null;
  return { rows, truncated, rowIndexByPath, rowIndexByKey };
}

/**
 * Incrementally splices a single element expand/collapse into an existing untruncated flat XML
 * projection so toggling one node avoids re-flattening the entire document from root. Returns
 * `undefined` when a full flatten is required (truncated budget, missing target, or overflow), and
 * `null` when collapsing drops the row count at or below `XML_LEGACY_VIRTUAL_THRESHOLD`.
 */
export function patchXmlFlatProjection(
  previous: XmlFlatProjection,
  pathKey: string,
  expanded: boolean,
  maxRows: number,
  childCounts: WeakMap<Node, number>,
  isExpanded: (pathKey: string, depth: number) => boolean,
): XmlFlatProjection | null | undefined {
  if (previous.truncated || maxRows <= XML_LEGACY_VIRTUAL_THRESHOLD) return undefined;
  const headIndex = previous.rowIndexByPath.get(pathKey);
  if (headIndex === undefined) return undefined;
  const head = previous.rows[headIndex];
  if (!head || head.kind !== 'element' || head.childCount <= 0 || head.expanded === expanded) {
    return undefined;
  }

  if (!expanded) {
    let end = headIndex + 1;
    while (end < previous.rows.length) {
      const row = previous.rows[end]!;
      if (row.kind === 'element') {
        if (row.depth <= head.depth) break;
      } else if (row.depth < head.depth || (row.depth === head.depth && row.parentPathKey !== pathKey)) {
        break;
      }
      end += 1;
    }
    const nextLength = previous.rows.length - (end - headIndex - 1);
    if (nextLength <= XML_LEGACY_VIRTUAL_THRESHOLD) return null;
    const nextRows = new Array<XmlFlatRow>(nextLength);
    for (let i = 0; i < headIndex; i += 1) nextRows[i] = previous.rows[i]!;
    nextRows[headIndex] = { ...head, expanded: false };
    let write = headIndex + 1;
    for (let i = end; i < previous.rows.length; i += 1) nextRows[write++] = previous.rows[i]!;
    const { rowIndexByPath, rowIndexByKey } = buildXmlRowIndexes(nextRows);
    return { rows: nextRows, truncated: false, rowIndexByPath, rowIndexByKey };
  }

  let remaining = maxRows - previous.rows.length;
  const initial = collectXmlChildren(head.element, pathKey, head.depth, remaining);
  if (initial.truncated) return undefined;
  const stack: WalkEntry[] = [];
  for (let index = initial.children.length - 1; index >= 0; index -= 1) {
    stack.push(initial.children[index]!);
  }
  const inserted: XmlFlatRow[] = [];
  while (stack.length > 0) {
    const entry = stack.pop()!;
    if (remaining <= 0) return undefined;
    remaining -= 1;
    if (entry.kind === 'leaf') {
      const kind = leafKind(entry.node);
      inserted.push({
        kind,
        key: `${entry.parentPathKey}:${kind}:${entry.ordinal}`,
        node: entry.node,
        parentPathKey: entry.parentPathKey,
        depth: entry.depth,
      });
      continue;
    }
    const childCount = childCounts.get(entry.element) ?? 0;
    const childExpanded = childCount > 0 && isExpanded(entry.pathKey, entry.depth);
    inserted.push({
      kind: 'element',
      key: entry.pathKey,
      element: entry.element,
      pathKey: entry.pathKey,
      depth: entry.depth,
      childCount,
      expanded: childExpanded,
    });
    if (!childExpanded) continue;
    const collected = collectXmlChildren(entry.element, entry.pathKey, entry.depth, remaining);
    if (collected.truncated) return undefined;
    for (let index = collected.children.length - 1; index >= 0; index -= 1) {
      stack.push(collected.children[index]!);
    }
  }

  const nextRows = new Array<XmlFlatRow>(previous.rows.length + inserted.length);
  for (let i = 0; i < headIndex; i += 1) nextRows[i] = previous.rows[i]!;
  nextRows[headIndex] = { ...head, expanded: true };
  let write = headIndex + 1;
  for (let i = 0; i < inserted.length; i += 1) nextRows[write++] = inserted[i]!;
  for (let i = headIndex + 1; i < previous.rows.length; i += 1) nextRows[write++] = previous.rows[i]!;
  const { rowIndexByPath, rowIndexByKey } = buildXmlRowIndexes(nextRows);
  return { rows: nextRows, truncated: false, rowIndexByPath, rowIndexByKey };
}
