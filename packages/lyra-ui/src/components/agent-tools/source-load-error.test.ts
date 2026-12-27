import { expect, fixture, waitUntil } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import '../lr-span-waterfall.js';
import '../lr-task-list.js';
import '../lr-trace-tree.js';
import { __resetHierarchySourceRuntimeForTesting } from '../../internal/lazy-hierarchy-source.js';
import { sinkTexts } from '../../../test/announcements.js';
import { captureConsoleWarnings } from '../../../test/expected-dev-warnings.js';

type Host = HTMLElement & { requestUpdate(): void; treeSource: unknown; updateComplete: Promise<boolean> };
const source = { revision: 1, async project() {
  return { state: '1', total: 0, summary: {}, rows: { count: 0, itemAt: () => undefined, keyAt: () => undefined, indexOfKey: () => -1 } };
} };

describe('a tree source whose code cannot be loaded', () => {
  for (const name of ['task-list', 'trace-tree', 'span-waterfall']) {
    it(`lr-${name} shows and announces the failure, and Retry loads it`, async () => {
      __resetHierarchySourceRuntimeForTesting();
      const host = await fixture<Host>(html`<${unsafeStatic(`lr-${name}`)}></${unsafeStatic(`lr-${name}`)}>`);
      const gate = (host as unknown as { sourceHost: { gate: { registerElements: () => Promise<unknown> } } }).sourceHost.gate;
      const register = gate.registerElements;
      let attempts = 0;
      gate.registerElements = () => { attempts += 1; return Promise.reject(new Error('chunk unavailable')); };
      const error = (): Element | null => host.shadowRoot!.querySelector('[part="source-error"]');
      const retry = (): HTMLButtonElement => error()!.querySelector('button')!;
      const before = sinkTexts('assertive').length;
      await captureConsoleWarnings(async () => {
        host.treeSource = source;
        await waitUntil(() => error() !== null, 'the notice');
        await waitUntil(() => sinkTexts('assertive').length > before, 'the announcement');
        expect(error()!.textContent).to.contain(sinkTexts('assertive').at(-1)!);
        expect(attempts, 'the notice does not retry by itself').to.equal(1);
        retry().click();
        await waitUntil(() => attempts === 2, 'a second attempt');
        await host.updateComplete;
        expect(retry().isConnected, 'the button stays while it fails').to.equal(true);
        host.requestUpdate();
        await waitUntil(() => attempts === 3, 'an explicit reload asks again');
        await host.updateComplete;
        host.treeSource = { ...source, revision: 2 };
        await waitUntil(() => attempts === 4, 'a new source asks again');
        await host.updateComplete;
        await waitUntil(() => error() !== null, 'the new failure is visible');
        const parent = host.parentNode!;
        host.remove();
        parent.append(host);
        await waitUntil(() => attempts === 5, 'a reconnection asks again');
        await host.updateComplete;
        await waitUntil(() => error() !== null, 'the failure is visible again');
      });
      gate.registerElements = register;
      retry().click();
      await waitUntil(() => host.shadowRoot!.querySelector('[role="tree"], [part~="source-status"]') !== null, 'the source view');
    });
  }
});
