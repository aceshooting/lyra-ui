import { expect, fixture, html } from '@open-wc/testing';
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
