import { expect, fixture, html } from '@open-wc/testing';
import '../lr-checkbox-group.js';
import '../lr-token-input.js';
import '../lr-tool-param-form.js';
import '../lr-graph-query-builder.js';

// Clearing the submission name removes the attribute and keeps it absent after Lit's own
// reflection pass, as a native control's empty name does.
for (const tagName of ['lr-checkbox-group', 'lr-token-input', 'lr-tool-param-form', 'lr-graph-query-builder']) {
  it(`${tagName} keeps a cleared name absent from markup`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement(tagName) as HTMLElement & { name: string | null; updateComplete: Promise<unknown> };
    wrapper.append(el);
    await el.updateComplete;
    for (const cleared of tagName === 'lr-token-input' ? ['', null] : ['']) {
      el.name = 'a';
      await el.updateComplete;
      expect(el.getAttribute('name')).to.equal('a');
      el.name = cleared;
      expect(el.hasAttribute('name'), 'removed synchronously').to.equal(false);
      await el.updateComplete;
      expect(el.hasAttribute('name'), `still absent after the update (${String(cleared)})`).to.equal(false);
      expect(el.name).to.equal('');
    }
  });
}
