import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-reorder-list.js';
import '../../lr-reorder-item.js';
import type { LyraReorderItem } from './reorder-item.class.js';
import type { LyraReorderList } from './reorder-list.class.js';

const button = (item: LyraReorderItem, direction: string) => item.shadowRoot!.querySelector<HTMLButtonElement>(`[part="move-${direction}-button"]`)!;

it('renders standalone value removal as absence with the empty default and later recovery', async () => {
  const item = await fixture<LyraReorderItem>(html`<lr-reorder-item value="a">A</lr-reorder-item>`);
  item.removeAttribute('value');
  await item.updateComplete;
  expect(item.value).to.equal('');
  expect(button(item, 'up').disabled).to.equal(true);
  expect(button(item, 'down').disabled).to.equal(true);
  item.setAttribute('value', '');
  await item.updateComplete;
  expect(item.value).to.equal('');
  item.value = 'recovered';
  await item.updateComplete;
  expect(button(item, 'down').disabled).to.equal(false);
});

for (const route of ['attribute', 'property'] as const) {
  for (const initial of ['', 'a']) {
    it(`refreshes owned boundaries after ${route} identity corrections from ${initial || 'missing'}`, async () => {
      const list = await fixture<LyraReorderList>(html`<lr-reorder-list>
        <lr-reorder-item value="a">A</lr-reorder-item>
        <lr-reorder-item value=${initial}>B</lr-reorder-item>
        <lr-reorder-item value="c">C</lr-reorder-item>
      </lr-reorder-list>`);
      const items = [...list.children] as LyraReorderItem[];
      const middle = items[1]!;
      let events = 0;
      list.addEventListener('lr-reorder-request', () => events++);
      expect(button(middle, 'up').disabled).to.equal(true);
      const write = (value: string) => route === 'property' ? middle.value = value : middle.setAttribute('value', value);
      write('b');
      await waitUntil(() => !button(middle, 'up').disabled && !button(middle, 'down').disabled);
      expect(middle.atStart).to.equal(false);
      expect(middle.atEnd).to.equal(false);
      expect(events).to.equal(0);
      write('a');
      await waitUntil(() => button(middle, 'up').disabled && button(middle, 'down').disabled);
      expect(button(items[0]!, 'down').disabled).to.equal(false);
      middle.removeAttribute('value');
      if (route === 'property') middle.value = '';
      await middle.updateComplete;
      expect(button(middle, 'up').disabled).to.equal(true);
      write('b');
      await waitUntil(() => !button(middle, 'up').disabled);
      button(middle, 'up').click();
      expect([...list.children].map(item => (item as LyraReorderItem).value)).to.deep.equal(['b', 'a', 'c']);
      expect(events).to.equal(1);
    });
  }
}

it('derives boundary state without a per-item array search', async () => {
  const list = await fixture<LyraReorderList>(html`<lr-reorder-list>
    ${Array.from({ length: 300 }, (_, index) => html`<lr-reorder-item value=${`row-${index}`}>Row</lr-reorder-item>`)}
  </lr-reorder-list>`);
  const original = Array.prototype.indexOf;
  let searches = 0;
  Array.prototype.indexOf = function (this: unknown[], ...args: [unknown, number?]) {
    searches += 1;
    return original.apply(this, args);
  };
  try {
    (list as unknown as { syncBoundaryState(): void }).syncBoundaryState();
  } finally {
    Array.prototype.indexOf = original;
  }
  expect(searches).to.be.lessThan(20);
});

it('does not rewrite an item role that is already listitem on every update', async () => {
  const item = await fixture<LyraReorderItem>(html`<lr-reorder-item value="a">A</lr-reorder-item>`);
  let writes = 0;
  const observer = new MutationObserver((records) => { writes += records.length; });
  observer.observe(item, { attributes: true, attributeFilter: ['role'] });
  try {
    item.setAttribute('aria-label', 'Row A');
    await item.updateComplete;
    await Promise.resolve();
    expect(writes).to.equal(0);
    item.setAttribute('role', 'presentation');
    item.setAttribute('aria-label', 'Row A again');
    await item.updateComplete;
    expect(item.getAttribute('role')).to.equal('listitem');
  } finally {
    observer.disconnect();
  }
});

describe('reorder-list hardening', () => {
  const rows = (list: LyraReorderList): LyraReorderItem[] => [...list.children] as LyraReorderItem[];
  const values = (list: LyraReorderList): string[] => rows(list).map(item => item.value);
  const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
  const announced = async (list: LyraReorderList): Promise<string> => {
    const region = list.shadowRoot!.querySelector('lr-live-region') as HTMLElement & { updateComplete: Promise<boolean> };
    await region.updateComplete;
    return region.shadowRoot!.textContent ?? '';
  };
  const threeRows = () => fixture<LyraReorderList>(html`<lr-reorder-list label="Rows">
    <lr-reorder-item value="a">A</lr-reorder-item>
    <lr-reorder-item value="b">B</lr-reorder-item>
    <lr-reorder-item value="c">C</lr-reorder-item>
  </lr-reorder-list>`);

  it('leaves focus that a script moved outside the list before the restore ran', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><input aria-label="Elsewhere"><lr-reorder-list label="Rows">
      <lr-reorder-item value="a">A</lr-reorder-item>
      <lr-reorder-item value="b">B</lr-reorder-item>
      <lr-reorder-item value="c">C</lr-reorder-item>
    </lr-reorder-list></div>`);
    const list = wrapper.querySelector<LyraReorderList>('lr-reorder-list')!;
    const outside = wrapper.querySelector('input')!;
    const middle = rows(list)[1]!;
    await Promise.all(rows(list).map(item => item.updateComplete));
    await focusByKeyboard(button(middle, 'down'));
    button(middle, 'down').click();
    outside.focus();
    await list.updateComplete;
    await middle.updateComplete;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(values(list)).to.deep.equal(['a', 'c', 'b']);
    expect(document.activeElement === outside).to.equal(true);
  });

  it('re-arms its item upgrade wait after adoption from a document that never defines items', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const list = document.createElement('lr-reorder-list') as LyraReorderList;
    host.append(list);
    await list.updateComplete;
    const foreign = frame.contentDocument!;
    foreign.body.append(list);
    for (const value of ['a', 'b']) {
      const item = foreign.createElement('lr-reorder-item');
      item.setAttribute('value', value);
      item.textContent = value;
      list.append(item);
    }
    // A boundary sync there starts a wait on that document's registry, which never defines items.
    list.disabled = true;
    await list.updateComplete;
    list.disabled = false;
    await list.updateComplete;
    host.append(list);
    await settle();
    const items = rows(list);
    await waitUntil(() => items.every(item => typeof item.atStart === 'boolean'), 'items upgrade in this document');
    await waitUntil(() => items[0]!.atStart && items[1]!.atEnd, 'the adopted list projects boundaries', { timeout: 500 });
  });

  it('does not re-own its items from an identity edit that settles after a disconnect', async () => {
    const list = await threeRows();
    const [first] = rows(list);
    await first!.updateComplete;
    expect(first!.atStart).to.equal(true);
    first!.value = 'z';
    list.remove();
    await settle();
    await first!.updateComplete;
    expect(first!.atStart).to.equal(false);
  });

  it('ignores a malformed, unknown-direction or descendant move request', async () => {
    const list = await threeRows();
    const middle = rows(list)[1]!;
    await middle.updateComplete;
    let requests = 0;
    list.addEventListener('lr-reorder-request', () => { requests += 1; });
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => { errors.push(event.message); event.preventDefault(); };
    window.addEventListener('error', onError);
    const inner = document.createElement('span');
    middle.append(inner);
    try {
      middle.dispatchEvent(new CustomEvent('lr-move-request', { bubbles: true, composed: true }));
      middle.dispatchEvent(new CustomEvent('lr-move-request', { bubbles: true, composed: true, detail: { direction: 'sideways' } }));
      inner.dispatchEvent(new CustomEvent('lr-move-request', { bubbles: true, composed: true, detail: { direction: 'down' } }));
      await settle();
    } finally {
      window.removeEventListener('error', onError);
    }
    expect([requests, errors.length, values(list).join()]).to.deep.equal([0, 0, 'a,b,c']);
    middle.dispatchEvent(new CustomEvent('lr-move-request', { bubbles: true, composed: true, detail: { direction: 'down' } }));
    expect([requests, values(list).join()]).to.deep.equal([1, 'a,c,b']);
  });

  for (const total of ['0', '-5']) {
    it(`announces against the mounted rows when total-count is ${total}`, async () => {
      const list = await fixture<LyraReorderList>(html`<lr-reorder-list label="Rows" controlled total-count=${total}>
        <lr-reorder-item value="a">A</lr-reorder-item>
        <lr-reorder-item value="b">B</lr-reorder-item>
      </lr-reorder-list>`);
      const [first, second] = rows(list);
      await second!.updateComplete;
      button(second!, 'up').click();
      list.insertBefore(second!, first!);
      await waitUntil(async () => (await announced(list)).includes('Moved to position'));
      const text = await announced(list);
      expect(text).to.contain('Moved to position 1 of 2');
    });
  }

  it('syncs boundary state once per disabled update rather than across both willUpdate and updated', async () => {
    const list = await threeRows();
    const probe = list as unknown as { syncBoundaryState(): void };
    const original = probe.syncBoundaryState;
    let passes = 0;
    probe.syncBoundaryState = function (this: unknown) {
      passes += 1;
      original.call(this);
    };
    try {
      list.disabled = true;
      await list.updateComplete;
      expect(passes).to.equal(1);
    } finally {
      probe.syncBoundaryState = original;
    }
  });
});
