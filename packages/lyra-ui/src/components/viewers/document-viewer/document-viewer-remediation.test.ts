import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-viewer.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import { clearDocumentRenderers } from './registry.js';

afterEach(() => {
  clearDocumentRenderers();
});

interface PendingSearchTarget extends HTMLElement {
  search(query: string): Promise<number>;
  searchNext(): Promise<boolean>;
}

if (!customElements.get('x-dv-pending-search')) {
  customElements.define('x-dv-pending-search', class extends HTMLElement {
    async search(): Promise<number> { return 3; }
    async searchNext(): Promise<boolean> { return true; }
    async searchPrevious(): Promise<boolean> { return true; }
    clearSearch(): void {}
  });
}

if (!customElements.get('x-dv-anchor-target')) {
  customElements.define('x-dv-anchor-target', class extends HTMLElement {
    async scrollToAnchor(): Promise<boolean> { return true; }
  });
}

function searchableRegistry() {
  return new Map([
    ['text/x-searchable', {
      capabilities: { search: true },
      render: () => html`<x-dv-pending-search></x-dv-pending-search>`,
    }],
  ]);
}

it('keeps the local snapshot when the same data source is assigned again', async () => {
  const file = new File(['%PDF-1.7'], 'same.bin', { type: 'application/octet-stream' });
  const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline .data=${file}></lr-document-viewer>`);
  const snapshot = el.data;
  const preview = el.shadowRoot!.querySelector('lr-document-preview')!;
  const previewData = preview.data;
  el.data = file;
  await el.updateComplete;
  expect([el.data === snapshot, preview.data === previewData]).to.deep.equal([true, true]);
  el.data = new File(['other'], 'other.bin');
  await el.updateComplete;
  expect(el.data === snapshot).to.equal(false);
});

it('resolves an in-flight search as no matches once the document is replaced or closed', async () => {
  const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer open name="a.txt"
    mime-type="text/x-searchable" src="https://example.test/a.txt" .registry=${searchableRegistry()}></lr-document-viewer>`);
  await el.updateComplete;
  const target = el.shadowRoot!.querySelector<PendingSearchTarget>('x-dv-pending-search')!;
  let finish!: (count: number) => void;
  let begin!: () => void;
  let started = new Promise<void>((resolve) => { begin = resolve; });
  target.search = () => new Promise<number>((resolve) => { finish = resolve; begin(); });
  const pending = el.search('needle');
  await started;
  el.src = 'https://example.test/b.txt';
  await el.updateComplete;
  finish(5);
  expect(await pending).to.equal(0);

  const next = el.shadowRoot!.querySelector<PendingSearchTarget>('x-dv-pending-search')!;
  let step!: (moved: boolean) => void;
  started = new Promise<void>((resolve) => { begin = resolve; });
  next.searchNext = () => new Promise<boolean>((resolve) => { step = resolve; begin(); });
  const moving = el.searchNext();
  await started;
  el.open = false;
  await el.updateComplete;
  step(true);
  expect(await moving).to.equal(false);
});

it('resolves an in-flight searchNext/searchPrevious as false if clearSearch runs before or during the step', async () => {
  const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer open name="a.txt"
    mime-type="text/x-searchable" src="https://example.test/a.txt" .registry=${searchableRegistry()}></lr-document-viewer>`);
  await el.updateComplete;
  const target = el.shadowRoot!.querySelector<PendingSearchTarget>('x-dv-pending-search')!;
  let stepCalls = 0;
  let finishStep!: (moved: boolean) => void;
  target.searchNext = () => {
    stepCalls++;
    return new Promise<boolean>((resolve) => { finishStep = resolve; });
  };
  el.name = 'a2.txt';
  const beforeAwait = el.searchNext();
  el.clearSearch();
  expect(await beforeAwait).to.equal(false);
  expect(stepCalls).to.equal(0);

  const duringAwait = el.searchNext();
  await waitUntil(() => stepCalls === 1);
  el.clearSearch();
  finishStep(true);
  expect(await duringAwait).to.equal(false);
});

it('does not report an anchor result from a detached viewer', async () => {
  const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer open name="a.txt"
    mime-type="text/x-searchable" src="https://example.test/a.txt" .registry=${searchableRegistry()}></lr-document-viewer>`);
  await el.updateComplete;
  let results = 0;
  el.addEventListener('lr-anchor-result', () => { results++; });
  const pending = el.scrollToAnchor('missing');
  el.remove();
  expect([await pending, results]).to.deep.equal([false, 0]);
});

it('waits for a lazy renderer before delegating an imperative anchor jump', async () => {
  let finishLoad!: () => void;
  const loaded = new Promise<void>((resolve) => { finishLoad = resolve; });
  const registry = new Map([
    ['text/x-lazy-anchor', {
      capabilities: { anchors: ['region' as const] },
      load: () => loaded.then(() => ({ render: () => html`<x-dv-anchor-target></x-dv-anchor-target>` })),
    }],
  ]);
  const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer open name="a.bin"
    mime-type="text/x-lazy-anchor" src="https://example.test/a.bin" .registry=${registry}></lr-document-viewer>`);
  let results = 0;
  el.addEventListener('lr-anchor-result', () => { results++; });
  const pending = el.scrollToAnchor('h1');
  finishLoad();
  expect([await pending, results]).to.deep.equal([true, 0]);
});

it('styles the error state, aligns the inline download link and normalizes a blank file name', async () => {
  const registry = new Map([
    ['text/x-broken', { render: () => { throw new Error('renderer failed'); } }],
  ]);
  const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline name="   "
    mime-type="text/x-broken" src="https://example.test/a.bin" .registry=${registry}></lr-document-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  expect(getComputedStyle(error).textAlign).to.equal('center');
  expect(el.shadowRoot!.querySelector('section')!.getAttribute('aria-label')).to.equal('Document viewer');
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const link = el.shadowRoot!.querySelector<HTMLElement>('[part="download-link"]')!;
  const inset = link.getBoundingClientRect().left - body.getBoundingClientRect().left;
  expect(inset).to.be.closeTo(parseFloat(getComputedStyle(body).paddingInlineStart), 1);
});
