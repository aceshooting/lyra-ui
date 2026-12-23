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
      rows.push({
        kind,
        key: `${entry.parentPathKey}:${kind}:${entry.ordinal}`,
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
    const prefix = pathKey === '[]' ? '[' : `${pathKey.slice(0, -1)},`;
    const children: WalkEntry[] = [];
    let elementIndex = 0;
    let ordinal = 0;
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
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push(children[index]!);
    }
  }

  if (rows.length <= threshold) return null;
  return { rows, truncated, rowIndexByPath };
}
