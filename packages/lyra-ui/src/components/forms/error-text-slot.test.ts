import { expect, fixture } from '@open-wc/testing';
import '../lr-file-input.js';
import '../lr-key-value-input.js';
import '../lr-search-query-input.js';
import '../lr-transfer-list.js';
import '../lr-tree-select.js';

for (const name of ['tree-select', 'transfer-list', 'key-value-input', 'search-query-input']) {
  it(`lr-${name} shows and describes itself with the deprecated error-text slot while error is empty`, async () => {
    const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(
      `<lr-${name} label="Field"><span slot="error-text">Old</span></lr-${name}>`,
    );
    await el.updateComplete;
    const [old] = el.children as unknown as [HTMLElement];
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    const described = (): boolean =>
      [...el.shadowRoot!.querySelectorAll('[aria-describedby]')].some((node) => node.getAttribute('aria-describedby')!.split(' ').includes(error.id));
    const shown = (node: HTMLElement): boolean => node.getClientRects().length > 0;
    expect([shown(old), described()]).to.deep.equal([true, true]);

    const current = document.createElement('span');
    current.slot = 'error';
    current.textContent = 'New';
    el.append(current);
    await el.updateComplete;
    await new Promise(requestAnimationFrame);
    expect([shown(old), shown(current), described()]).to.deep.equal([false, true, true]);

    current.remove();
    await new Promise(requestAnimationFrame);
    await el.updateComplete;
    expect([shown(old), described()]).to.deep.equal([true, true]);

    old.remove();
    await new Promise(requestAnimationFrame);
    await el.updateComplete;
    expect([error.hidden, described()]).to.deep.equal([true, false]);
  });
}

for (const name of ['tree-select', 'transfer-list', 'key-value-input', 'search-query-input']) {
  it(`lr-${name} shows forwarded error-text content while the forwarded error slot is empty`, async () => {
    const wrapper = await fixture<HTMLElement>('<div><span slot="error-text">Old</span></div>');
    wrapper.attachShadow({ mode: 'open' }).innerHTML = `<lr-${name} label="Field"><slot name="error" slot="error"></slot><slot name="error-text" slot="error-text"></slot></lr-${name}>`;
    const el = wrapper.shadowRoot!.firstElementChild as HTMLElement & { updateComplete: Promise<unknown> };
    const old = wrapper.firstElementChild as HTMLElement;
    const current = document.createElement('span');
    current.slot = 'error';
    current.textContent = 'New';
    const shown = async (): Promise<boolean[]> => {
      for (let frame = 0; frame < 2; frame += 1) {
        await el.updateComplete;
        await new Promise(requestAnimationFrame);
      }
      return [old, current].map((node) => node.getClientRects().length > 0);
    };
    expect(await shown()).to.deep.equal([true, false]);
    wrapper.append(current);
    expect(await shown()).to.deep.equal([false, true]);
    current.slot = 'other';
    expect(await shown()).to.deep.equal([true, false]);
    current.slot = 'error';
    expect(await shown()).to.deep.equal([false, true]);
    current.remove();
    expect(await shown()).to.deep.equal([true, false]);
    old.remove();
    await shown();
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.hidden).to.equal(true);
  });
}

it('lr-file-input shows forwarded default content while the forwarded dropzone slot is empty', async () => {
  const wrapper = await fixture<HTMLElement>('<div><span>Drop here</span></div>');
  wrapper.attachShadow({ mode: 'open' }).innerHTML = '<lr-file-input label="File"><slot name="dropzone" slot="dropzone"></slot><slot></slot></lr-file-input>';
  const el = wrapper.shadowRoot!.firstElementChild as HTMLElement & { updateComplete: Promise<unknown> };
  await el.updateComplete;
  await new Promise(requestAnimationFrame);
  await el.updateComplete;
  expect(wrapper.firstElementChild!.getClientRects().length > 0).to.equal(true);
});
