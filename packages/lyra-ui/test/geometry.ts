/** Returns the center of an element's rendered box. */
export function centerOf(target: Element): [number, number] {
  const rect = target.getBoundingClientRect();
  return [rect.left + rect.width / 2, rect.top + rect.height / 2];
}

/** The range over the first occurrence of text under a root. */
export function textRange(root: Node, needle: string): Range {
  const doc = root.ownerDocument ?? document;
  const walker = doc.createTreeWalker(root, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const index = (node as Text).data.indexOf(needle);
    if (index === -1) continue;
    const range = doc.createRange();
    range.setStart(node, index);
    range.setEnd(node, index + needle.length);
    return range;
  }
  throw new Error(`text ${JSON.stringify(needle)} not rendered`);
}

/** Measures the first rendered occurrence of text under a root: its first line box. */
export function glyphRect(root: Node, needle: string): DOMRect {
  const range = textRange(root, needle);
  return range.getClientRects()[0] ?? range.getBoundingClientRect();
}

/** The center of an element's rendered box in whole pixels, the shape `sendMouse()` positions take. */
export function roundedCenterOf(target: Element): [number, number] {
  const [x, y] = centerOf(target);
  return [Math.round(x), Math.round(y)];
}
