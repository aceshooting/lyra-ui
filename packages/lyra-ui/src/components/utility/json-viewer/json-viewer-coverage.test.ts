import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-json-viewer.js';
import type { LyraJsonViewer } from '../../lr-json-viewer.js';
import {
  flattenJsonRowsIfLarge,
  patchJsonFlatProjection,
  type JsonFlattenDeps,
  type JsonSnapshotValue,
} from './json-legacy-rows.js';

it('bounds traversal of shared acyclic branches independently from snapshot admission', async () => {
  const shared = Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`leaf-${index}`, 'needle']));
  const data = Object.fromEntries(Array.from({ length: 60 }, (_, index) => [`branch-${index}`, shared]));
  const viewer = await fixture<LyraJsonViewer>(html`<lr-json-viewer .data=${data} expand-depth="0"></lr-json-viewer>`);
  let exact: boolean | undefined;
  viewer.addEventListener('lr-search-change', (event) => { exact = event.detail.matchCountExact; });
  expect(await viewer.runSearch('absent')).to.equal(0);
  expect(exact).to.equal(false);
  expect(viewer.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(1);
  viewer.expandDepth = 2;
  await viewer.updateComplete;
  const rows = viewer.shadowRoot!.querySelectorAll('[part="row"]');
  expect(rows.length).to.be.greaterThan(4900);
  // Each expanded object also owns a closing-bracket row, so rendered row count can exceed the
  // 5,000 visited-node budget while remaining bounded by the number of expanded containers.
  expect(rows.length).to.be.at.most(5100);
  expect(viewer.shadowRoot!.textContent).to.contain('needle');
  expect(viewer.shadowRoot!.textContent).not.to.contain('Circular');
  viewer.data = { safe: 'replacement' };
  await viewer.updateComplete;
  expect(await viewer.runSearch('replacement')).to.equal(1);
  expect(exact).to.equal(true);
  expect(viewer.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
});

it('surfaces depth and incremental-patch truncation in virtualized legacy trees and guards patchJsonFlatProjection preconditions', async () => {
  const toggleByKey = async (viewer: LyraJsonViewer, keyName: string): Promise<void> => {
    const root: ParentNode = viewer.shadowRoot!;
    await waitUntil(() => [...root.querySelectorAll<HTMLElement>('[part="row"]')].some(
      (row) => row.querySelector('[part="key"]')?.textContent?.trim() === keyName && row.querySelector('[part="toggle"]') !== null,
    ), `row "${keyName}" not found`);
    const row = [...root.querySelectorAll<HTMLElement>('[part="row"]')].find(
      (candidate) => candidate.querySelector('[part="key"]')?.textContent?.trim() === keyName,
    )!;
    row.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
    await viewer.updateComplete;
  };

  // 1. Non-empty container reaching maxDepth (100) inside an untruncated snapshot sets truncated=true (L217).
  const shared = { inner: 1 };
  let deep: unknown = shared;
  for (let depth = 0; depth < 99; depth += 1) deep = [deep];
  const deepViewer = await fixture<LyraJsonViewer>(html`<lr-json-viewer
    max-height="240px"
    .data=${{ near: shared, deep, filler: Array.from({ length: 220 }, (_, i) => i) }}
  ></lr-json-viewer>`);
  await deepViewer.updateComplete;
  expect(deepViewer.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);

  // 2. Collapsing a node on an already-truncated flat projection re-flattens instead of patching away truncation (L309).
  const shared60 = Array.from({ length: 60 }, (_, i) => i);
  const first = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`f${i}`, i]));
  const truncViewer = await fixture<LyraJsonViewer>(html`<lr-json-viewer
    max-height="240px"
    max-nodes="320"
    .data=${{ first, branches: [shared60, shared60, shared60, shared60, shared60, shared60] }}
  ></lr-json-viewer>`);
  await truncViewer.updateComplete;
  expect(truncViewer.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
  await toggleByKey(truncViewer, 'first');
  expect(truncViewer.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);

  // 3. Expanding a container whose direct entries exceed remaining budget falls back to full flatten and shows limit (L345).
  const shared90 = Array.from({ length: 90 }, (_, i) => i);
  const entryOverflowViewer = await fixture<LyraJsonViewer>(html`<lr-json-viewer
    max-height="240px"
    expand-depth="2"
    max-nodes="350"
    .data=${{ wrap: { big: shared90 }, a: shared90, b: shared90, c: shared90 }}
  ></lr-json-viewer>`);
  await entryOverflowViewer.updateComplete;
  expect(entryOverflowViewer.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  await toggleByKey(entryOverflowViewer, 'big');
  expect(entryOverflowViewer.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);

  // 4. Expanding a container whose direct entries fit budget but remembered nested children overflow falls back and shows limit (L362).
  const shared45 = Array.from({ length: 45 }, (_, i) => i);
  const nestedOverflowViewer = await fixture<LyraJsonViewer>(html`<lr-json-viewer
    max-height="240px"
    expand-depth="2"
    max-nodes="360"
    .data=${{ wrap: { big: { p: shared45, q: shared45 } }, a: shared60, b: shared60, c: shared60, d: shared60, e: shared60 }}
  ></lr-json-viewer>`);
  await nestedOverflowViewer.updateComplete;
  expect(nestedOverflowViewer.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  await toggleByKey(nestedOverflowViewer, 'a');
  await toggleByKey(nestedOverflowViewer, 'big');
  await toggleByKey(nestedOverflowViewer, 'q');
  await toggleByKey(nestedOverflowViewer, 'p');
  await toggleByKey(nestedOverflowViewer, 'big');
  await toggleByKey(nestedOverflowViewer, 'a');
  expect(nestedOverflowViewer.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  await toggleByKey(nestedOverflowViewer, 'big');
  expect(nestedOverflowViewer.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);

  // 5. Direct patchJsonFlatProjection preconditions: missing path (L311), non-container/non-toggleable/same-state (L313-315), missing close row (L330).
  const deps: JsonFlattenDeps = {
    maxNodes: 1000,
    maxDepth: 20,
    dataSnapshotTruncated: false,
    isExpanded: (_pathKey, depth) => depth < 2,
    valueType: (value) => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value as 'object' | 'string' | 'number' | 'boolean' | 'undefined'),
    hasEntries: (value) => (Array.isArray(value) ? value.length > 0 : Boolean(value && typeof value === 'object' && Object.keys(value).length > 0)),
    containerSize: (value) => (Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.keys(value).length : 0),
    entriesOf: (value, limit) => {
      const raw: [string | number, JsonSnapshotValue][] = Array.isArray(value)
        ? value.map((item, idx) => [idx, item])
        : value && typeof value === 'object'
        ? Object.entries(value as Record<string, JsonSnapshotValue>)
        : [];
      return { entries: raw.slice(0, limit), truncated: raw.length > limit, total: raw.length, exact: true };
    },
  };
  const proj = flattenJsonRowsIfLarge(
    { scalar: 1, empty: {}, branch: { a: 1 }, list: Array.from({ length: 210 }, (_, i) => i) },
    deps,
  )!;
  expect(proj !== null).to.equal(true);
  expect(patchJsonFlatProjection(proj, '["scalar"]', true, deps)).to.equal(undefined);
  expect(patchJsonFlatProjection(proj, '["empty"]', true, deps)).to.equal(undefined);
  expect(patchJsonFlatProjection(proj, '["branch"]', true, deps)).to.equal(undefined);
  const brokenClose = { ...proj, rows: proj.rows.filter((row) => row.key !== '["branch"]:close') };
  expect(patchJsonFlatProjection(brokenClose, '["branch"]', false, deps)).to.equal(undefined);
});
