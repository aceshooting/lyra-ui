import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tag.js';
import type { LyraTag } from '../../lr-tag.js';

const removeButton = (el: LyraTag): HTMLButtonElement | null =>
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="remove-button"]');

describe('lr-tag host roles', () => {
  it('keeps a named dot-only removable tag a group in both directions of the remove toggle', async () => {
    const el = await fixture<LyraTag>(html`<lr-tag dot with-remove aria-label="Offline"></lr-tag>`);
    expect(el.getAttribute('role')).to.equal('group');
    expect(removeButton(el) !== null).to.equal(true);

    el.withRemove = false;
    await el.updateComplete;
    expect(el.getAttribute('role'), 'a plain named dot is an image again').to.equal('img');

    el.withRemove = true;
    await el.updateComplete;
    expect(el.getAttribute('role')).to.equal('group');
    await expect(el).to.be.accessible();
  });
});

describe('lr-tag label sampling', () => {
  it('reads no label for a plain tag and seeds a tag made removable before its first render', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const plain = document.createElement('lr-tag') as LyraTag;
    const label = document.createElement('strong');
    label.textContent = 'Alpha';
    plain.append(label);
    const view = window;
    const original = view.getComputedStyle;
    let labelReads = 0;
    view.getComputedStyle = function (this: Window, element: Element, pseudo?: string | null) {
      if (element === label) labelReads += 1;
      return original.call(this, element, pseudo);
    } as typeof view.getComputedStyle;
    try {
      host.append(plain);
      await plain.updateComplete;
    } finally {
      view.getComputedStyle = original;
    }
    expect(labelReads, 'a plain tag has no action to name').to.equal(0);

    const late = document.createElement('lr-tag') as LyraTag;
    late.textContent = 'Beta';
    const rendered: (string | null)[] = [];
    late.addController({ hostUpdated: () => { rendered.push(removeButton(late)?.getAttribute('aria-label') ?? null); } });
    host.append(late);
    late.withRemove = true;
    await late.updateComplete;
    expect(rendered[0]).to.equal('Remove Beta');
  });

  it('never names the remove button from a child assigned to a slot the tag does not render', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-tag') as LyraTag;
    el.setAttribute('with-remove', '');
    el.innerHTML = 'Alpha<span slot="other">Ghost</span>';
    const rendered: string[] = [];
    el.addController({ hostUpdated: () => { rendered.push(removeButton(el)?.getAttribute('aria-label') ?? ''); } });
    host.append(el);
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(rendered.length > 0).to.equal(true);
    expect(rendered.filter((name) => name.includes('Ghost'))).to.deep.equal([]);
    expect(removeButton(el)?.getAttribute('aria-label')).to.equal('Remove Alpha');
  });
});

describe('lr-tag removable alias styling', () => {
  it('raises the surface to the remove hit target under either remove spelling', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-tag size="2xs" with-remove>Alpha</lr-tag>
      <lr-tag size="2xs" removable>Alpha</lr-tag>
      <lr-tag size="2xs">Alpha</lr-tag>
    </div>`);
    const tags = Array.from(wrapper.querySelectorAll<LyraTag>('lr-tag'));
    await Promise.all(tags.map((tag) => tag.updateComplete));
    const floor = (tag: LyraTag): string =>
      getComputedStyle(tag.shadowRoot!.querySelector('[part~="base"]')!).minBlockSize;
    const [withRemove, removable, plain] = tags.map(floor);
    expect(removable).to.equal(withRemove);
    expect(plain === withRemove, 'the plain 2xs tag keeps its compact floor').to.equal(false);
  });
});
