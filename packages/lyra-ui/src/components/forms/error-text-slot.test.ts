import { expect, fixture } from '@open-wc/testing';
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
