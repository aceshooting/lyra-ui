import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-data-view.js';
import '../components/lr-document-library.js';
import '../components/lr-prompt-input.js';
import '../components/lr-rag-answer.js';
import type { LyraDocumentLibrary } from '../components/data/document-library/document-library.class.js';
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
    defineLazyChildren('document-library', { checkbox: offline });
    defineLazyChildren('rag-answer', { empty: offline });
    defineLazyChildren('prompt-input', { 'model-select': () => { modelRequests += 1; return offline(); } });
    defineLazyChildren('data-view', { 'lite-chart': offline });
  });

  it('shows for the checkboxes of lr-document-library without tags, and goes when anyone defines them', async () => {
    await captureConsoleWarnings(async () => {
      const el = await fixture(html`<lr-document-library .documents=${[{ id: 'one', name: 'Plan.txt' }]}></lr-document-library>`);
      await waitUntil(() => notice(el) === MESSAGE, 'the notice');
      await import('../components/lr-checkbox.js');
      await waitUntil(() => notice(el) === undefined, 'the notice goes');
    });
  });

  it('goes from an idle lr-rag-answer when anyone defines the element', async () => {
    await captureConsoleWarnings(async () => {
      const el = await fixture(html`<lr-rag-answer></lr-rag-answer>`);
      await waitUntil(() => notice(el) === MESSAGE, 'the notice');
      await import('../components/lr-empty.js');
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

  it('goes from lr-document-library together with a replaced table', async () => {
    defineLazyChildren('document-library', { 'file-icon': offline });
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
      el.cursorSource = {
        revision: 'r1',
        scope: 'documents',
        query: async ({ cursor }) => (cursor
          ? { rows: [], nextCursor: null }
          : { rows: [{ key: 'd1', value: { id: 'd1', name: 'Report.pdf', type: 'pdf', size: 1024, tags: [] } }], nextCursor: 'p2' }),
      };
      await waitUntil(() => notice(el) === MESSAGE, 'the notice');
      expect(await el.nextCursorPage()).to.equal(true);
      await waitUntil(() => notice(el) === undefined, 'the notice goes');
    });
  });

  it('does not show in lr-document-library for a table that was replaced while the code loaded', async () => {
    let fail: (() => void) | undefined;
    defineLazyChildren('document-library', { 'file-icon': () => new Promise((_resolve, reject) => { fail = () => { reject(new Error('offline')); }; }) });
    const rows = [{ key: 'd1', value: { id: 'd1', name: 'Report.pdf', type: 'pdf', size: 1024, tags: [] } }];
    const source = (revision: string, filled: boolean) => ({ revision, scope: 'documents', query: async () => ({ rows: filled ? rows : [], nextCursor: null }) });
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .cursorSource=${source('r1', true)}></lr-document-library>`);
      const kept = await fixture<LyraDocumentLibrary>(html`<lr-document-library .cursorSource=${source('r1', true)}></lr-document-library>`);
      await waitUntil(() => fail !== undefined, 'the icon is requested');
      const table = el.shadowRoot!.querySelector('[part="table"]')!;
      await waitUntil(() => table.shadowRoot!.querySelector('lr-file-icon') !== null, 'the row');
      el.cursorSource = source('r2', false);
      await waitUntil(() => !table.isConnected, 'another table');
      fail!();
      await waitUntil(() => notice(kept) === MESSAGE, 'the notice where the row still shows');
      // wait-reason: a wrong notice would come late, after the failed load.
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(notice(el)).to.equal(undefined);
    });
  });
});
