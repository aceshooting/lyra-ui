/** Elements of the page that hold focus when nothing else does. */
const isPage = (doc: Document, element: Element): boolean => element === doc.body || element === doc.documentElement;

/**
 * True when nothing usable has focus: it is on the page itself, or on a control that has been disabled
 * since. Engines differ in whether they drop focus from a control that becomes disabled.
 */
export function isFocusLost(doc: Document): boolean {
  const active = doc.activeElement;
  if (!active || isPage(doc, active)) return true;
  // A composed control disables its inner element only in its own later render, so every level is checked.
  for (let level: Element | null = active; level; level = level.shadowRoot?.activeElement ?? null)
    if (level.matches?.(':disabled') || level.closest?.('[disabled]')) return true;
  return false;
}
