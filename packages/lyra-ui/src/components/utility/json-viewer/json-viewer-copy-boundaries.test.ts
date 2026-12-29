import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import type { LyraHierarchyQuery, LyraHierarchyRow, LyraHierarchySource, LyraInspectionNode } from '../../../data-sources.js';
import type { LyraJsonViewer } from './json-viewer.class.js';
import '../../lr-json-viewer.js';

const row: LyraHierarchyRow<LyraInspectionNode> = {
  key: 'k0', value: { name: 'Key 0', path: 'k0', kind: 'scalar', value: 'Value 0' }, parentKey: null,
  level: 1, position: 1, setSize: 1, childCount: 0, expanded: false, selected: false,
};
const source: LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery> = {
  revision: 1,
  async project() {
    return { state: 'one', total: 1, rows: { count: 1, keyAt: () => 'k0', indexOfKey: () => 0, itemAt: () => row } };
  },
};
const copyButton = (el: LyraJsonViewer) => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!;
const mount = (data: unknown) => fixture<LyraJsonViewer>(html`<lr-json-viewer copyable expand-depth="0" .data=${data}></lr-json-viewer>`);

describe('lr-json-viewer copy boundaries', () => {
  it('copies every primitive as JSON, writing null for array holes and non-finite numbers', async () => {
    const el = await mount({ list: [undefined, Number.NaN, 1.5, true, false, null], gone: undefined });
    const copied = oneEvent(el, 'lr-copy');
    await withClipboard({ writeText: async () => undefined }, async () => {
      copyButton(el).click();
      expect(JSON.parse((await copied).detail.text)).to.deep.equal({ list: [null, null, 1.5, true, false, null] });
    });
  });

  it('refuses text whose encoded size passes the limit although its length does not', async () => {
    const el = await mount({ text: '€'.repeat(9_000_000) });
    const failed = oneEvent(el, 'lr-copy-error');
    let writes = 0;
    await withClipboard({ writeText: async () => { writes += 1; } }, async () => {
      copyButton(el).click();
      const { detail } = await failed;
      expect([detail.error instanceof RangeError, detail.text, writes]).to.deep.equal([true, '', 0]);
    });
  });

  it('copies nothing from a button that outlives its data or its place in the page', async () => {
    const el = await mount({ a: 1 });
    const outcomes: string[] = [];
    for (const name of ['lr-copy', 'lr-copy-error']) el.addEventListener(name, () => { outcomes.push(name); });
    let writes = 0;
    await withClipboard({ writeText: async () => { writes += 1; } }, async () => {
      const button = copyButton(el);
      el.treeSource = source;
      button.click();
      await waitUntil(() => el.shadowRoot!.querySelector('[part~="source-row"]') !== null, undefined, { timeout: 5000 });
      el.treeSource = undefined;
      await waitUntil(() => copyButton(el) !== null);
      const detached = copyButton(el);
      el.remove();
      detached.click();
      await nextFrame();
      expect([writes, outcomes]).to.deep.equal([0, []]);
    });
  });

  it('leaves F2 to the page on a source row without a copy action', async () => {
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer .treeSource=${source}></lr-json-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part~="source-row"]') !== null, undefined, { timeout: 5000 });
    const event = new KeyboardEvent('keydown', { key: 'F2', bubbles: true, composed: true, cancelable: true });
    el.shadowRoot!.querySelector('[part~="source-row"]')!.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
  });

  it('settles quick search steps on the last match, also when the viewer is removed meanwhile', async () => {
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer .data=${['hit one', 'hit two', 'hit three']}></lr-json-viewer>`);
    await el.runSearch('hit');
    const reported: number[] = [];
    el.addEventListener('lr-search-change', event => { reported.push(event.detail.activeIndex); });
    expect(await Promise.all([el.searchNext(), el.searchNext()])).to.deep.equal([true, true]);
    expect(reported).to.deep.equal([0, 1]);
    expect(el.shadowRoot!.querySelector('[data-active]')!.textContent).to.contain('hit two');
    const step = el.searchNext();
    el.remove();
    expect(await step).to.equal(true);
  });

  it('reports nothing when copying is switched off before the write ends', async () => {
    const el = await mount({ a: 1 });
    const outcomes: string[] = [];
    for (const name of ['lr-copy', 'lr-copy-error']) el.addEventListener(name, () => { outcomes.push(name); });
    let finish!: () => void;
    await withClipboard({ writeText: () => new Promise<void>((resolve) => { finish = resolve; }) }, async () => {
      copyButton(el).click();
      el.copyable = false;
      await el.updateComplete;
      finish();
      await nextFrame();
    });
    expect(outcomes).to.deep.equal([]);
  });
});
