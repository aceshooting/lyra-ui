import { expect, fixture, html, waitUntil } from '@open-wc/testing';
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

describe('lr-tag remove name after plain text changes', () => {
  async function removable() {
    const host = await fixture<HTMLDivElement>(html`<div><i id="tag-source">Green</i><lr-tag with-remove>Red</lr-tag></div>`);
    const el = host.querySelector<LyraTag>('lr-tag')!;
    const named = (name: string) => waitUntil(() => removeButton(el)?.getAttribute('aria-label') === name, name);
    await named('Remove Red');
    return { host, el, named };
  }

  it('reads no style and binds nothing again', async () => {
    const { el, named } = await removable();
    const { getComputedStyle: original } = window;
    const { observe } = MutationObserver.prototype;
    let work = 0;
    window.getComputedStyle = (...args) => { work += 1; return original.apply(window, args); };
    MutationObserver.prototype.observe = function (target, options) {
      if (target === el) work += 1;
      observe.call(this, target, options);
    };
    try {
      for (const name of ['Blue', 'Cyan', 'Pink']) {
        el.textContent = name;
        await named(`Remove ${name}`);
      }
      (el.firstChild as Text).data = 'Gold';
      await named('Remove Gold');
    } finally {
      window.getComputedStyle = original;
      MutationObserver.prototype.observe = observe;
    }
    expect(work).to.equal(0);
  });

  it('still follows children, references, hidden states and ancestors that come later', async () => {
    const { host, el, named } = await removable();
    for (const name of ['Blue', 'Cyan']) {
      el.textContent = name;
      await named(`Remove ${name}`);
    }
    const child = document.createElement('b');
    child.textContent = ' sky';
    el.append(child);
    await named('Remove Cyan sky');
    child.hidden = true;
    await named('Remove Cyan');
    child.hidden = false;
    child.setAttribute('aria-labelledby', 'tag-source');
    await named('Remove Cyan Green');
    host.querySelector('i')!.textContent = 'Lime';
    await named('Remove Cyan Lime');
    el.textContent = 'Plain';
    await named('Remove Plain');
    el.setAttribute('aria-hidden', 'true');
    await named('Remove');
    el.removeAttribute('aria-hidden');
    await named('Remove Plain');
    el.append(child);
    await named('Remove Plain Lime');
    host.style.display = 'none';
    host.querySelector('i')!.textContent = 'Teal';
    host.style.display = '';
    await named('Remove Plain Teal');
  });

  for (const slot of ['end', 'unused']) {
    it(`follows a referenced label that forwards outer text in the slot "${slot}"`, async () => {
      const outer = await fixture<HTMLDivElement>(html`<div>One</div>`);
      outer.attachShadow({ mode: 'open' }).innerHTML =
        `<lr-tag with-remove><span aria-labelledby="ref"></span><span slot="${slot}" id="ref"><slot></slot></span></lr-tag>`;
      const button = () => outer.shadowRoot!.querySelector('lr-tag')!.shadowRoot!.querySelector('[part~="remove-button"]');
      for (const name of ['One', 'Two', 'Three']) {
        outer.textContent = name;
        await waitUntil(() => button()?.getAttribute('aria-label') === `Remove ${name}`, name);
      }
    });
  }

  it('follows text forwarded through a slot of an outer component', async () => {
    const outer = await fixture<HTMLDivElement>(html`<div>One</div>`);
    outer.attachShadow({ mode: 'open' }).innerHTML = '<lr-tag with-remove><slot></slot></lr-tag>';
    const el = outer.shadowRoot!.querySelector<LyraTag>('lr-tag')!;
    for (const name of ['One', 'Two', 'Three']) {
      outer.textContent = name;
      await waitUntil(() => removeButton(el)?.getAttribute('aria-label') === `Remove ${name}`, name);
    }
    (outer.firstChild as Text).data = 'Four';
    await waitUntil(() => removeButton(el)?.getAttribute('aria-label') === 'Remove Four');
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
