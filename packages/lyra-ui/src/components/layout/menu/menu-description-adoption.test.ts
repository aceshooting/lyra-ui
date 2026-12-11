import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import type { LyraMenu } from '../../lr-menu.js';

const describedBy = (menu: LyraMenu): readonly Element[] =>
  menu.shadowRoot!.querySelector<HTMLElement>('[part~="list"]')!.ariaDescribedByElements ?? [];

describe('lr-menu description after adoption', () => {
  it('keeps describing its menu list by the note it moves into another document with', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Moved menu"></iframe>`);
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<p id="menu-note">Actions for the selected file.</p>';
    const menu = document.createElement('lr-menu') as LyraMenu;
    menu.setAttribute('label', 'Actions');
    menu.setAttribute('aria-describedby', 'menu-note');
    menu.append(Object.assign(document.createElement('lr-menu-item'), { textContent: 'Rename' }));
    wrapper.append(menu);
    document.body.append(wrapper);
    try {
      await menu.updateComplete;
      await waitUntil(() => describedBy(menu).includes(wrapper.querySelector('#menu-note')!), 'the list was never described');
      const doc = frame.contentDocument!;
      doc.body.append(wrapper);
      expect(menu.ownerDocument === doc).to.equal(true);
      await menu.updateComplete;
      await waitUntil(() => {
        const described = describedBy(menu);
        return described.length > 0 && described.includes(doc.getElementById('menu-note')!);
      }, 'the moved list lost its description');
    } finally {
      wrapper.remove();
    }
  });
});
