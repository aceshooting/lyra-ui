import { expect, fixture, html } from '@open-wc/testing';
import '../lr-ebook-viewer.js';
import '../lr-html-viewer.js';
import '../lr-openapi-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-svg-viewer.js';

type Mounted = HTMLElement & { updateComplete: Promise<unknown> };

const VIEWERS = [
  ['ebook', 'mount', html`<lr-ebook-viewer></lr-ebook-viewer>`],
  ['html', 'body', html`<lr-html-viewer></lr-html-viewer>`],
  ['pptx', 'container', html`<lr-pptx-viewer></lr-pptx-viewer>`],
  ['svg', 'body', html`<lr-svg-viewer></lr-svg-viewer>`],
] as const;

for (const [name, part, template] of VIEWERS) {
  it(`lr-${name}-viewer keeps a height cap below its default minimum`, async () => {
    const el = await fixture<Mounted>(template);
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    // Before a document is loaded, some of the viewers have no content area yet.
    const area = base.querySelector<HTMLElement>(`[part="${part}"]`) ?? document.createElement('div');
    area.setAttribute('part', part);
    area.style.boxSizing = 'border-box';
    if (!area.isConnected) base.append(area);
    const height = (): number => area.getBoundingClientRect().height;
    expect(height(), 'default minimum').to.be.at.least(160);
    el.setAttribute('max-height', '96px');
    await el.updateComplete;
    expect(height(), 'property').to.equal(96);
    el.removeAttribute('max-height');
    await el.updateComplete;
    el.style.setProperty(`--lr-${name}-viewer-max-height`, '80px');
    expect(height(), 'token').to.equal(80);
    el.style.setProperty(`--lr-${name}-viewer-max-height`, '400px');
    expect(height(), 'a higher cap keeps the minimum').to.be.at.least(160);
  });
}

it('lr-openapi-viewer keeps the height limit of its navigation in a narrow place', async () => {
  const el = await fixture<Mounted>(html`<lr-openapi-viewer with-navigation style="inline-size: 320px"></lr-openapi-viewer>`);
  await el.updateComplete;
  const list = document.createElement('div');
  list.setAttribute('part', 'navigation-list');
  list.dataset['open'] = '';
  list.style.boxSizing = 'border-box';
  list.innerHTML = '<div style="block-size: 3000px"></div>';
  el.shadowRoot!.append(list);
  const height = (): number => list.getBoundingClientRect().height;
  expect(height(), 'default').to.be.closeTo(innerHeight * 0.6, 1);
  el.style.setProperty('--lr-openapi-viewer-navigation-max-block-size', '128px');
  expect(height(), 'configured').to.equal(128);
  el.style.setProperty('--lr-openapi-viewer-navigation-max-block-size', '100dvh');
  expect(height(), 'a higher limit').to.be.closeTo(innerHeight * 0.6, 1);
});
