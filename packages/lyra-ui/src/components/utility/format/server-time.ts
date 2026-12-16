/** The `<time>` a server rendered into an element's shadow root. */
export interface ServerTime {
  readonly text: string;
  readonly datetime: string;
}

/**
 * Reads the `<time>` in server-rendered shadow content, or `undefined` when there is none. A
 * hydrating render adopts its text without comparing it, so it must repeat this text and let the
 * next update replace it; otherwise the server's clock and time zone stay on screen.
 */
export function readServerTime(root: ShadowRoot | null): ServerTime | undefined {
  if (typeof Node === 'undefined') return undefined;
  const time = root?.querySelector('time');
  return time ? { text: time.textContent ?? '', datetime: time.getAttribute('datetime') ?? '' } : undefined;
}
