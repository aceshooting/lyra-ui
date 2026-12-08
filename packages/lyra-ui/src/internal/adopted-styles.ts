const sheetsByDocument = new WeakMap<Document, Map<string, CSSStyleSheet>>();

/**
 * Appends one constructed stylesheet holding `cssText` to a document or shadow root's
 * `adoptedStyleSheets`, building it once per owner document (a sheet belongs to its document's
 * realm) and never replacing sheets the application adopted. A `style-src` Content-Security-Policy
 * without `'unsafe-inline'` blocks `<style>` elements but not constructed stylesheets. Returns
 * whether the sheet is adopted; a realm without constructable stylesheets, or a missing root, adopts
 * nothing.
 *
 * Each distinct `cssText` keeps its sheet for the owner document's lifetime, so pass static text;
 * per-instance values belong in custom properties set through `styleMap()`, not in new text.
 */
export function adoptStyles(root: Document | ShadowRoot, cssText: string): boolean {
  if (!root) return false;
  const ownerDocument = root.ownerDocument ?? (root as Document);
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
