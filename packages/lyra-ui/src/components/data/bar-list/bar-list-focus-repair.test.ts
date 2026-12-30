import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { ReactiveController } from 'lit';
import type { LyraBarList } from './bar-list.class.js';
import '../../lr-bar-list.js';

const rows = [{ key: 'a', label: 'A', value: 3 }, { key: 'b', label: 'B', value: 2 }, { key: 'c', label: 'C', value: 1 }];
const toggles = (el: LyraBarList): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="toggle"]')];

interface Loader { importFocusRepair(): Promise<unknown> }

/** Counts module requests and registered controllers of one list; the first `failures` requests fail. */
function observe(el: LyraBarList, failures = 0): { requests: number; added: number } {
  const seen = { requests: 0, added: 0 };
  const loader = el as unknown as Loader;
  const load = loader.importFocusRepair.bind(el);
  loader.importFocusRepair = () => {
    seen.requests += 1;
    return seen.requests <= failures ? Promise.reject(new TypeError('unavailable')) : load();
  };
  const add = el.addController.bind(el);
  el.addController = (controller: ReactiveController) => { seen.added += 1; add(controller); };
  return seen;
}

async function removeFocusedRow(el: LyraBarList): Promise<void> {
  toggles(el)[1]!.focus();
  el.items = [rows[0]!, rows[2]!];
  await el.updateComplete;
  await nextFrame();
  expect(el.shadowRoot!.activeElement === toggles(el)[1]).to.equal(true);
}

describe('bar-list focus repair on demand', () => {
  it('registers once, also after a reconnection, and repairs the next render', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list selectable .items=${rows}></lr-bar-list>`);
    const seen = observe(el);
    toggles(el)[0]!.focus();
    toggles(el)[1]!.focus();
    await waitUntil(() => seen.added === 1);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    toggles(el)[0]!.focus();
    await removeFocusedRow(el);
    expect(seen).to.deep.equal({ requests: 1, added: 1 });
  });

  it('sees a focus that is older than the repair itself', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list selectable .items=${rows}></lr-bar-list>`);
    const seen = observe(el);
    toggles(el)[1]!.focus();
    await waitUntil(() => seen.added === 1);
    el.items = [rows[0]!, rows[2]!];
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.activeElement === toggles(el)[1]).to.equal(true);
  });

  it('repairs a row that goes while the repair still loads, unless the focus went elsewhere', async () => {
    for (const elsewhere of [false, true]) {
      const el = await fixture<LyraBarList>(html`<lr-bar-list selectable .items=${rows}></lr-bar-list>`);
      const seen = observe(el);
      const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
      toggles(el)[1]!.focus();
      el.items = [rows[0]!, rows[2]!];
      await el.updateComplete;
      if (elsewhere) outside.focus();
      await waitUntil(() => seen.added === 1);
      await nextFrame();
      expect(el.shadowRoot!.activeElement === toggles(el)[1]).to.equal(!elsewhere);
      expect(document.activeElement === outside).to.equal(elsewhere);
    }
  });

  it('stays usable after a failed load and asks again at the next focus', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list selectable .items=${rows}></lr-bar-list>`);
    const seen = observe(el, 1);
    toggles(el)[0]!.focus();
    await nextFrame();
    expect(seen).to.deep.equal({ requests: 1, added: 0 });
    toggles(el)[0]!.click();
    await el.updateComplete;
    expect(el.selectedKey).to.equal('a');
    toggles(el)[1]!.focus();
    await waitUntil(() => seen.added === 1);
    await removeFocusedRow(el);
    expect(seen).to.deep.equal({ requests: 2, added: 1 });
  });

  it('loads nothing without interactive rows, also when slotted content takes the focus', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list .items=${rows}><button slot="label-a">A</button></lr-bar-list>`);
    const seen = observe(el);
    el.querySelector('button')!.focus();
    el.items = rows.slice(0, 2);
    await el.updateComplete;
    await nextFrame();
    expect(seen).to.deep.equal({ requests: 0, added: 0 });
  });
});
