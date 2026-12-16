/** Replaces `navigator.clipboard` (or another target's) with `value`; the returned function restores it. */
export function stubClipboard(target: Navigator, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(target, 'clipboard');
  Object.defineProperty(target, 'clipboard', { configurable: true, value });
  return () => {
    if (original) Object.defineProperty(target, 'clipboard', original);
    else Reflect.deleteProperty(target, 'clipboard');
  };
}

/** Runs `run` with `navigator.clipboard` replaced by `value`, then restores it even if `run` throws. */
export async function withClipboard(value: unknown, run: () => Promise<void>): Promise<void> {
  const restore = stubClipboard(navigator, value);
  try {
    await run();
  } finally {
    restore();
  }
}
