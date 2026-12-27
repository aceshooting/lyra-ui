import { expect, fixture, waitUntil } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import '../components/lr-file-tree.js';
import '../components/lr-json-viewer.js';
import '../components/lr-mind-map.js';
import '../components/lr-tree.js';
import '../components/lr-xml-viewer.js';
import { __resetHierarchySourceRuntimeForTesting } from './lazy-hierarchy-source.js';
import { sinkTexts } from '../../test/announcements.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

interface SourceHost { gate: { registerElements: () => Promise<unknown> } }
type Host = HTMLElement & { requestUpdate(): void; treeSource: unknown; updateComplete: Promise<boolean>; sourceHost: SourceHost; treeSourceHost?: SourceHost };
const source = () => ({ revision: 1, async project() {
  return { state: '1', total: 0, summary: {}, rows: { count: 0, itemAt: () => undefined, keyAt: () => undefined, indexOfKey: () => -1 } };
} });

describe('a hierarchy source whose code cannot be loaded', () => {
  for (const name of ['tree', 'file-tree', 'mind-map', 'json-viewer', 'xml-viewer']) {
    it(`lr-${name} shows and announces the failure, and loads after Retry or a reconnection`, async () => {
      __resetHierarchySourceRuntimeForTesting();
      const element = unsafeStatic(`lr-${name}`);
      const host = await fixture<Host>(html`<${element} aria-label="Source"></${element}>`);
      const { gate } = host.treeSourceHost ?? host.sourceHost;
      const register = gate.registerElements;
      let attempts = 0;
      gate.registerElements = () => { attempts += 1; return Promise.reject(new Error('chunk unavailable')); };
      const error = (): Element | null => host.shadowRoot!.querySelector('[part="source-error"]');
      const spoken = sinkTexts('assertive').length;
      await captureConsoleWarnings(async () => {
        host.treeSource = source();
        await waitUntil(() => error() !== null, 'the notice');
        await waitUntil(() => sinkTexts('assertive').length > spoken, 'the announcement');
        await host.updateComplete;
        expect(attempts, 'the notice does not retry by itself').to.equal(1);
        error()!.querySelector('button')!.click();
        await waitUntil(() => attempts === 2, 'Retry asks again');
        await host.updateComplete;
        const parent = host.parentNode!;
        host.remove();
        parent.append(host);
        await waitUntil(() => attempts === 3, 'a reconnection asks again');
        await waitUntil(() => error() !== null, 'the notice is back');
        host.requestUpdate();
        await waitUntil(() => attempts === 4, 'an explicit reload asks again');
        await host.updateComplete;
        host.treeSource = source();
        await waitUntil(() => attempts === 5, 'a new source asks again');
        await host.updateComplete;
        await waitUntil(() => error() !== null, 'the new failure is visible');
      });
      gate.registerElements = register;
      error()!.querySelector('button')!.click();
      await waitUntil(() => error() === null, 'the source view replaces the notice');
    });
  }
});
