import { requestLayoutPass } from '../src/internal/layout-pass.js';

/**
 * Resolves once the document's shared layout pass has applied its writes. Scroll regions, scroll
 * edges, glass layers and open dialogs measure in that pass, just before the next paint, so a test
 * that reads what they write waits for it instead of assuming an update already did it.
 */
export function layoutPassDone(doc: Document = document): Promise<void> {
  return new Promise((resolve) => { requestLayoutPass(doc, {}, () => resolve); });
}

/**
 * Takes the frame of the document's next layout pass out of the animation-frame queue, so a test that
 * counts or replays the frames of one component sees only that component's own. Call it while no pass
 * is pending; the returned function runs the pass and must be called before the test ends.
 */
export function holdLayoutPass(doc: Document = document): () => void {
  const view = doc.defaultView!;
  const request = view.requestAnimationFrame;
  let run: FrameRequestCallback | undefined;
  view.requestAnimationFrame = (callback) => { run = callback; return 0; };
  try {
    requestLayoutPass(doc, {}, () => undefined);
  } finally {
    view.requestAnimationFrame = request;
  }
  if (!run) throw new Error('A layout pass was already pending: await layoutPassDone() first.');
  return () => run!(0);
}
