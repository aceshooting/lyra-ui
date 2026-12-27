import { elementUpdated, expect, fixture, oneEvent } from '@open-wc/testing';
import { html } from 'lit';
import '../lr-document-library.js';
import '../lr-flame-graph.js';
import '../lr-log-viewer.js';
import type { LyraDocumentLibrary } from './document-library/document-library.class.js';
import type { LyraFlameGraph } from './flame-graph/flame-graph.class.js';
import type { LyraLogViewer } from './log-viewer/log-viewer.class.js';

const documents = [
  { id: 'a', name: 'Alpha report', type: 'pdf' },
  { id: 'b', name: 'Beta notes', type: 'pdf' },
];
const profile = {
  id: 'root',
  name: 'main',
  value: 10,
  children: [
    { id: 'db', name: 'readDatabase', value: 6 },
    { id: 'ui', name: 'paint', value: 4 },
  ],
};

const libraryNames = (el: LyraDocumentLibrary): string => {
  const table = el.shadowRoot!.querySelector('lr-table')!;
  return [...table.shadowRoot!.querySelectorAll('tbody tr')].map((row) => row.textContent ?? '').join('|');
};
const matchSummary = (el: LyraFlameGraph): boolean => el.shadowRoot!.querySelector('[part="match-summary"]') !== null;

it('filters the document library by query', async () => {
  const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library query="beta" .documents=${documents}></lr-document-library>`);
  await elementUpdated(el);
  expect(libraryNames(el)).to.contain('Beta notes').and.not.contain('Alpha report');
  el.query = 'alpha';
  await elementUpdated(el);
  await el.shadowRoot!.querySelector('lr-table')!.updateComplete;
  expect(libraryNames(el)).to.contain('Alpha report').and.not.contain('Beta notes');
});

it('highlights flame graph frames by query', async () => {
  const el = await fixture<LyraFlameGraph>(html`<lr-flame-graph query="database" .data=${profile}></lr-flame-graph>`);
  await elementUpdated(el);
  expect(matchSummary(el)).to.equal(true);
  el.query = '';
  await elementUpdated(el);
  expect(matchSummary(el)).to.equal(false);
});

it('filters the log by query and reports it in lr-filter-change next to the deprecated search', async () => {
  const el = await fixture<LyraLogViewer>(html`<lr-log-viewer query="timeout"></lr-log-viewer>`);
  el.append([
    { level: 'info', message: 'Job started' },
    { level: 'error', message: 'Timeout contacting upstream' },
  ]);
  await elementUpdated(el);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  expect(input.value).to.equal('timeout');
  const changed = oneEvent(el, 'lr-filter-change');
  input.value = 'job';
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  const { detail } = await changed;
  expect(detail.query).to.equal('job');
  expect(detail.search).to.equal('job');
  expect(detail.matchCount).to.equal(1);
  expect(el.query).to.equal('job');
});
