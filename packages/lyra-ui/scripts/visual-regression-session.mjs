// Static Storybook server and resource clean-up for visual-regression.mjs, kept apart from the
// capture script so both can be tested without a browser.
import { createStaticFileHandler } from '../../../scripts/lib/storybook-static-server.mjs';

/** A request handler serving `staticRoot`; a URL that cannot be decoded is the client's error (400). */
export function staticFileHandler(staticRoot) {
  return createStaticFileHandler(staticRoot);
}

/**
 * Runs `body(defer)`, then every deferred clean-up in reverse order, whether `body` succeeded or
 * not. One failing clean-up never skips the others; its error surfaces only when `body` succeeded,
 * so it cannot hide the original failure.
 */
export async function withCleanups(body) {
  const cleanups = [];
  let outcome;
  try {
    outcome = { result: await body((cleanup) => cleanups.push(cleanup)) };
  } catch (error) {
    outcome = { error };
  }
  const errors = [];
  for (const cleanup of cleanups.reverse()) {
    try { await cleanup(); } catch (error) { errors.push(error); }
  }
  if ('error' in outcome) throw outcome.error;
  if (errors.length > 0) throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Clean-up failed');
  return outcome.result;
}
