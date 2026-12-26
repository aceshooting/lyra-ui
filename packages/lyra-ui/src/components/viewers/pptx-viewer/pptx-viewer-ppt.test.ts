import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import { buildPpt, pictureEntry, pptShape } from '../../../../test/legacy-office-fixtures.js';
import { pptExample } from '../../../../test/fixtures/legacy-office-examples.js';
import { mountPptDeck } from './ppt-presentation.js';
import { parsePpt } from './ppt-parser.js';

const deck = (): ArrayBuffer => buildPpt({
  pictures: [pictureEntry()],
  slides: [
    { outline: [{ type: 0, text: 'Opening' }], shapes: [pptShape([0, 0, 5_760, 1_000], { outline: 0 })] },
    {
      outline: [{ type: 1, text: 'Point a.b\rPoint <i>' }],
      shapes: [pptShape([576, 432, 2_880, 2_160], { picture: 1 }), pptShape([0, 2_160, 5_760, 4_320], { outline: 0 })],
    },
  ],
});

it('opens a binary presentation without the peer, and pages and searches it', async () => {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer name="Deck"></lr-pptx-viewer>`);
  let requested = 0;
  el.loadRenderer = async () => { requested += 1; return null; };
  const loaded = oneEvent(el, 'lr-load');
  el.data = deck();
  expect((await loaded).detail).to.deep.equal({ slideCount: 2 });
  await el.updateComplete;
  expect(requested).to.equal(0);
  const slides = el.shadowRoot!.querySelector<HTMLElement>('[part="container"]')!;
  expect(slides.querySelector('[role="heading"]')?.textContent).to.equal('Opening');
  await expect(el).to.be.accessible();

  const searched = oneEvent(el, 'lr-search-change');
  void el.search('POINT A.B');
  expect((await searched).detail.matchCount).to.equal(1);
  await waitUntil(() => slides.textContent.includes('Point <i>'), 'the matching slide was not shown');
  expect(slides.querySelectorAll('i').length).to.equal(0);
});

it('opens a binary presentation from an address that does not announce it, without the peer', async () => {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
  let requested = 0;
  el.loadRenderer = async () => { requested += 1; return null; };
  const url = URL.createObjectURL(new Blob([deck()]));
  try {
    const settled = Promise.race([oneEvent(el, 'lr-load'), oneEvent(el, 'lr-render-error')]);
    el.src = url;
    expect((await settled).type).to.equal('lr-load');
    expect(requested).to.equal(0);
  } finally {
    URL.revokeObjectURL(url);
  }
});

it('is busy and searches nothing until the presentation has opened, although its first slide shows', async () => {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
  const loadTextRuntime = el.loadTextRuntime;
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  el.loadTextRuntime = async () => { await held; return loadTextRuntime(); };
  const loaded = oneEvent(el, 'lr-load');
  el.data = deck();
  await waitUntil(() => el.shadowRoot!.querySelector('[part="container"]')?.textContent.includes('Opening') === true, 'the first slide');
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')).to.equal('true');
  expect(await el.search('Point a.b')).to.equal(0);
  release();
  await loaded;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')).to.equal('false');
  expect(await el.search('Point a.b')).to.equal(1);
});

it('shows a metafile picture as a decoded image', async () => {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
  const loaded = oneEvent(el, 'lr-load');
  el.data = pptExample();
  await loaded;
  // Every load starts at the first slide; the picture is on the second.
  el.page = 2;
  const image = (): HTMLImageElement | null => el.shadowRoot!.querySelector<HTMLImageElement>('[part="container"] img');
  await waitUntil(() => image() !== null);
  expect(image()!.src.startsWith('data:image/svg+xml;base64,')).to.equal(true);
  await image()!.decode();
  expect(image()!.naturalWidth).to.be.greaterThan(0);
});

it('reports a malformed presentation through the localized error state', async () => {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
  const failed = oneEvent(el, 'lr-render-error');
  el.data = buildPpt({ slides: [{}], token: 0xf3d1c4df });
  await failed;
  await el.updateComplete;
  const error = el.shadowRoot!.querySelector('[part="error"]')?.textContent.trim() ?? '';
  expect(error).to.not.equal('');
  expect(error).to.not.contain('encrypted');
});

it('lays slides out by fraction, marks a match and renders independent thumbnails', async () => {
  const container = await fixture<HTMLElement>(html`<div style="inline-size: 400px"></div>`);
  const adapter = mountPptDeck(parsePpt(deck()), container, { fit: 'contain', zoomPercent: 100 });
  const events: number[] = [];
  adapter.subscribe((event) => { if (event.kind === 'slide-change') events.push(event.index); });
  await adapter.goToSlide(1);
  await adapter.goToSlide(9);
  expect(events).to.deep.equal([1]);
  const slide = container.firstElementChild!.getBoundingClientRect();
  expect(slide.width).to.be.closeTo(400, 1);
  expect(slide.height).to.be.closeTo(300, 1);
  const image = container.querySelector('img')!.getBoundingClientRect();
  expect(image.left - slide.left).to.be.closeTo(40, 1);
  expect(image.width).to.be.closeTo(160, 1);

  const [match] = adapter.searchText('point <I>');
  expect([match!.slideIndex, match!.text.slice(match!.matchStart, match!.matchEnd)]).to.deep.equal([1, 'Point <i>']);
  expect(adapter.searchText('point <I>', { matchCase: true }).length).to.equal(0);
  const handle = await adapter.highlightSearchResult(match!);
  const marked = (): number => [...container.querySelectorAll<HTMLElement>('[data-ppt-shape]')].filter((shape) => shape.style.outlineStyle === 'solid' || shape.style.outline !== '').length;
  expect(marked()).to.equal(1);
  handle!.dispose();
  expect(marked()).to.equal(0);

  const target = await fixture<HTMLElement>(html`<div></div>`);
  const thumbnail = adapter.renderThumbnailToContainer(0, target, { width: 120 })!;
  await thumbnail.ready;
  expect(target.firstElementChild!.getBoundingClientRect().width).to.be.closeTo(120, 1);
  expect(adapter.renderThumbnailToContainer(5, target)).to.equal(null);
  thumbnail.dispose();
  expect(target.childElementCount).to.equal(0);

  await adapter.setZoom!(200);
  expect(container.firstElementChild!.getBoundingClientRect().width).to.be.closeTo(800, 1);
  adapter.destroy();
  expect(container.childElementCount).to.equal(0);
});

it('does not retain the raw binary buffer for notes and reports notes unavailable when shown', async () => {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes></lr-pptx-viewer>`);
  const loaded = oneEvent(el, 'lr-load');
  el.data = deck();
  await loaded;
  await waitUntil(() => el.shadowRoot!.querySelector('[part="notes-unavailable"]') !== null);
  expect((el as unknown as { notesSource?: ArrayBuffer }).notesSource).to.equal(undefined);
  expect(el.shadowRoot!.querySelector('[part="notes"]')?.getAttribute('aria-busy')).to.equal('false');
  expect(await el.getSlideNotes(0)).to.equal(null);
});
