import { expect } from '@open-wc/testing';

/** Asserts that a rendered truncation notice resolves to the shared limit-note typography and spacing
 *  instead of the browser's paragraph defaults. */
export function expectLimitNoteStyle(note: Element): void {
  const probe = note.ownerDocument.createElement('span');
  probe.style.cssText = 'display:block;margin:var(--lr-space-s);font-size:var(--lr-font-size-xs);color:var(--lr-color-text-quiet)';
  note.after(probe);
  const read = (element: Element): string[] => {
    const style = getComputedStyle(element);
    return [style.marginTop, style.marginBottom, style.marginLeft, style.fontSize, style.color];
  };
  try { expect(read(note)).to.deep.equal(read(probe)); } finally { probe.remove(); }
}
