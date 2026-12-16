/**
 * Runs `body` while `selection` covers `range`, then clears it.
 *
 * WebKit rejects a programmatic Selection whose endpoints live in a shadow tree, although a native
 * drag there is readable through `getComposedRanges()`. When the engine refused the range, this
 * stands in a `window.getSelection()` that reports it, and restores the global afterwards.
 */
export async function withSelectedRange<T>(selection: Selection, range: Range, body: () => T | Promise<T>): Promise<T> {
  selection.removeAllRanges();
  selection.addRange(range);
  const refused = selection.rangeCount === 0 || selection.isCollapsed;
  const own = Object.getOwnPropertyDescriptor(window, 'getSelection');
  if (refused) {
    const composed: StaticRange = {
      startContainer: range.startContainer,
      startOffset: range.startOffset,
      endContainer: range.endContainer,
      endOffset: range.endOffset,
      collapsed: range.collapsed,
    };
    const facade = {
      rangeCount: 1,
      isCollapsed: range.collapsed,
      getRangeAt: () => range,
      getComposedRanges: () => [composed],
    } as unknown as Selection;
    Object.defineProperty(window, 'getSelection', { configurable: true, value: () => facade });
  }
  try {
    return await body();
  } finally {
    selection.removeAllRanges();
    if (refused) {
      if (own) Object.defineProperty(window, 'getSelection', own);
      else Reflect.deleteProperty(window, 'getSelection');
    }
  }
}
