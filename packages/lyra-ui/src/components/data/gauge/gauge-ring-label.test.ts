import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-gauge.js';
import type { LyraGauge } from '../../lr-gauge.js';

const CENTER = 50;
const INNER_RADIUS = 35;

function captionFits(text: SVGTextElement): boolean {
  const box = text.getBBox();
  const dx = Math.max(Math.abs(box.x - CENTER), Math.abs(box.x + box.width - CENTER));
  const dy = Math.max(Math.abs(box.y - CENTER), Math.abs(box.y + box.height - CENTER));
  return Math.hypot(dx, dy) < INNER_RADIUS;
}

for (const shape of ['ring', 'radial'] as const) for (const [width, direction, scaled] of [[154, 'ltr', false], [160, 'rtl', false], [260, 'ltr', true]] as const) {
  it(`fits a long ${shape} caption within the inner chord at ${width}px`, async () => {
    const name = direction === 'rtl' ? 'استهلاك الطاقة الكهرومائية' : 'Wärmeübertragungsleistung';
    const value = '72 Prozent';
    const el = await fixture<LyraGauge>(html`<lr-gauge shape=${shape} value="72" .label=${name}
      dir=${direction} .valueText=${value}
      style=${`inline-size: ${width}px; ${scaled ? 'font-size: 24px' : ''}`}></lr-gauge>`);
    const caption = el.shadowRoot!.querySelector<SVGTextElement>('[part="label"]')!;
    await waitUntil(() => captionFits(caption), 'caption stays within the inner arc');
    const valuePart = el.shadowRoot!.querySelector<SVGTextElement>('[part="value"]')!;
    await waitUntil(() => captionFits(valuePart), 'value stays within the inner arc');
    expect(caption.textContent).to.match(/^.+…$/u);
    expect(el.getAttribute('aria-label')).to.equal(name);
    expect(el.getAttribute('aria-valuetext')).to.equal(value);
    expect(el.shadowRoot!.querySelector('title')?.textContent).to.include(name);
    if (shape === 'ring') expect(el.shadowRoot!.querySelector('[part="fill"]')?.getAttribute('transform')).to.equal('rotate(-90 50 50)');
  });
}

it('refits after the rendered font grows in a fixed-size ring', async () => {
  const name = 'Übertragungsleistung';
  const el = await fixture<LyraGauge>(html`<lr-gauge shape="ring" .label=${name}
    value="72" style="inline-size: 160px; font-size: 12px"></lr-gauge>`);
  const caption = el.shadowRoot!.querySelector<SVGTextElement>('[part="label"]')!;
  await waitUntil(() => captionFits(caption));
  const previous = caption.textContent;
  el.style.fontSize = '28px';
  await waitUntil(() => captionFits(caption) && caption.textContent !== previous);
  expect(caption.textContent?.length).to.be.below(previous!.length);
  expect(el.getAttribute('aria-label')).to.equal(name);
});

it('fits when grapheme segmentation is unavailable and falls back when SVG geometry is unavailable', async () => {
  const segmentation = Object.getOwnPropertyDescriptor(Intl, 'Segmenter')!;
  const geometry = Object.getOwnPropertyDescriptor(SVGGraphicsElement.prototype, 'getBBox')!;
  const name = 'Übertragungsleistung';
  try {
    Object.defineProperty(Intl, 'Segmenter', { ...segmentation, value: undefined });
    const el = await fixture<LyraGauge>(html`<lr-gauge shape="ring" .label=${name} without-value></lr-gauge>`);
    const caption = el.shadowRoot!.querySelector<SVGTextElement>('[part="label"]')!;
    await waitUntil(() => captionFits(caption));
    Object.defineProperty(SVGGraphicsElement.prototype, 'getBBox', { ...geometry, value: undefined });
    const shimmed = await fixture<LyraGauge>(html`<lr-gauge shape="ring" .label=${name} without-value></lr-gauge>`);
    expect(shimmed.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal('Übertragung…');
    expect(shimmed.getAttribute('aria-label')).to.equal(name);
  } finally {
    Object.defineProperty(SVGGraphicsElement.prototype, 'getBBox', geometry);
    Object.defineProperty(Intl, 'Segmenter', segmentation);
  }
});
