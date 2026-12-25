import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-ingestion-queue.js';
import type { LyraIngestionQueue, IngestionQueueItem, IngestionQueueSource } from './ingestion-queue.class.js';

const queued = (id: string): IngestionQueueItem => ({ id, document: { id: `doc-${id}`, name: `Document ${id}` }, stage: 'failed' });
const rowsOf = (count: number): IngestionQueueItem[] => Array.from({ length: count }, (_, index) => queued(`r${index}`));
const focusedItem = (): string | null | undefined => deepActiveElementIn(document)?.getAttribute('data-ingestion-item');

function providing(record: { key: string; value: unknown }): IngestionQueueSource {
  return {
    revision: 1,
    query: async () => ({ total: 1, rows: [{ ...record, order: 0 }] }),
    lookup: async () => [],
    locate: async () => null,
  } as unknown as IngestionQueueSource;
}

describe('lr-ingestion-queue boundaries', () => {
  const valid = { id: 'a', document: { id: 'doc', name: 'Document' }, stage: 'parsing' };
  const malformed: ReadonlyArray<readonly [string, { key: string; value: unknown }]> = [
    ['a document that is not a record', { key: 'a', value: { ...valid, document: 5 } }],
    ['a blank document id', { key: 'a', value: { ...valid, document: { id: ' ', name: 'Document' } } }],
    ['an id that differs from its key', { key: 'b', value: valid }],
    ['a progress that is not a number', { key: 'a', value: { ...valid, progress: '50%' } }],
  ];
  for (const [name, record] of malformed) {
    it(`reports a provider row with ${name} as a failed page without showing it`, async () => {
      const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .dataSource=${providing(record)}></lr-ingestion-queue>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="source-retry"]') !== null, 'the failure offers a retry');
      expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(0);
    });
  }

  it('shows a valid provider row with numeric progress', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue
      .dataSource=${providing({ key: 'a', value: { ...valid, progress: 0.5 } })}></lr-ingestion-queue>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="item"]') !== null);
    expect(el.shadowRoot!.querySelector('[part="item-name"]')!.textContent).to.equal('Document');
  });

  it('adopts the provider a revision read switched to', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue></lr-ingestion-queue>`);
    const replacement = providing({ key: 'a', value: { ...valid, document: { id: 'doc', name: 'Replacement' } } });
    let queries = 0;
    const first = { ...providing({ key: 'a', value: valid }), query: async () => { queries++; return { total: 0, rows: [] }; } };
    Object.defineProperty(first, 'revision', { enumerable: true, get() { el.dataSource = replacement; return 1; } });
    el.dataSource = first;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="item-name"]')?.textContent === 'Replacement');
    expect(queries).to.equal(0);
  });

  it('renders nothing while every read of its rows replaces them, and recovers', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue></lr-ingestion-queue>`);
    let replacements = 50;
    const unstable = (): IngestionQueueItem[] => [new Proxy(queued('loop'), {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'document' && replacements > 0) { replacements--; el.items = unstable(); }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    })];
    el.items = unstable();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(0);
    replacements = 0;
    el.items = [queued('stable')];
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('[part="item-name"]')].map(name => name.textContent)).to.deep.equal(['Document stable']);
  });

  it('paints a custom stage badge with its own variant', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue></lr-ingestion-queue>`);
    Object.assign(el, { items: [{ ...queued('c'), stage: 'custom', customStage: { id: 'review', label: 'In review', variant: 'warning' } }] });
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector('[part="item-stage"]')!;
    expect([badge.textContent?.trim(), badge.getAttribute('variant')]).to.deep.equal(['In review', 'warning']);
  });

  it('keeps focus in the queue when its focused row is not rendered by the virtual list yet', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue style="block-size:240px" virtualize-at="100" .items=${rowsOf(60)}></lr-ingestion-queue>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-ingestion-item="r55"][part="retry-button"]')!);
    el.virtualizeAt = 10;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.activeElement !== null
      && focusedItem() !== undefined, 'a rendered row action takes focus');
    expect(focusedItem()).to.match(/^r\d+$/);
  });

  it('does not reclaim focus for a queue removed while its virtual rows appear', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue style="block-size:240px" virtualize-at="100" .items=${rowsOf(60)}></lr-ingestion-queue>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-ingestion-item="r55"][part="retry-button"]')!);
    el.virtualizeAt = 10;
    await el.updateComplete;
    el.remove();
    for (let frame = 0; frame < 6; frame++) await nextFrame();
    expect(document.activeElement === document.body).to.equal(true);
  });
});

it('shows the empty state for items that are not a list', async () => {
  const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .items=${rowsOf(2)}></lr-ingestion-queue>`);
  expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(2);
  for (const items of [null, 'r0', { length: 2, 0: queued('r0') }]) {
    (el as unknown as { items: unknown }).items = items;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="empty"]') === null).to.equal(false);
  }
});
