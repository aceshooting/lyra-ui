import type { OoxmlNode, OoxmlPackage } from '@docx-editor.dev/core/store';
import { WORD_NS } from '../shared/ooxml.js';

const containers = new Set(['document', 'body', 'hdr', 'ftr', 'p', 'r', 't', 'delText', 'ins', 'del', 'hyperlink', 'sdt', 'sdtContent']);
/** What an emptied page may still have: marks, and formatting such as borders, shading, numbering, a background or
 *  a page break. Formatting without text is nothing to lose. */
const blank = new Set(['background', 'sectPr', 'pPr', 'rPr', 'tab', 'br', 'cr', 'bookmarkStart', 'bookmarkEnd', 'proofErr',
  'lastRenderedPageBreak', 'sdtPr', 'sdtEndPr', 'permStart', 'permEnd', 'commentRangeStart', 'commentRangeEnd']);

/** Whether the document, a header or a footer has text, a picture, a table or anything else that is not known to be blank. */
export function packageHasContent(pkg: OoxmlPackage): boolean {
  const pending: OoxmlNode[] = [];
  for (const { name, root } of pkg.parts.values()) {
    // Not every file declares its headers and footers by content type.
    if (name === pkg.mainDocumentPart || root.namespaceUri === WORD_NS && (root.localName === 'hdr' || root.localName === 'ftr')) pending.push(root);
  }
  for (let node = pending.pop(); node; node = pending.pop()) {
    if (node.kind === 'textValue') {
      if (node.value.trim()) return true;
    } else if (node.namespaceUri !== WORD_NS) return true;
    else if (containers.has(node.localName)) pending.push(...node.children);
    else if (!blank.has(node.localName)) return true;
  }
  return false;
}
