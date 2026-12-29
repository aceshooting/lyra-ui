/**
 * Sends the error of a failed media source with `report`, and returns whether the failure still has to
 * be announced: a listener can answer it with another source or a retry, or remove the player. `source`
 * identifies what the player holds now, and the attempt to play it.
 */
export function reportFailedSource(host: HTMLElement, source: () => unknown, report: () => void): boolean {
  const failed = source();
  report();
  return host.isConnected && source() === failed;
}
