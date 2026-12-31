import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-data-view.js';
import '../components/lr-document-library.js';
import '../components/lr-prompt-input.js';
import '../components/lr-rag-answer.js';
import type { LyraDataView } from '../components/data/data-view/data-view.class.js';
import { defineLazyChildren } from './lazy-children.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

const offline = (): Promise<never> => Promise.reject(new Error('offline'));
const notice = (host: Element): string | undefined =>
  host.shadowRoot!.querySelector('[part="load-error"]')?.textContent?.trim();
let modelRequests = 0;
const MESSAGE = 'This component could not be loaded.';

// Its own file: a child registers once per page, and here every child must be missing at first.
// The hosts get no update of their own after the change under test.
describe('the notice of a missing inner element follows what is rendered', () => {
  before(() => {
    defineLazyChildren('document-library', { combobox: offline });
    defineLazyChildren('rag-answer', { empty: offline });
    defineLazyChildren('prompt-input', { 'model-select': () => { modelRequests += 1; return offline(); } });
    defineLazyChildren('data-view', { 'lite-chart': offline });
  });

  it('goes from an idle lr-rag-answer when anyone defines the element', async () => {
    await captureConsoleWarnings(async () => {
      const el = await fixture(html`<lr-rag-answer></lr-rag-answer>`);
      await waitUntil(() => notice(el) === MESSAGE, 'the notice');
      await import('../components/lr-empty.js');
      await waitUntil(() => notice(el) === undefined, 'the notice goes');
    });
  });

  it('shows for the tag filter of lr-document-library, and goes when anyone defines it', async () => {
    await captureConsoleWarnings(async () => {
      const el = await fixture(html`<lr-document-library .documents=${[{ id: 'one', name: 'Plan.txt', tags: ['ops'] }]}></lr-document-library>`);
      await waitUntil(() => notice(el) === MESSAGE, 'the notice');
      await import('../components/lr-combobox.js');
      await waitUntil(() => notice(el) === undefined, 'the notice goes');
    });
  });

  it('shows in lr-prompt-input only while its own controls are not replaced', async () => {
    await captureConsoleWarnings(async () => {
      const el = await fixture(html`<lr-prompt-input .modelCatalog=${['fast', 'accurate']}><button slot="controls">Model</button></lr-prompt-input>`);
      // wait-reason: an unwanted notice would come late, after the failed load.
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(notice(el)).to.equal(undefined);
      expect(modelRequests, 'the replaced controls need no code').to.equal(0);
      const own = el.querySelector('button')!;
      own.remove();
      await waitUntil(() => notice(el) === MESSAGE, 'the own controls show again and miss the element');
      el.append(own);
      await waitUntil(() => notice(el) === undefined, 'the notice goes with the replaced controls');
    });
  });

  it('shows in lr-data-view only while the chart is the view', async () => {
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraDataView>(html`<lr-data-view view="bar"
        .columns=${[{ id: 'region' }, { id: 'sales' }]} .rows=${[{ region: 'North', sales: 10 }]}></lr-data-view>`);
      await waitUntil(() => notice(el) === MESSAGE, 'the notice');
      el.view = 'table';
      await waitUntil(() => notice(el) === undefined, 'the notice goes with the chart');
      el.view = 'bar';
      await waitUntil(() => notice(el) === MESSAGE, 'the notice comes back with the chart');
    });
  });
});
