import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../components/lr-agent-eval-dashboard.js';
import '../components/lr-eval-dataset.js';
import '../components/lr-docx-viewer.js';
import '../components/lr-pdf-viewer.js';
import { setDocxTextRuntimeLoaderForTest } from '../components/viewers/docx-viewer/docx-lazy-bridge.js';
import type { LyraAgentEvalDashboard } from '../components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.class.js';
import type { LyraEvalDataset } from '../components/agent-tools/eval-dataset/eval-dataset.class.js';
import { defineLazyChildren } from './lazy-children.js';
import type { LazyPartFailures } from './lazy-part-failures.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

const offline = (): Promise<never> => Promise.reject(new Error('offline'));
const notice = (el: Element, part = 'load-error'): Element | null => el.shadowRoot!.querySelector(`[part="${part}"]`);

describe('the notice of an inner element that is not wanted any more', () => {
  it('goes from lr-agent-eval-dashboard together with the chart', async () => {
    defineLazyChildren('agent-eval-dashboard', { 'lite-chart': offline });
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard
        .metrics=${[{ id: 'pass', label: 'Pass rate', value: 0.9 }]}
        .runs=${[{ id: 'one', label: 'One', status: 'done', metrics: { pass: 0.9 } }]}
      ></lr-agent-eval-dashboard>`);
      await waitUntil(() => notice(el) !== null, 'the notice');
      el.withoutChart = true;
      await waitUntil(() => notice(el) === null, 'the notice goes');
    });
  });

  it('goes from lr-eval-dataset together with the search field', async () => {
    defineLazyChildren('eval-dataset', { input: offline });
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraEvalDataset>(html`<lr-eval-dataset searchable></lr-eval-dataset>`);
      await waitUntil(() => notice(el) !== null, 'the notice');
      el.searchable = false;
      await waitUntil(() => notice(el) === null, 'the notice goes');
    });
  });

  for (const name of ['lr-docx-viewer', 'lr-pdf-viewer']) {
    it(`goes from ${name} together with the document`, async () => {
      const el = document.createElement(name) as HTMLElement & { src: string; updateComplete: Promise<unknown> };
      const never = new Promise<Response>(() => { /* The document stays in the loading state. */ });
      const { fetch } = window;
      window.fetch = () => never;
      try {
        el.src = 'https://example.test/file';
        document.body.append(el);
        await el.updateComplete;
        (el as unknown as { lazyParts: LazyPartFailures }).lazyParts.settle('text', false);
        await waitUntil(() => notice(el, 'error') !== null, 'the notice');
        el.src = '';
        await waitUntil(() => notice(el, 'error') === null, 'the notice goes');
      } finally {
        window.fetch = fetch;
        el.remove();
      }
    });
  }

  for (const name of ['lr-docx-viewer', 'lr-pdf-viewer']) for (const [kind, src] of [['refused', 'javascript:void 0'], ['broken', 'https://example.test/gone']] as const) {
    it(`gives way in ${name} to the error of a ${kind} address`, async () => {
      const el = document.createElement(name) as HTMLElement & { src: string; updateComplete: Promise<unknown> };
      const { fetch } = window;
      window.fetch = (input) => (String(input).endsWith('/gone') ? Promise.resolve(new Response('', { status: 404 })) : new Promise(() => {}));
      try {
        el.src = 'https://example.test/file';
        document.body.append(el);
        await el.updateComplete;
        (el as unknown as { lazyParts: LazyPartFailures }).lazyParts.settle('text', false);
        await waitUntil(() => notice(el, 'error') !== null, 'the notice');
        const missing = notice(el, 'error')!.textContent;
        const failed = oneEvent(el, 'lr-render-error');
        el.src = src;
        await failed;
        const errors = (): Array<string | null> => [...el.shadowRoot!.querySelectorAll('[part="error"]')].map((node) => node.textContent);
        await waitUntil(() => errors().length === 1 && errors()[0] !== missing, 'only the error of the document');
      } finally {
        window.fetch = fetch;
        el.remove();
      }
    });
  }

  it('goes from lr-docx-viewer when its code fails to load after the document went', async () => {
    let fail: ((error: Error) => void) | undefined;
    setDocxTextRuntimeLoaderForTest(() => new Promise((_resolve, reject) => { fail = reject; }));
    const { fetch } = window;
    window.fetch = () => Promise.resolve(new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), { status: 200 }));
    const el = document.createElement('lr-docx-viewer') as HTMLElement & { src: string; updateComplete: Promise<unknown> };
    try {
      el.src = 'https://example.test/file.docx';
      document.body.append(el);
      await waitUntil(() => fail !== undefined, 'the code is requested');
      el.src = '';
      await el.updateComplete;
      fail!(new Error('offline'));
      // wait-reason: an unwanted notice would come late, after the failed load.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(notice(el, 'error') === null).to.equal(true);
    } finally {
      window.fetch = fetch;
      setDocxTextRuntimeLoaderForTest();
      el.remove();
    }
  });

  it('goes from lr-eval-dataset together with the search field while other elements still load', async () => {
    defineLazyChildren('eval-dataset', { input: offline, chip: () => new Promise(() => {}), 'chip-group': () => new Promise(() => {}) });
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraEvalDataset>(html`<lr-eval-dataset searchable></lr-eval-dataset>`);
      await waitUntil(() => notice(el) !== null, 'the notice');
      el.searchable = false;
      el.examples = [{ id: 'one', input: 'X', tags: ['a'] }];
      await waitUntil(() => el.shadowRoot!.querySelector('lr-chip') !== null, 'the tags');
      await waitUntil(() => notice(el) === null, 'the notice goes');
    });
  });
});
