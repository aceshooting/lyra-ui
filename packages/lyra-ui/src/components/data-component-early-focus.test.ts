import { expect, fixture, html } from '@open-wc/testing';
import { DATA_COMPONENTS, createDataSample, settledParts } from '../../test/data-component-samples.js';

describe('chart, data, media and overlay components focused in the task that inserts them', () => {
  for (const tag of Object.keys(DATA_COMPONENTS)) {
    it(`${tag} takes focus after its first render exactly when a rendered copy takes it`, async () => {
      const box = await fixture<HTMLElement>(html`<div style="inline-size:600px"></div>`);
      const rendered = createDataSample(tag);
      box.append(rendered);
      await rendered.updateComplete;
      rendered.focus();
      const expected = rendered.matches(':focus-within');
      rendered.remove();

      const early = createDataSample(tag);
      box.append(early);
      early.focus();
      await settledParts(early);
      expect(early.matches(':focus-within')).to.equal(expected);

      // An open modal surface takes the focus itself.
      if (/^open\b/.test(DATA_COMPONENTS[tag]!.attrs ?? '')) return;
      early.remove();
      const elsewhere = document.createElement('button');
      box.append(elsewhere);
      const superseded = createDataSample(tag);
      box.append(superseded);
      superseded.focus();
      elsewhere.focus();
      await settledParts(superseded);
      expect(superseded.matches(':focus-within'), 'a newer focus is kept').to.equal(false);
    });
  }
});
