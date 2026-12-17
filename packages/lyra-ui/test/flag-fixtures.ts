import { waitUntil } from '@open-wc/testing';
import type { LyraFlag } from '../src/components/lr-flag.js';

export const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3C/svg%3E';

export const TEST_FLAG_SRC_REPLACEMENT =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3Ccircle cx="1" cy="1" r="1"%3E%3C/circle%3E%3C/svg%3E';

export async function captureConsoleWarnings<T>(operation: () => Promise<T>): Promise<{
  result: T;
  warnings: string[];
}> {
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
  try {
    return { result: await operation(), warnings };
  } finally {
    console.warn = originalWarn;
  }
}

/** The resolver-failure warning is once per page; a test that asserts it must reopen the gate. */
export function reopenResolveFailureWarning(): void {
  (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete('lyra-flag-resolve-failed');
}

export async function img(el: LyraFlag): Promise<HTMLImageElement> {
  // Resolving a flag now involves two sequential dynamic imports on a cold start (the
  // `@aceshooting/lyra-flags` peer package, then that specific code's own lazy loader module —
  // see flag.class.ts's bundle-size note) instead of one, so give this more headroom than the
  // library default (1000ms) to avoid flaking under load. Even 15000ms can be exhausted by the
  // coverage-instrumented 300+ file run before the two cold dynamic imports receive CPU time —
  // same class of issue as lr-graph's setup and code-block.test.ts's Shiki wait.
  await waitUntil(
    () => el.shadowRoot!.querySelector('img:not([hidden])'),
    'loaded flag image should render',
    { timeout: 45_000 },
  );
  return el.shadowRoot!.querySelector('img:not([hidden])')!;
}
