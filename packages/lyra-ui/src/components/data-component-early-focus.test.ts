import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { DATA_COMPONENTS, createDataSample, settledParts } from '../../test/data-component-samples.js';

/** Whether an open surface ends up with the focus: it may take it only once its content has loaded. */
async function endsFocused(el: Element): Promise<boolean> {
  for (let frame = 0; frame < 30 && !el.matches(':focus-within'); frame++) await nextFrame();
  return el.matches(':focus-within');
}

describe('chart, data, media and overlay components focused in the task that inserts them', () => {
  for (const tag of Object.keys(DATA_COMPONENTS)) {
    it(`${tag} takes focus after its first render exactly when a rendered copy takes it`, async () => {
      const open = /^open\b/.test(DATA_COMPONENTS[tag]!.attrs ?? '');
      const box = await fixture<HTMLElement>(html`<div style="inline-size:600px"></div>`);
      const rendered = createDataSample(tag);
      box.append(rendered);
      await rendered.updateComplete;
      rendered.focus();
      const expected = open ? await endsFocused(rendered) : rendered.matches(':focus-within');
      rendered.remove();

      const early = createDataSample(tag);
      box.append(early);
      early.focus();
      await settledParts(early);
      expect(open ? await endsFocused(early) : early.matches(':focus-within')).to.equal(expected);

      // An open modal surface takes the focus itself.
      if (open) return;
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
