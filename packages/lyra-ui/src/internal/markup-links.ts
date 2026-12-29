import { trimUrl } from './safe-url.js';

const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';
const MATHML_NAMESPACE = 'http://www.w3.org/1998/Math/MathML';

/** Whether an attribute is the address of an SVG element, whatever prefix the document gives XLink. */
export function isSvgHref(attribute: Attr): boolean {
  return /(?:^|:)href$/i.test(attribute.name) && (attribute.namespaceURI === null || attribute.namespaceURI === XLINK_NAMESPACE);
}

/** Everything that can be a link in a document: {@link markupLinkHref} tells which of them is one. */
export const MARKUP_LINK_SELECTOR = 'a, area, math, math *';

/** The address an element navigates to when it is activated, or `null` if it is no link. SVG links use
 *  either spelling of the attribute, and every MathML element can be a link of its own. */
export function markupLinkHref(element: Element): string | null {
  if (element.localName !== 'a' && element.localName !== 'area' && element.namespaceURI !== MATHML_NAMESPACE) return null;
  return element.getAttribute('href')
    ?? element.getAttributeNS(XLINK_NAMESPACE, 'href')
    ?? element.getAttribute('xlink:href');
}

/** Removes the references of SVG elements to anything outside their own document. Links stay. */
export function dropOutsideSvgReferences(root: ParentNode): boolean {
  let changed = false;
  for (const element of root.querySelectorAll('svg, svg *')) {
    if (element.namespaceURI !== 'http://www.w3.org/2000/svg' || element.localName === 'a') continue;
    for (const attribute of [...element.attributes]) {
      if (!isSvgHref(attribute) || trimUrl(attribute.value).startsWith('#')) continue;
      element.removeAttributeNode(attribute);
      changed = true;
    }
  }
  return changed;
}
