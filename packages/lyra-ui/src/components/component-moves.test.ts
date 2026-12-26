import { expect, fixture, html } from '@open-wc/testing';
import { COMPONENTS, createSample as create, settled } from '../../test/component-samples.js';

describe('components moved, removed or called outside their usual life', () => {
  for (const tag of Object.keys(COMPONENTS)) {
    it(`${tag} accepts focus, blur and click before its first connection and then renders as usual`, async () => {
      const box = await fixture<HTMLElement>(html`<div style="inline-size:600px"></div>`);
      const early = create(tag);
      early.focus();
      early.blur();
      early.click();
      const usual = create(tag);
      box.append(usual);
      const expected = await settled(usual);
      usual.remove();
      box.append(early);
      expect(await settled(early) > 0).to.equal(expected > 0);
    });

    it(`${tag} renders again after a removal in the same task and a stay in a document without a window`, async () => {
      const box = await fixture<HTMLElement>(html`<div style="inline-size:600px"></div>`);
      const el = create(tag);
      box.append(el);
      const before = await settled(el);
      el.requestUpdate();
      el.remove();
      await el.updateComplete;
      document.implementation.createHTMLDocument('other').body.append(el);
      Object.assign(el, COMPONENTS[tag]!.props);
      el.requestUpdate();
      await el.updateComplete;
      el.focus();
      el.blur();
      box.append(el);
      if (/\bopen\b/.test(COMPONENTS[tag]!.attrs ?? '')) Reflect.set(el, 'open', true);
      expect(await settled(el) > 0).to.equal(before > 0);
    });

    it(`${tag} renders in another page and again after its return`, async () => {
      const box = await fixture<HTMLElement>(html`<div style="inline-size:600px">
        <iframe title="Other page" style="inline-size:600px;block-size:300px"></iframe></div>`);
      const page = box.querySelector('iframe')!.contentDocument!;
      const el = create(tag);
      box.append(el);
      const before = await settled(el);
      page.body.append(el);
      Object.assign(el, COMPONENTS[tag]!.props);
      expect(await settled(el) > 0).to.equal(before > 0);
      expect(el.ownerDocument === page).to.equal(true);
      box.append(el);
      expect(await settled(el) > 0).to.equal(before > 0);
    });
  }
});
