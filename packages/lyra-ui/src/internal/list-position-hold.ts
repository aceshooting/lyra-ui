/**
 * Lets a composing scroller ask an `lr-virtual-list` to keep the reader's position when its rows change,
 * as `keep-position` does, for as long as `wanted` says so. The request lives here rather than on the
 * element, whose own property belongs to the application.
 */
interface Request {
  readonly wanted: () => boolean;
  readonly corrected: () => void;
}

const requests = new WeakMap<Element, Request>();

/** `corrected` runs after each correction, which moves the scroller without a scroll event of the list.
 *  Returns the function that withdraws the request. */
export function requestPositionHold(list: Element, wanted: () => boolean, corrected: () => void): () => void {
  const request = { wanted, corrected };
  requests.set(list, request);
  return () => {
    if (requests.get(list) === request) requests.delete(list);
  };
}

export function wantsPositionHold(list: Element): boolean {
  return requests.get(list)?.wanted() === true;
}

/** Called by the list. */
export function reportPositionCorrected(list: Element): void {
  if (wantsPositionHold(list)) requests.get(list)!.corrected();
}
