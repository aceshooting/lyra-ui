import { expect, fixture, html } from '@open-wc/testing';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import '../lr-docx-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-svg-viewer.js';
import '../lr-html-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-model-viewer.js';

// Each viewer's own scroll container, a direct child of [part="base"]; pptx renders its slide
// container only once a deck mounts and model-viewer hides its idle camera viewport, so their
// empty states check the host and base alone.
const SCROLLERS: ReadonlyArray<readonly [string, string | null]> = [
  ['lr-docx-viewer', '[part="body"]'],
  ['lr-pptx-viewer', null],
  ['lr-svg-viewer', '[part="body"]'],
  ['lr-html-viewer', '[part="body"]'],
  ['lr-csv-viewer', '[part="body"]'],
  ['lr-spreadsheet-viewer', '[part="body"]'],
  ['lr-model-viewer', null],
];

async function mount(tag: string, fill: boolean): Promise<HTMLElement & { fill: boolean; updateComplete: Promise<unknown> }> {
  const wrapper = await fixture<HTMLElement>(html`<div style="block-size: 400px; display: flex; flex-direction: column">
    <div style="flex: 1 1 auto; min-block-size: 0">${fill
      ? tag === 'lr-model-viewer'
        ? staticHtml`<${unsafeStatic(tag)} fill></${unsafeStatic(tag)}>`
        : staticHtml`<${unsafeStatic(tag)} fill max-height="60px"></${unsafeStatic(tag)}>`
      : staticHtml`<${unsafeStatic(tag)}></${unsafeStatic(tag)}>`}</div>
  </div>`);
  const el = wrapper.querySelector(tag) as HTMLElement & { fill: boolean; updateComplete: Promise<unknown> };
  await el.updateComplete;
  return el;
}

for (const [tag, scroller] of SCROLLERS) {
  describe(`${tag} fill`, () => {
    it('takes a definite parent block size and lets its scroller take the rest, past the max-height cap', async () => {
      const el = await mount(tag, true);
      expect(el.fill).to.equal(true);
      const host = el.getBoundingClientRect();
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.getBoundingClientRect();
      expect([Math.round(host.height), Math.round(base.height)]).to.deep.equal([400, 400]);
      if (!scroller) return;
      const body = el.shadowRoot!.querySelector<HTMLElement>(scroller)!;
      expect(body.getBoundingClientRect().bottom).to.be.closeTo(base.bottom, 2);
      expect(getComputedStyle(body).maxBlockSize).to.equal('none');
    });

    it('keeps its content height while fill is unset', async () => {
      const el = await mount(tag, false);
      expect([el.fill, el.hasAttribute('fill')]).to.deep.equal([false, false]);
      expect(el.getBoundingClientRect().height).to.be.below(400);
    });
  });
}
