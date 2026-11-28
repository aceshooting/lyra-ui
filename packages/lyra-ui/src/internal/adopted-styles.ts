const sheetsByDocument = new WeakMap<Document, Map<string, CSSStyleSheet>>();

/**
 * Appends one constructed stylesheet holding `cssText` to a document or shadow root's
 * `adoptedStyleSheets`, building it once per owner document (a sheet belongs to its document's
 * realm) and never replacing sheets the application adopted. A `style-src` Content-Security-Policy
 * without `'unsafe-inline'` blocks `<style>` elements but not constructed stylesheets. Returns
 * whether the sheet is adopted; a realm without constructable stylesheets adopts nothing.
 */
export function adoptStyles(root: Document | ShadowRoot, cssText: string): boolean {
  const ownerDocument = root.nodeType === Node.DOCUMENT_NODE ? (root as Document) : root.ownerDocument;
  const Sheet = ownerDocument?.defaultView?.CSSStyleSheet;
  if (!ownerDocument || !Sheet || !('adoptedStyleSheets' in root)) return false;
  let sheets = sheetsByDocument.get(ownerDocument);
  if (!sheets) sheetsByDocument.set(ownerDocument, (sheets = new Map()));
  let sheet = sheets.get(cssText);
  try {
    if (!sheet) {
      sheet = new Sheet();
      sheet.replaceSync(cssText);
      sheets.set(cssText, sheet);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    return true;
  } catch {
    return false;
  }
}
