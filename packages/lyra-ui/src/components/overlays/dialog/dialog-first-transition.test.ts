import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import '../../lr-sheet.js';

describe('reversing a transition before the first render', () => {
  for (const tag of ['lr-dialog', 'lr-drawer', 'lr-sheet'] as const) {
    for (const reopen of [true, false]) {
      it(`${tag} settles only the final ${reopen ? 'open' : 'close'}`, async () => {
        const root = await fixture<HTMLElement>(html`<div></div>`);
        const el = document.createElement(tag);
        el.label = 'Options';
        const events: string[] = [];
        for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
          root.addEventListener(type, () => events.push(type));
        }
        root.append(el);
        el.open = reopen;
        expect(events).to.deep.equal([]);
        const first = reopen ? el.close() : el.show();
        el.open = reopen;
        await Promise.all([first, reopen ? el.show() : el.hide()]);
        expect(el.open).to.equal(reopen);
        expect(el.hasAttribute('open')).to.equal(reopen);
        expect(el.hasAttribute('data-closing')).to.equal(false);
        if (tag === 'lr-sheet') {
          expect(el.shadowRoot!.querySelector('dialog')!.open).to.equal(reopen);
        }
        expect(events).to.deep.equal(reopen
          ? ['lr-hide', 'lr-show', 'lr-after-show']
          : ['lr-show', 'lr-hide', 'lr-after-hide']);
      });
    }
  }
});
