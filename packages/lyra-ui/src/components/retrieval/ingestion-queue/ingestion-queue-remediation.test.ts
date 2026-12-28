import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { nextFrame } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-ingestion-queue.js';
import type { IngestionQueueItem, IngestionQueueSource, LyraIngestionQueue } from '../../lr-ingestion-queue.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('fr', [
  'ingestionQueueLabel',
  'ingestionRetryWithContext',
  'retry',
  'ingestionStageQueued',
  'ingestionCancelWithContext',
  'cancel',
]);
it('admits a newly failed record with nonstring error before formatting its announcement', async () => {
  const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue></lr-ingestion-queue>`);
  (el as unknown as { items: unknown }).items = [{ id: 'a', document: { id: 'a', name: 'Document' }, stage: 'failed', error: 42 }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="failure-live"]')!.textContent!.trim()).to.equal('Failed');
  expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(1);
});

for (const error of [42, false, { message: 'Unsafe detail' }, ['Unsafe detail']]) {
  it(`renders and announces a localized fallback for malformed ${JSON.stringify(error)} failure text`, async () => {
    const malformed = { id: 'a', document: { id: 'doc', name: 'Document' }, stage: 'failed', error } as unknown as IngestionQueueItem;
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue
      lang="fr" .strings=${{ ingestionStageFailed: 'Échec' }} .items=${[malformed]}
    ></lr-ingestion-queue>`);
    const live = () => el.shadowRoot!.querySelector('[part="failure-live"]')!.textContent!.trim();
    expect(live()).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="item-error"]')?.textContent).to.equal('Échec');
    el.items = [{ ...malformed, stage: 'queued' }];
    await el.updateComplete;
    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
    const count = sink.children.length;
    el.items = [malformed, { id: 'b', document: { id: 'b', name: 'Other' }, stage: 'failed', error: 'Valid failure' }];
    await el.updateComplete;
    expect(live()).to.equal(new Intl.ListFormat('fr', { type: 'conjunction' }).format(['Échec', 'Valid failure']));
    expect(sink.children.length).to.equal(count + 1);
    expect(sink.lastElementChild!.textContent).to.equal(live());
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(2);
    el.items = [...el.items];
    await el.updateComplete;
    expect(live()).to.equal('');
    expect(sink.children.length).to.equal(count + 1);
  });
}

const queued = (id: string, name = `Doc ${id}`): IngestionQueueItem => ({ id, document: { id, name }, stage: 'failed', error: 'Boom' });

it('repaints virtualized rows when only the strings change', async () => {
  const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue
    virtualize-at="1" .items=${[queued('a'), queued('b')]}
  ></lr-ingestion-queue>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<unknown> };
  await list.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const retry = (): string => list.shadowRoot!.querySelector('[part="retry-button"] span')!.textContent!.trim();
  expect(retry()).to.equal('Retry');
  el.strings = { retry: 'Réessayer' };
  await el.updateComplete;
  await list.updateComplete;
  expect(retry()).to.equal('Réessayer');
});

it('names a blank-named document "Untitled source" in the row and its actions', async () => {
  const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .items=${[queued('a', '')]}></lr-ingestion-queue>`);
  expect(el.shadowRoot!.querySelector('[part="item-name"]')!.textContent!.trim()).to.equal('Untitled source');
  expect(el.shadowRoot!.querySelector('[part="retry-button"]')!.getAttribute('aria-label')).to.equal('Retry Untitled source');
  expect(el.shadowRoot!.querySelector('[part="cancel-button"]') === null).to.equal(true);
});

it('applies the maximum height to the plain list only', async () => {
  const items = Array.from({ length: 20 }, (_, index) => queued(`h${index}`));
  const heights: number[] = [];
  for (const virtualizeAt of [100, 3]) {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue virtualize-at=${virtualizeAt}
      style="--lr-ingestion-queue-max-height: 100px" .items=${items}></lr-ingestion-queue>`);
    const list = el.shadowRoot!.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>('[part="list"]')!;
    await list.updateComplete;
    heights.push(list.offsetHeight);
  }
  expect(heights[0]).to.equal(100);
  expect(heights[1]).to.be.greaterThan(300);
});

it('keeps the virtual list scroll and range events inside', async () => {
  const leaked: string[] = [];
  const onLeak = (event: Event): void => {
    leaked.push(event.type);
  };
  const names = ['lr-virtual-scroll', 'lr-visible-range-change'];
  for (const name of names) document.addEventListener(name, onLeak);
  try {
    const many = Array.from({ length: 20 }, (_, index) => queued(`m${index}`));
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue virtualize-at="3" .items=${many}></lr-ingestion-queue>`);
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<unknown>; scrollToIndex(index: number, options?: { align?: 'start'; behavior?: 'auto' }): void };
    await list.updateComplete;
    list.scrollToIndex(15, { align: 'start', behavior: 'auto' });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  } finally {
    for (const name of names) document.removeEventListener(name, onLeak);
  }
  expect(leaked).to.deep.equal([]);
});

describe('lr-ingestion-queue without-announcements', () => {
  const failed = (id: string, error: string) => ({ id, document: { id: `d-${id}`, name: 'Document' }, stage: 'failed' as const, error });
  const queued = (id: string) => ({ id, document: { id: `d-${id}`, name: 'Document' }, stage: 'queued' as const });

  it('keeps later and mount-time failures silent while the rows and mirror still update', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue without-announcements announce .items=${[failed('m', 'Hushed mount failure')]}></lr-ingestion-queue>`);
    expect(el.withoutAnnouncements).to.equal(true);
    el.items = [failed('m', 'Hushed mount failure'), failed('l', 'Hushed later failure')];
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.include('Hushed later failure');
    expect(el.shadowRoot!.querySelector('[part="failure-live"]')!.textContent).to.include('Hushed later failure');
    const control = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .items=${[queued('c')]}></lr-ingestion-queue>`);
    control.items = [failed('c', 'Control failure')];
    await control.updateComplete;
    await waitUntil(() => sinkTexts('assertive').includes('Control failure'), 'the control failure lands');
    expect(sinkTexts('assertive').filter((text) => text.includes('Hushed')).length).to.equal(0);
  });

  it('announces later failures while unset, and again once the flag is cleared', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .items=${[queued('u')]}></lr-ingestion-queue>`);
    expect([el.withoutAnnouncements, el.hasAttribute('without-announcements')]).to.deep.equal([false, false]);
    el.withoutAnnouncements = true;
    el.items = [failed('u', 'Quiet again')];
    await el.updateComplete;
    el.withoutAnnouncements = false;
    el.items = [failed('u', 'Quiet again'), failed('v', 'Loud again')];
    await el.updateComplete;
    await waitUntil(() => sinkTexts('assertive').includes('Loud again'), 'clearing the flag restores the announcement');
    expect(sinkTexts('assertive').includes('Quiet again')).to.equal(false);
  });
});

describe('lr-ingestion-queue row and focus boundaries', () => {
  const rows = (count: number) => Array.from({ length: count }, (_, index) => queued(`v${index}`));
  const focusedRow = (root: ShadowRoot | null | undefined) => root?.activeElement?.getAttribute('data-ingestion-item') ?? null;
  const single = (value: IngestionQueueItem): IngestionQueueSource => {
    const record = { key: value.id, order: 0, value };
    return { revision: 1, query: async () => ({ total: 1, rows: [record] }), lookup: async () => [record], locate: async () => 0 };
  };

  it('omits the meta wrapper when only embeddedChunkCount is set', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue
      .items=${[{ id: 'e', document: { id: 'e', name: 'Doc' }, stage: 'embedding', embeddedChunkCount: 3 }]}
    ></lr-ingestion-queue>`);
    expect(el.shadowRoot!.querySelector('[part="item-meta"]') === null).to.equal(true);
  });

  it('keeps keyboard focus on the same row action when the list crosses virtualize-at both ways', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue virtualize-at="2" .items=${rows(2)}></lr-ingestion-queue>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-ingestion-item="v0"][part="retry-button"]')!);
    el.items = rows(3);
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    await waitUntil(() => focusedRow(list.shadowRoot) === 'v0', 'focus follows the row into the virtual list');
    el.items = rows(2);
    await el.updateComplete;
    await waitUntil(() => focusedRow(el.shadowRoot) === 'v0', 'focus follows the row back into the plain list');
  });

  it('moves a focused row action to the provider retry when the source fails synchronously', async () => {
    let broken = false;
    const provider = single(queued('f'));
    const source = { ...provider, get revision() { if (broken) throw new Error('revision unavailable'); return 1; } } as IngestionQueueSource;
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .dataSource=${source}></lr-ingestion-queue>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="retry-button"]') !== null);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!);
    broken = true;
    el.requestUpdate();
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'source-retry', 'focus lands on the provider retry');
  });

  it('shows a nonstring source failure once a blank failed-stage override is replaced', async () => {
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue
      .dataSource=${single({ ...queued('n'), error: {} as string })} .strings=${{ ingestionStageFailed: '' }}
    ></lr-ingestion-queue>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="item"]') !== null);
    expect(el.shadowRoot!.querySelector('[part="item-error"]') === null).to.equal(true);
    el.strings = { ingestionStageFailed: 'Ingestion failed' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="item-error"]')?.textContent).to.equal('Ingestion failed');
  });

  it('fits its allocation and keeps the shared action transition, flattened under reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .items=${[queued('t')]}></lr-ingestion-queue>`);
      const host = getComputedStyle(el);
      expect([host.minInlineSize, host.maxInlineSize]).to.deep.equal(['0px', '100%']);
      const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
      expect(getComputedStyle(retry).transitionProperty).to.equal('background-color, color, border-color');
      await setReducedMotion('reduce');
      await nextFrame();
      const durations = getComputedStyle(retry).transitionDuration.split(',').map((value) => parseFloat(value));
      expect(durations.every((value) => value < 0.01)).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});
