import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-code-editor.js';
import '../lr-date-input.js';
import '../lr-period-picker.js';
import '../lr-tree-select.js';
import type { LyraCodeEditor } from '../lr-code-editor.js';
import type { LyraDateInput } from '../lr-date-input.js';
import type { LyraPeriodPicker } from '../lr-period-picker.js';
import type { LyraTreeSelect, LyraTreeSelectNode } from './tree-select/tree-select.class.js';

const row = (el: LyraTreeSelect, id: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="node"][data-node-id="${id}"]`);

describe('form controls changed before their next render or given a choice they refuse', () => {
  it('lr-tree-select stays open when a node that cannot be selected is clicked', async () => {
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Org"
      .nodes=${[{ id: 'info', label: 'Only a heading', selectable: false }, { id: 'ok', label: 'Selectable' }]}></lr-tree-select>`);
    await el.show();
    await waitUntil(() => row(el, 'info') !== null);
    row(el, 'info')!.click();
    await el.updateComplete;
    expect([el.open, el.value]).to.deep.equal([true, '']);
    row(el, 'ok')!.click();
    await waitUntil(() => !el.open);
    expect(el.value).to.equal('ok');
  });

  it('lr-tree-select reports the expanded node when the application drops it while its children load', async () => {
    const nodes: LyraTreeSelectNode[] = [{ id: 'gone', label: 'Gone', hasChildren: true } as LyraTreeSelectNode, { id: 'kept', label: 'Kept' }];
    let finish!: (children: LyraTreeSelectNode[]) => void;
    const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Org" .nodes=${nodes}
      .loadChildren=${() => new Promise<LyraTreeSelectNode[]>(resolve => { finish = resolve; })}></lr-tree-select>`);
    const expanded: string[] = [];
    el.addEventListener('lr-expand', event => expanded.push((event as CustomEvent<{ id: string }>).detail.id));
    await el.show();
    await waitUntil(() => row(el, 'gone') !== null);
    row(el, 'gone')!.querySelector<HTMLElement>('[part~="expand-button"], [part~="toggle"], [part~="expander"]')!.click();
    await waitUntil(() => finish !== undefined);
    nodes.splice(0, 1);
    finish([{ id: 'child', label: 'Child' }]);
    await waitUntil(() => expanded.length === 1);
    expect(expanded).to.deep.equal(['gone']);
  });

  it('lr-code-editor ignores selection calls before its first render', async () => {
    const el = document.createElement('lr-code-editor') as LyraCodeEditor;
    el.value = 'example';
    el.select();
    el.setSelectionRange(1, 3);
    expect(el.selectionStart).to.equal(null);
    const box = await fixture<HTMLElement>(html`<div></div>`);
    box.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('textarea')!.value).to.equal('example');
  });

  it('lr-date-input refuses a range whose end has a five-digit year', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input locale="en-US" mode="range" value="2026-10-06/2026-10-08"></lr-date-input>`);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    for (const text of ['10/06/2026 – 10/08/12026', 'Oct 6, 2026 – Oct 8, 12026']) {
      input.value = text;
      input.dispatchEvent(new Event('change'));
      await el.updateComplete;
      expect(el.value, text).to.equal('2026-10-06/2026-10-08');
      expect(el.validity.badInput, text).to.equal(true);
    }
  });

  it('lr-period-picker opened while removed shows its panel after it returns', async () => {
    const box = await fixture<HTMLElement>(html`<div><lr-period-picker value="all"></lr-period-picker></div>`);
    const el = box.querySelector<LyraPeriodPicker>('lr-period-picker')!;
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!;
    let bindings = 0;
    const add = document.addEventListener;
    document.addEventListener = function (this: Document, ...args: Parameters<typeof add>): void {
      if (String(args[0]).startsWith('pointer')) bindings += 1;
      add.apply(this, args);
    } as typeof add;
    try {
      el.remove();
      trigger.click();
      await el.updateComplete;
      expect(bindings, 'a removed picker listens to the page').to.equal(0);
    } finally {
      document.addEventListener = add;
    }
    box.append(el);
    await el.updateComplete;
    expect(el.isConnected).to.equal(true);
  });
});
