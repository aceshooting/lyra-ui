import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraJsonViewer } from './json-viewer.class.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import {
  createInspectionSource,
  describeInspectionSourceScaleContract,
  waitForInspectionSourceRow,
  type InspectionMountOptions,
} from '../../../../test/contracts/viewer-scale-contracts.js';
import '../../lr-json-viewer.js';

const strings = {
  jsonValue: 'JSON value',
  loading: 'Loading',
  treeSourceError: 'Unable to load tree data.',
  treeSourceSummary: '{visible} visible of {total} nodes.',
  noData: 'No data',
  retry: 'Retry',
  expand: 'Expand',
  collapse: 'Collapse',
  sourceSearchUnavailable: 'Search unavailable',
};

const source = (count = 1_000_000) => createInspectionSource(count, 'indexed');
const ready = (el: LyraJsonViewer) => waitForInspectionSourceRow(el);

function mount(opts: InspectionMountOptions = {}): Promise<LyraJsonViewer> {
  const el = document.createElement('lr-json-viewer') as LyraJsonViewer;
  if (opts.copyable) el.copyable = true;
  if (opts.maxHeight !== undefined) el.setAttribute('max-height', opts.maxHeight);
  if (opts.maxNodes !== undefined) el.setAttribute('max-nodes', String(opts.maxNodes));
  if (opts.lang !== undefined) el.setAttribute('lang', opts.lang);
  if (opts.strings !== undefined) el.strings = opts.strings;
  if (opts.legacy === 'old') el.data = { legacy: 'old' };
  else if (opts.legacy === 'restored') el.data = { restored: true };
  else if (opts.legacy === 'legacy') el.data = { legacy: true };
  if (opts.treeSource !== undefined) el.treeSource = opts.treeSource;
  return fixture<LyraJsonViewer>(html`${el}`);
}

describeInspectionSourceScaleContract<LyraJsonViewer>({
  tag: 'lr-json-viewer',
  label: 'JSON',
  sourceMode: 'indexed',
  maxHeightVar: '--lr-json-viewer-max-height',
  strings,
  mount,
  mountInMaxHeightWrapper: async (provider) => {
    const wrapper = await fixture<HTMLElement>(
      html`<div style="--lr-json-viewer-max-height: 200px"><lr-json-viewer .strings=${strings} .treeSource=${provider}></lr-json-viewer></div>`,
    );
    return { wrapper, el: wrapper.querySelector('lr-json-viewer') as LyraJsonViewer };
  },
  search: (el, query) => el.runSearch(query),
  initialSearchActiveIndex: -1,
  supersededRevealKey: 'k0',
  holdAfterInitialSearch: false,
  setLegacyCurrent: (el) => { el.data = { legacy: 'current' }; },
  copyOverflow: { payload: 'x'.repeat(25 * 1024 * 1024 + 1) },
  millionthRow: {
    mount: async (provider) => {
      let traversals = 0;
      const data = new Proxy({}, { ownKeys() { traversals++; throw new Error('Legacy traversal'); } });
      const el = await fixture<LyraJsonViewer>(
        html`<lr-json-viewer style="width:320px" max-height="240px" .strings=${strings} .data=${data} .treeSource=${provider}></lr-json-viewer>`,
      );
      return {
        el,
        assertNoLegacyTraversal: () => { expect(traversals).to.equal(0); },
        cleanup: () => {},
      };
    },
    measureRetained: (el) =>
      (el as unknown as { hierarchy: { window: { local: Map<number, unknown> } } }).hierarchy.window.local.size,
    extraMeasurementFields: (counters) => ({ keys: counters.keys }),
    assertCounters: (counters) => {
      expect(counters.values).to.be.lessThan(1000);
    },
  },
});

it('searches a newly assigned source immediately and reveals its retained hit', async () => {
  const { provider } = source(3);
  const queries: string[] = [];
  provider.search = async (request) => {
    queries.push(request.query);
    return { hits: [{ key: 'k2' }], total: 1, exhaustive: true };
  };
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer></lr-json-viewer>`);
  el.treeSource = provider;
  expect(await el.runSearch('two')).to.equal(1);
  expect(queries).to.deep.equal(['two']);
  expect(await el.searchNext()).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-source-key="k2"]')?.textContent).to.include('Value 2');
});

it('reports unavailable and partial search honestly and rejects oversized source queries', async () => {
  const { provider } = source(10);
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer .strings=${strings} .treeSource=${provider}></lr-json-viewer>`);
  await ready(el);
  let detail: { matchCountExact: boolean } | undefined;
  el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
  expect(await el.runSearch('missing')).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="search-status"]')?.textContent).to.include('Search unavailable');
  expect(detail?.matchCountExact).to.equal(false);
  provider.search = async () => ({ hits: [{ key: 'k9' }], total: null, exhaustive: false });
  expect(await el.runSearch('partial')).to.equal(1);
  expect(detail?.matchCountExact).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="search-status"]') !== null).to.equal(true);
  expect(await el.runSearch('x'.repeat(4097))).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part~="source-error"]') !== null).to.equal(true);
});

it('retires a pending legacy scroll when its search listener installs a provider', async () => {
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer max-height="40px"
    .data=${Array.from({ length: 40 }, (_, i) => `value-${i}`)}></lr-json-viewer>`);
  const previousBody = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await el.runSearch('value-39');
  const { provider } = source(3);
  el.addEventListener('lr-search-change', () => { el.treeSource = provider; }, { once: true });
  await el.searchNext();
  await ready(el);
  expect(previousBody.isConnected).to.equal(false);
  expect(previousBody.style.scrollBehavior).to.equal('');
  expect(previousBody.scrollTop).to.equal(0);
});

it('keeps the provider tree across a same-task DOM move and reprojects after a real disconnect', async () => {
  const { provider, counters } = source(3);
  const host = await fixture<HTMLDivElement>(html`<div><lr-json-viewer .strings=${strings} .treeSource=${provider}></lr-json-viewer><p></p></div>`);
  const el = host.querySelector<LyraJsonViewer>('lr-json-viewer')!;
  await ready(el);
  const projects = counters.projects;
  const moves: Array<() => void> = [() => { el.remove(); host.append(el); }];
  const moveBefore = (host as unknown as { moveBefore?: (node: Node, child: Node | null) => void }).moveBefore;
  if (typeof moveBefore === 'function') moves.push(() => moveBefore.call(host, el, host.firstChild));
  for (const move of moves) {
    move();
    await el.updateComplete;
    for (let frame = 0; frame < 3; frame++) await nextFrame();
    expect(counters.projects, 'a same-task move does not reproject').to.equal(projects);
    expect(el.shadowRoot!.querySelector('[data-source-key="k0"]') !== null, 'the loaded rows stay rendered').to.equal(true);
  }
  el.remove();
  await new Promise<void>((resolve) => setTimeout(resolve));
  host.append(el);
  await waitUntil(() => counters.projects > projects, 'a real disconnect reprojects on reconnect');
  await ready(el);
});

it('uses mirrored arrows for a source row copy action and leaves modified arrows to the application', async () => {
  const { provider } = source(1);
  provider.copy = async () => 'Value 0';
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer dir="rtl" copyable .treeSource=${provider}></lr-json-viewer>`);
  await ready(el);
  const target = el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="k0"]')!;
  const button = target.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
  await focusByKeyboard(target);
  await sendKeys({ press: 'Shift+ArrowLeft' });
  expect(el.shadowRoot!.activeElement === target).to.equal(true);
  await sendKeys({ press: 'ArrowLeft' });
  expect(el.shadowRoot!.activeElement === button).to.equal(true);
  await sendKeys({ press: 'ArrowRight' });
  expect(el.shadowRoot!.activeElement === target).to.equal(true);
});

it('drops an immediate provider search superseded by a replacement before the first projection', async () => {
  const previous = source(1).provider;
  const replacement = source(1).provider;
  let previousSearches = 0;
  previous.search = async () => {
    previousSearches++;
    return { hits: [], total: 0, exhaustive: true };
  };
  replacement.search = async () => ({ hits: [{ key: 'k0' }], total: 1, exhaustive: true });
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer></lr-json-viewer>`);
  el.treeSource = previous;
  const retired = el.runSearch('before');
  el.treeSource = replacement;
  const current = el.runSearch('after');
  expect(await retired).to.equal(0);
  expect(await current).to.equal(1);
  expect(previousSearches).to.equal(0);
  expect(el.query).to.equal('after');
});

it('replays a reveal requested before the first source render and scrolls its row into view', async () => {
  expectDevWarning('virtual-list-scroll-scaling');
  const { provider } = source();
  const el = document.createElement('lr-json-viewer') as LyraJsonViewer;
  el.strings = strings;
  el.maxHeight = '240px';
  el.treeSource = provider;
  document.body.append(el);
  try {
    expect(await el.revealSourceKey('k999999')).to.equal(true);
    const target = el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="k999999"]')!;
    const view = el.shadowRoot!.querySelector('lr-virtual-list')!.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    expect(box.height).to.be.greaterThan(0);
    expect(box.top).to.be.at.least(view.top - 1);
    expect(box.bottom).to.be.at.most(view.bottom + 1);
  } finally {
    el.remove();
  }
});
