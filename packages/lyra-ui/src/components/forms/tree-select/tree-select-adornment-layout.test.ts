import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-tree-select.js';
import type { LyraTreeSelect, LyraTreeSelectNode } from './tree-select.class.js';

const NODES: readonly LyraTreeSelectNode[] = [
  {
    id: 'eng',
    value: 'eng',
    label: 'Engineering',
    children: [
      { id: 'fe', value: 'fe', label: 'Frontend' },
      { id: 'be', value: 'be', label: 'Backend' },
    ],
  },
  { id: 'des', value: 'des', label: 'Design' },
];

async function nextFrames(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

describe('lr-tree-select adornment inset layout batching', () => {
  it('applies batched adornment insets on multiple mount without measuring synchronously on search or navigation updates', async () => {
    const el = await fixture<LyraTreeSelect>(html`
      <lr-tree-select multiple searchable label="Teams" .nodes=${NODES} .values=${['eng']}>
        <span slot="start" style="display:inline-block;inline-size:36px;block-size:12px"></span>
        <span slot="end" style="display:inline-block;inline-size:28px;block-size:12px"></span>
      </lr-tree-select>
    `);
    await el.updateComplete;
    await nextFrames();

    const control = el.shadowRoot!.querySelector<HTMLElement>('.control')!;
    const start = el.shadowRoot!.querySelector<HTMLElement>('[part="start"]')!;
    const end = el.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!;
    expect(control.style.getPropertyValue('--_lr-tree-select-start-inset')).to.contain('36px');
    expect(control.style.getPropertyValue('--_lr-tree-select-end-inset')).to.contain('28px');

    let adornmentReads = 0;
    const origStartRect = start.getBoundingClientRect.bind(start);
    const origEndRect = end.getBoundingClientRect.bind(end);
    start.getBoundingClientRect = () => {
      adornmentReads += 1;
      return origStartRect();
    };
    end.getBoundingClientRect = () => {
      adornmentReads += 1;
      return origEndRect();
    };

    // Open popup, type a search query, move active index via keyboard, and toggle a branch.
    await el.show();
    await el.updateComplete;
    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    searchInput.value = 'front';
    searchInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    await el.updateComplete;
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(adornmentReads, 'search and navigation updates must not synchronously re-measure adornments').to.equal(0);

    // Resizing a slotted adornment triggers a batched update to the new inset width.
    const slottedStart = el.querySelector<HTMLElement>('[slot="start"]')!;
    slottedStart.style.inlineSize = '54px';
    await waitUntil(
      () => control.style.getPropertyValue('--_lr-tree-select-start-inset').includes('54px'),
      'expected resized adornment inset to update in a batched layout pass',
    );
    expect(control.style.getPropertyValue('--_lr-tree-select-start-inset')).to.contain('54px');
  });
});
