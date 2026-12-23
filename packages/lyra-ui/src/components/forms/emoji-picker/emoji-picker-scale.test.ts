import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { LyraEmojiPicker, type EmojiPickerGroup } from '../../lr-emoji-picker.js';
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
