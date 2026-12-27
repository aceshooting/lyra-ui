import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-community-card.js';
import '../lr-entity-card.js';
import '../lr-ingestion-queue.js';
import '../lr-source-picker.js';
import type { LyraIngestionQueue } from '../lr-ingestion-queue.js';
import type { LyraSourcePicker } from '../lr-source-picker.js';
import { hoverUntilMatched, resetMouse } from '../../../test/wtr-mouse.js';

it('lr-source-picker colors a check box with tokens set on its part, over tokens of the host', async () => {
  const sources = [{ id: 'a', label: 'A' }, { id: 'folder', label: 'F', children: [{ id: 'b', label: 'B' }, { id: 'c', label: 'C' }] }];
  const wrapper = await fixture<HTMLElement>(html`<div>
    <style>
      .part-tokens { --lr-source-picker-mixed-bg: rgb(9, 9, 9); }
      .part-tokens::part(checkbox) { --lr-source-picker-mixed-bg: rgb(1, 2, 3); --lr-source-picker-checked-border-color: rgb(4, 5, 6); }
    </style>
    <lr-source-picker class="part-tokens" .sources=${sources} .selectedSourceIds=${['b']}></lr-source-picker>
  </div>`);
  const picker = wrapper.querySelector<LyraSourcePicker>('lr-source-picker')!;
  await picker.updateComplete;
  const style = getComputedStyle(picker.shadowRoot!.querySelector('[part="checkbox"][data-state="mixed"]')!);
  expect(style.backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(style.borderTopColor).to.equal('rgb(4, 5, 6)');
});

it('lr-ingestion-queue colors a hovered action with tokens set on its part', async () => {
  const items = [{ id: 'a', stage: 'failed' as const, document: { id: 'a', name: 'A' } }];
  const wrapper = await fixture<HTMLElement>(html`<div>
    <style>.part-tokens::part(retry-button) { --lr-ingestion-queue-action-hover-color: rgb(1, 2, 3); transition: none; }</style>
    <lr-ingestion-queue class="part-tokens" .items=${items}></lr-ingestion-queue>
  </div>`);
  const queue = wrapper.querySelector<LyraIngestionQueue>('lr-ingestion-queue')!;
  await queue.updateComplete;
  const button = queue.shadowRoot!.querySelector<HTMLElement>('[part="retry-button"]')!;
  try {
    await hoverUntilMatched(button, 'the retry button is hovered');
    expect(getComputedStyle(button).color).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

for (const name of ['entity', 'community'] as const) {
  it(`lr-${name}-card takes its fill and compact spacing from tokens set on its base`, async () => {
    const wrapper = await fixture<HTMLElement>(`<div><style>.part-tokens::part(base) {
      --lr-${name}-card-bg: rgb(1, 2, 3); --lr-${name}-card-compact-padding: 13px; --lr-${name}-card-compact-gap: 17px;
    }</style><lr-${name}-card class="part-tokens" size="s"></lr-${name}-card></div>`);
    const card = wrapper.querySelector<LyraIngestionQueue>('.part-tokens')!;
    const data = { id: 'a', name: 'A', title: 'A', label: 'A', type: 'person' };
    Object.assign(card, name === 'entity' ? { entity: data } : { community: data });
    await card.updateComplete;
    const style = getComputedStyle(card.shadowRoot!.querySelector('[part~="base"]')!);
    expect([style.backgroundColor, style.paddingTop, style.rowGap]).to.deep.equal(['rgb(1, 2, 3)', '13px', '17px']);
  });
}

it('lr-source-picker colors its select-all check box with tokens set on that part', async () => {
  const sources = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const wrapper = await fixture<HTMLElement>(html`<div>
    <style>.part-tokens::part(select-all-control) { --lr-source-picker-mixed-bg: rgb(1, 2, 3); --lr-source-picker-checked-border-color: rgb(4, 5, 6); }</style>
    <lr-source-picker class="part-tokens" .sources=${sources} .selectedSourceIds=${['b']}></lr-source-picker>
  </div>`);
  const picker = wrapper.querySelector<LyraSourcePicker>('lr-source-picker')!;
  await picker.updateComplete;
  const all = picker.shadowRoot!.querySelector<LyraSourcePicker>('[part="select-all-control"]')!;
  await all.updateComplete;
  const style = getComputedStyle(all.shadowRoot!.querySelector('[part~="box"]')!);
  expect([style.backgroundColor, style.borderTopColor]).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
});

for (const virtual of [false, true]) {
  it(`lr-ingestion-queue colors a hovered cancel button with tokens set on its part${virtual ? ', in a windowed list' : ''}`, async () => {
    const items = [{ id: 'a', stage: 'extracting' as const, document: { id: 'a', name: 'A' } }];
    const wrapper = await fixture<HTMLElement>(html`<div style="block-size: 300px">
      <style>.part-tokens::part(cancel-button) { --lr-ingestion-queue-cancel-hover-color: rgb(1, 2, 3); transition: none; }</style>
      <lr-ingestion-queue class="part-tokens" .virtualizeAt=${virtual ? 0 : 100} .items=${items}></lr-ingestion-queue>
    </div>`);
    const queue = wrapper.querySelector<LyraIngestionQueue>('lr-ingestion-queue')!;
    const list = (): Element | null => queue.shadowRoot!.querySelector('lr-virtual-list');
    const find = (): HTMLElement | null | undefined =>
      (virtual ? list()?.shadowRoot : queue.shadowRoot)?.querySelector<HTMLElement>('[part="cancel-button"]');
    await waitUntil(() => find(), 'the cancel button', { timeout: 5000 });
    expect(list() !== null).to.equal(virtual);
    try {
      await hoverUntilMatched(find()!, 'the cancel button is hovered');
      expect(getComputedStyle(find()!).color).to.equal('rgb(1, 2, 3)');
    } finally {
      await resetMouse();
    }
  });
}
