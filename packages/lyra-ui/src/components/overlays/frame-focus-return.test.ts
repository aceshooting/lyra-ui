import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../test/frames.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import '../lr-dialog.js';
import '../lr-drawer.js';
import '../lr-sheet.js';

for (const tag of ['lr-dialog', 'lr-drawer', 'lr-sheet'] as const) {
  describe(`${tag} focus return inside a frame`, () => {
    for (const target of ['opener', 'parent', 'parent with a late opener'] as const) {
      it(`leaves focus with the ${target}`, async () => {
        const root = await fixture<HTMLDivElement>(html`
          <div><input aria-label="Outside" /><iframe title="Panel"></iframe></div>
        `);
        const parent = root.querySelector('input')!;
        const doc = root.querySelector('iframe')!.contentDocument!;
        const opener = doc.createElement('input');
        opener.setAttribute('aria-label', 'Open');
        const panel = document.createElement(tag);
        panel.setAttribute('label', 'Settings');
        const inside = doc.createElement('input');
        inside.setAttribute('aria-label', 'Inside');
        panel.append(inside);
        doc.body.append(opener, panel);
        await panel.updateComplete;
        await focusByKeyboard(opener);
        await panel.show();
        await waitUntil(() => doc.hasFocus() && doc.activeElement !== opener, 'focus entered the panel');
        const outside = target !== 'opener';
        if (target === 'parent with a late opener') {
          opener.disabled = true;
          panel.addEventListener('lr-after-hide', () => { opener.disabled = false; }, { once: true });
        }
        if (outside) {
          await focusByKeyboard(parent);
          await waitUntil(() => !doc.hasFocus(), 'focus left the frame');
        }
        await panel.hide();
        await twoFrames(doc);
        expect(opener.disabled).to.equal(false);
        expect(doc.hasFocus(), 'focus in the frame').to.equal(!outside);
        expect(outside ? document.activeElement === parent : doc.activeElement === opener).to.equal(true);
      });
    }
  });
}
