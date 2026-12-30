import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { pointerDown, pointerMove } from '../../../../test/multi-split-fixtures.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from '../../lr-multi-split.js';

describe('multi-split divider settlement', () => {
  const name = 'multi-split-settlement';
  const key = `lr-multi-split:${name}:panels`;
  let previous: string | null;
  let split: LyraMultiSplit;
  let divider: HTMLElement;
  let changes: (readonly number[])[];
  const release = (pointerId = 71): void => {
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId }));
  };

  beforeEach(async () => {
    previous = localStorage.getItem(key);
    localStorage.removeItem(key);
    split = await fixture<LyraMultiSplit>(html`
      <lr-multi-split storage-key=${name} style="inline-size:500px;block-size:200px">
        <div panel-id="a">A</div><div panel-id="b">B</div>
      </lr-multi-split>`);
    await split.updateComplete;
    divider = split.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    changes = [];
    split.addEventListener('lr-resize-change', event => changes.push(event.detail.sizes));
  });

  afterEach(() => {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  });

  for (const action of ['redirect', 'detach', 'reconnect', 'echo'] as const) {
    it(`only settles a keyboard step that survives lr-resize (${action})`, () => {
      split.addEventListener('lr-resize', event => {
        if (action === 'redirect') split.sizes = [25, 75];
        else if (action === 'echo') split.sizes = [...event.detail.sizes];
        else {
          const parent = split.parentNode!;
          split.remove();
          if (action === 'reconnect') parent.appendChild(split);
        }
      });
      divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      if (action === 'redirect') expect(split.sizes).to.deep.equal([25, 75]);
      expect(changes).to.deep.equal(action === 'echo' ? [[52, 48]] : []);
      expect(localStorage.getItem(key) !== null).to.equal(action === 'echo');
    });
  }

  for (const action of ['veto', 'correct veto', 'redirect', 'replace before release', 'switch view'] as const) {
    it(`settles the last accepted move only while it still applies (${action})`, () => {
      pointerDown(divider, 71, 250);
      pointerMove(71, 275);
      const accepted = split.sizes;
      expect(accepted[0]!).to.be.greaterThan(50);
      split.addEventListener('lr-resize-request', event => {
        if (action === 'veto' || action === 'correct veto') event.preventDefault();
        if (action === 'correct veto') split.sizes = [25, 75];
      });
      split.addEventListener('lr-resize', () => {
        if (action === 'redirect') split.sizes = [25, 75];
        if (action === 'switch view') split.storageKey = undefined;
      });
      pointerMove(71, 300);
      if (action === 'replace before release') split.sizes = [25, 75];
      if (action === 'switch view') split.storageKey = name;
      release();
      expect(changes).to.deep.equal(action === 'veto' ? [accepted] : []);
      expect(localStorage.getItem(key) !== null).to.equal(action === 'veto');
    });
  }

  it('accepts a later move after a veto and preserves both adjacent drag settlements', async () => {
    const third = document.createElement('div');
    third.setAttribute('panel-id', 'c');
    split.appendChild(third);
    await waitUntil(() => split.shadowRoot!.querySelectorAll('[part="divider"]').length === 2);
    const dividers = split.shadowRoot!.querySelectorAll<HTMLElement>('[part="divider"]');
    pointerDown(dividers[0]!, 71, 150);
    pointerDown(dividers[1]!, 72, 300);
    split.addEventListener('lr-resize-request', event => event.preventDefault(), { once: true });
    const start = split.sizes;
    pointerMove(71, 160);
    expect(split.sizes).to.deep.equal(start);
    pointerMove(71, 175);
    pointerMove(72, 325);
    expect(split.sizes[0]!).to.be.greaterThan(start[0]!);
    expect(split.sizes[2]!).to.be.lessThan(start[2]!);
    release();
    release(72);
    expect(changes).to.deep.equal([split.sizes, split.sizes]);
  });
});
