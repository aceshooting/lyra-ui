import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { expect } from '@open-wc/testing';
import { allDefined } from './defined.js';

async function rejection(run: () => Promise<void>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('allDefined() options form', () => {
  it('rejects a match that is not a function', async () => {
    const error = await rejection(() => allDefined({ match: 'dx-' as unknown as (tag: string) => boolean }));
    expect(error instanceof TypeError).to.equal(true);
    expect((error as Error).message).to.include('match');
  });

  it('resolves at once for a match with nothing pending and no additional elements', async () => {
    const root = document.createDocumentFragment();
    root.append(document.createElement('dx-options-unmatched'));
    const seen: string[] = [];
    await allDefined({ root, match: (tag) => { seen.push(tag); return false; } });
    expect(seen).to.deep.equal(['dx-options-unmatched']);
  });

  it('waits without a deadline under an infinite timeout and normalizes listed tag names', async () => {
    const warnings: unknown[] = [];
    const original = console.warn;
    console.warn = (...args: unknown[]) => void warnings.push(args);
    let resolved = false;
    try {
      const pending = allDefined({
        root: document.createDocumentFragment(),
        match: () => true,
        additionalElements: [' DX-Options-Infinite ', ''],
        timeout: Infinity,
      }).then(() => { resolved = true; });
      // wait-reason: outlasts a short timer so an unintended deadline would have resolved by now.
      await new Promise((resolve) => setTimeout(resolve, 120));
      expect(resolved).to.equal(false);
      customElements.define('dx-options-infinite', class extends HTMLElement {});
      await pending;
    } finally {
      console.warn = original;
    }
    expect(resolved).to.equal(true);
    expect(warnings.length).to.equal(0);
  });
});

it('stops looking for new elements once its time is over', async () => {
  let finish!: () => void;
  const updateComplete = new Promise<void>(resolve => { finish = resolve; });
  class SlowUpdate extends HTMLElement { updateComplete = updateComplete; }
  customElements.define('lyra-slow-update', SlowUpdate);
  const root = document.createElement('div');
  const slow = document.createElement('lyra-slow-update');
  root.append(slow);
  document.body.append(root);
  try {
    const asked: string[] = [];
    const warnings = await captureConsoleWarnings(() => allDefined({ root, match: tag => { asked.push(tag); return true; }, timeout: 5 }));
    expect(warnings.length).to.equal(1);
    root.append(document.createElement('lyra-late'));
    finish();
    await updateComplete;
    await new Promise(resolve => { setTimeout(resolve); });
    expect(asked, 'the late element is left alone').to.deep.equal(['lyra-slow-update']);
  } finally { root.remove(); }
});
