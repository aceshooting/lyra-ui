/** Replaces `navigator.clipboard` (or another target's) with `value`; the returned function restores it. */
export function stubClipboard(target: Navigator, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(target, 'clipboard');
  Object.defineProperty(target, 'clipboard', { configurable: true, value });
  return () => {
    if (original) Object.defineProperty(target, 'clipboard', original);
    else Reflect.deleteProperty(target, 'clipboard');
  };
}
