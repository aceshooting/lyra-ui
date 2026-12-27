import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-select.js';
import type { LyraOption } from './option.class.js';

type Field = HTMLElement & { updateComplete: Promise<unknown> };

for (const [kind, template] of [
  ['select', html`<lr-select label="Choice"><lr-option value="a">Init</lr-option></lr-select>`],
  ['combobox', html`<lr-combobox label="Choice"><lr-option value="a">Init</lr-option></lr-combobox>`],
] as const) {
  it(`lr-option changed outside the document joins the observer of lr-${kind} again`, async () => {
    const field = await fixture<Field>(template);
    const option = field.querySelector<LyraOption>('lr-option')!;
    await option.updateComplete;
    const observe = MutationObserver.prototype.observe;
    let own = 0;
    MutationObserver.prototype.observe = function (target, options) {
      if (target === option) own += 1;
      observe.call(this, target, options);
    };
    try {
      option.remove();
      option.disabled = true;
      await option.updateComplete;
      // The same for an option that leaves before its first render.
      const early = document.createElement('lr-option') as LyraOption;
      early.textContent = 'Early';
      field.append(early);
      early.remove();
      await early.updateComplete;
      field.append(option, early);
      await Promise.all([option.updateComplete, early.updateComplete]);
      expect(own).to.equal(0);
      const changed: string[] = [];
      for (const each of [option, early]) {
        each.addEventListener('lr-option-change', () => changed.push(each.label));
        each.firstChild!.nodeValue += ' new';
      }
      await waitUntil(() => changed.length === 2, 'the shared observer reports both');
      expect(changed).to.deep.equal(['Init new', 'Early new']);
      // An element added outside the document is tracked after the return.
      option.remove();
      const badge = document.createElement('span');
      badge.slot = 'start';
      badge.textContent = 'Badge';
      option.append(badge);
      await option.updateComplete;
      field.append(option);
      await waitUntil(() => !option.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!.hidden, 'the adornment');
    } finally {
      MutationObserver.prototype.observe = observe;
    }
  });

  it(`lr-option of lr-${kind} reads its current text in a document without a window`, async () => {
    const field = await fixture<Field>(template);
    const option = field.querySelector<LyraOption>('lr-option')!;
    await option.updateComplete;
    document.implementation.createHTMLDocument('').body.append(field);
    expect(option.label).to.equal('Init');
    option.firstChild!.nodeValue = 'Changed';
    expect(option.label).to.equal('Changed');
    document.body.append(field);
    try {
      expect(option.label).to.equal('Changed');
    } finally {
      field.remove();
    }
  });
}
