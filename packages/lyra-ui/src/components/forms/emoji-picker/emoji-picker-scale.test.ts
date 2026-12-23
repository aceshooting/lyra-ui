import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { LyraEmojiPicker, type EmojiPickerGroup } from '../../lr-emoji-picker.js';
import { EmojiVirtualRowPool, findVirtualRowIndex, scheduleEmojiVirtualBatch, sharedUnfilteredVirtualRows } from './emoji-virtual-pool.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

const groups = [{key:'test',label:'Test',emojis:Array.from({length:1000}, (_, i) => ({emoji:'😀',name:`Smile ${i}`}))}];
it('retains geometry across unrelated updates of 1,000 emojis', async () => {
  const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${groups}></lr-emoji-picker>`);
  await nextFrame(); await nextFrame(); await el.updateComplete;
  const seam = el as unknown as {geometry(): unknown};
  const first = seam.geometry();
  el.label = 'New label'; await el.updateComplete;
  const rebuilds = Number(first !== seam.geometry());
  recordScaleMeasurement('lr-emoji-picker', 'geometry@1000', {rebuilds});
  expect(rebuilds).to.equal(0);
});

it('shares admission of the same loaded dataset across instances', async () => {
  const a = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  const b = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  for (const el of [a,b]) (el as unknown as {loadGroups: () => Promise<typeof groups>}).loadGroups = async () => groups;
  try {
    document.body.append(a,b);
    await nextFrame(); await a.updateComplete; await b.updateComplete;
    expect(a.groups === b.groups).to.equal(true);
    expect(Object.isFrozen(a.groups)).to.equal(true);
  } finally { a.remove(); b.remove(); }
});

it('discloses every emoji admission ceiling and clears it after replacement', async () => {
  const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${[]} .strings=${{emojiPickerInputLimit:'Emoji limit'}}></lr-emoji-picker>`);
  const oversized = [
    Array.from({length:65}, (_, i) => ({key:`${i}`,label:`${i}`,emojis:[]})),
    [{key:'x',label:'X',emojis:Array.from({length:20001},()=>({emoji:'😀',name:'Smile'}))}],
    [{key:'x',label:'X',emojis:[{emoji:'😀',name:'Smile',shortcodes:Array.from({length:65},(_,i)=>`${i}`)}]}],
  ];
  for(const input of oversized) {
    el.groups = input; await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Emoji limit');
  }
  el.groups = []; await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

it('discloses a limit only for unexamined input, not for a skipped malformed group', async () => {
  const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${[]}></lr-emoji-picker>`);
  const full = { key: 'x', label: 'X', emojis: Array.from({ length: 20000 }, () => ({ emoji: '😀', name: 'Smile' })) };
  const limit = () => el.shadowRoot!.querySelector('[part="limit"]') !== null;
  el.groups = [{ key: 1 } as unknown as EmojiPickerGroup, full];
  await el.updateComplete;
  expect(limit(), 'a skipped group before an exactly full catalog').to.equal(false);
  el.groups = [full, { key: 'y', label: 'Y', emojis: [{ emoji: '🐶', name: 'Dog' }] }];
  await el.updateComplete;
  expect(limit(), 'a group after the full catalog').to.equal(true);
});

it('keeps virtualized DOM compact with recycled buttons and fast-paths disabled/value/unrelated toggles', async () => {
  const countNodes = (root: Node): number => {
    let total = 1;
    for (let child = root.firstChild; child; child = child.nextSibling) {
      total += countNodes(child);
    }
    return total;
  };
  const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${groups}></lr-emoji-picker>`);
  await nextFrame();
  await el.updateComplete;

  const firstButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
  const nodeCount = countNodes(el.shadowRoot!);
  expect(nodeCount, 'recycled virtual pool keeps shadow DOM compact').to.be.lessThan(150);

  // Toggling disabled patches mounted pooled buttons in place without replacing nodes.
  el.disabled = true;
  await el.updateComplete;
  expect(firstButton.isConnected).to.equal(true);
  expect(firstButton.disabled).to.equal(true);
  el.disabled = false;
  await el.updateComplete;
  expect(firstButton.disabled).to.equal(false);

  // Toggling non-geometric chrome props keeps the pooled buttons intact.
  el.frame = 'plain';
  el.required = true;
  el.hint = 'Pick one';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]') === firstButton).to.equal(true);

  // Recycling a button onto a whitespace-named item drops stale aria-label.
  el.groups = [{
    key: 'blank',
    label: 'Blank names',
    emojis: Array.from({ length: 250 }, () => ({ emoji: '✨', name: '   ' })),
  }];
  await el.updateComplete;
  const recycled = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
  expect(recycled.hasAttribute('aria-label')).to.equal(false);
});

describe('emoji virtual row pool', () => {
  const groups: EmojiPickerGroup[] = [
    { key: 'one', label: 'One', emojis: [{ emoji: '😀', name: 'a' }, { emoji: '😁', name: 'b' }] },
    { key: 'two', label: 'Two', emojis: [{ emoji: '😂', name: 'c' }] },
  ];

  it('finds the row of an option and reports options outside every row', () => {
    const rows = sharedUnfilteredVirtualRows(groups, 1);
    expect(rows.length).to.equal(3);
    expect(findVirtualRowIndex(rows, 1)).to.equal(1);
    expect(findVirtualRowIndex(rows, 3)).to.equal(-1);
    expect(findVirtualRowIndex(rows, -1)).to.equal(-1);
  });

  it('runs reads before writes, skips a cancelled entry and needs a window', async () => {
    const log: string[] = [];
    const entry = (name: string) => ({ read: () => log.push(`read ${name}`), write: () => log.push(`write ${name}`) });
    const host = document.createElement('div');
    scheduleEmojiVirtualBatch(host, entry('a'));
    const cancel = scheduleEmojiVirtualBatch(host, entry('b'));
    scheduleEmojiVirtualBatch(host, entry('c'));
    cancel!();
    await Promise.resolve();
    expect(log).to.deep.equal(['read a', 'read c', 'write a', 'write c']);
    expect(() => cancel!()).not.to.throw();
    const viewless = document.implementation.createHTMLDocument('').createElement('div');
    expect(scheduleEmojiVirtualBatch(viewless, entry('d'))).to.equal(undefined);
  });

  it('updates selection and disabled state of rows that stay mounted', () => {
    const pool = new EmojiVirtualRowPool();
    const spacer = document.createElement('div');
    const sync = (selectedIndex: number, disabled: boolean): void => {
      pool.sync(spacer, {
        rows: sharedUnfilteredVirtualRows(groups, 1), rowHeight: 10, scrollTop: 0, viewportHeight: 30, total: 3,
        activeIndex: 0, selectedIndex, disabled, gridId: 'g', groupLabel: (group) => group.label,
      });
    };
    const selected = (): string[] => [...spacer.querySelectorAll('button')].map((button) => button.getAttribute('aria-selected')!);
    sync(0, false);
    const first = spacer.querySelector('button');
    expect(selected()).to.deep.equal(['true', 'false', 'false']);
    sync(2, true);
    expect(spacer.querySelector('button') === first).to.equal(true);
    expect(selected()).to.deep.equal(['false', 'false', 'true']);
    expect([...spacer.querySelectorAll('button')].every((button) => button.disabled)).to.equal(true);
  });
});
