import {
  attributeOf,
  childNodesOf,
  getRootNodeOf,
  localNameOf,
  nodeTypeOf,
  ownerDocumentOf,
  shadowRootOf,
} from './safe-dom-read.js';
import { isAriaTrue } from './aria-values.js';
import { hasFocusExcludingAttributes, styleExcludesFocusSubtree } from './focus-candidates.js';
import { asciiWhitespaceTokens } from './ascii-whitespace.js';

/*
 * The small synchronous text reader for names a control needs in its first render: an external
 * label, or a heading a dialog copies its name from. `accessibility-visibility.ts` is the bounded,
 * observing engine for components that follow arbitrary slotted content; keep it out of here.
 */
const MAX_DEPTH = 256;
const MAX_NODES = 4_096;
const NON_CONTENT_ELEMENTS = /* @__PURE__ */ new Set(['script', 'style', 'template']);

const computedStyleOf = (element: Element): CSSStyleDeclaration | undefined =>
  ownerDocumentOf(element)?.defaultView?.getComputedStyle(element);
const isHidden = (style: CSSStyleDeclaration | undefined): boolean =>
  style?.visibility === 'hidden' || style?.visibility === 'collapse';

function excludes(element: Element, style: CSSStyleDeclaration | undefined): boolean {
  // The browser-order variant leaves ARIA to the explicit check.
  return hasFocusExcludingAttributes(element, true) ||
    isAriaTrue(attributeOf(element, 'aria-hidden')) ||
    styleExcludesFocusSubtree(style);
}

/** Whether `element` itself contributes no text: hidden from assistive technology or not shown. */
export function isTextExcluded(element: Element): boolean {
  const style = computedStyleOf(element);
  return excludes(element, style) || isHidden(style);
}

/**
 * The accessible text of `root`'s content, read the way the platform names a control from it:
 * content hidden from assistive technology (`hidden`, `inert`, `aria-hidden`, not shown) and
 * non-content elements drop out, a descendant's own `aria-label` and an image's `alt` stand in for
 * its content, and open shadow roots contribute what they render. `exclude`'s subtree is left out
 * wherever it appears. Only the content is filtered, so a hidden label still names its control, and
 * text runs are joined as they are, without inventing word breaks inside a line. White space collapses.
 */
export function visibleText(root: Element, exclude?: Node): string {
  let remaining = MAX_NODES;
  let rootHidden: boolean | undefined;
  const read = (node: Node, depth: number, shown: boolean): string => {
    if (node === exclude || depth > MAX_DEPTH || --remaining < 0) return '';
    if (nodeTypeOf(node) === Node.TEXT_NODE) return shown ? node.textContent! : '';
    let children: ArrayLike<Node> = childNodesOf(node);
    let separator = '';
    if (nodeTypeOf(node) === Node.ELEMENT_NODE) {
      const element = node as Element;
      if (NON_CONTENT_ELEMENTS.has(localNameOf(element))) return '';
      if (element !== root) {
        const style = computedStyleOf(element);
        if (excludes(element, style)) return '';
        shown = !isHidden(style) || (rootHidden ??= isHidden(computedStyleOf(root)));
        if (style?.display === 'block') separator = ' ';
        const ariaLabel = attributeOf(element, 'aria-label')?.trim();
        if (shown && ariaLabel) return ariaLabel;
        const alternative = shown && (localNameOf(element) === 'img' || localNameOf(element) === 'area')
          ? attributeOf(element, 'alt')?.trim()
          : undefined;
        if (alternative) return alternative;
      }
      const shadow = shadowRootOf(element);
      if (shadow) children = shadow.childNodes;
      else if (localNameOf(element) === 'slot') {
        const assigned = (element as HTMLSlotElement).assignedNodes({ flatten: true });
        if (assigned.length > 0) children = assigned;
      }
    } else if (nodeTypeOf(node) !== Node.DOCUMENT_FRAGMENT_NODE) {
      return '';
    }
    let text = separator;
    for (let index = 0; index < children.length; index += 1) text += read(children[index]!, depth + 1, shown);
    return text + separator;
  };
  return read(root, 0, true).replace(/\s+/gu, ' ').trim();
}

/** The elements `aria-labelledby` names on `element`, as id tokens or reflected elements. */
export function labelledByReferences(element: Element): { ids: Set<string>; elements: Element[] } {
  const ids = new Set(asciiWhitespaceTokens(attributeOf(element, 'aria-labelledby') ?? ''));
  const root = getRootNodeOf(element) as Partial<Document>;
  const elements = ids.size
    ? [...ids].flatMap((id) => root.getElementById?.(id) ?? [])
    : [...((element as Element & { ariaLabelledByElements?: readonly Element[] | null }).ariaLabelledByElements ?? [])];
  return { ids, elements };
}

/** The name a heading gives a surface that copies it: its references, else its own content. */
export function headingText(heading: Element): string {
  const { elements } = labelledByReferences(heading);
  const text = elements.length
    ? elements.map((element) => attributeOf(element, 'aria-label')?.trim() || visibleText(element)).join(' ')
    : visibleText(heading);
  return text.trim();
}
