import assert from 'node:assert/strict';
import { test } from 'node:test';

void test('reads the abort state where AbortSignal inherits its accessor', async () => {
  const native = globalThis.AbortSignal;
  globalThis.AbortSignal = class extends native {} as unknown as typeof AbortSignal;
  try {
    const { isSignalAborted } = await import(new URL('../shared/realm-brands.js?inherited', import.meta.url).href) as
      typeof import('../shared/realm-brands.js');
    const controller = new AbortController();
    assert.equal(isSignalAborted(controller.signal), false);
    controller.abort();
    assert.equal(isSignalAborted(controller.signal), true);
  } finally {
    globalThis.AbortSignal = native;
  }
});
