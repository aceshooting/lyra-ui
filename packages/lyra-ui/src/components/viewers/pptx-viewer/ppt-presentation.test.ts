import { expect } from '@open-wc/testing';
import { TINY_PNG } from '../../../../test/legacy-office-fixtures.js';
import type { PptDeck, PptShape } from './ppt-parser.js';
import { mountPptDeck } from './ppt-presentation.js';
import type { PptParagraph, PptRun } from './ppt-text-style.js';

const box = { x: 0.1, y: 0.2, width: 0.5, height: 0.25 };
const run = (text: string, format: Partial<PptRun> = {}): PptRun => ({ text, bold: false, italic: false, underline: false, size: 0, ...format });
const paragraph = (runs: PptRun[], format: Partial<PptParagraph> = {}): PptParagraph => ({ level: 0, bullet: null, align: 'start', runs, ...format });
const text = (kind: 'title' | 'body' | 'other', ...paragraphs: PptParagraph[]): PptShape => ({ box, text: { kind, size: 20, paragraphs } });
const deckOf = (...slides: PptShape[][]): PptDeck => ({ width: 720, height: 540, slides, storedPictures: [] });
const mount = (deck: PptDeck, fit: 'contain' | 'none' = 'contain') => {
  const container = document.createElement('div');
  return { container, adapter: mountPptDeck(deck, container, { fit, zoomPercent: 100 }) };
};
const outlined = (container: Element): (string | null)[] =>
  [...container.querySelectorAll<HTMLElement>('[data-ppt-shape]')].filter(({ style }) => style.outline !== '').map(({ textContent }) => textContent);

it('builds a slide from text formats, bullets, pictures and undrawn metafiles', () => {
  const { container } = mount(deckOf([
    text('title', paragraph([run('Head', { bold: true, italic: true, underline: true, size: 36 })])),
    text('body', paragraph([run('one\ntwo')], { level: 4 }), paragraph([]), paragraph([run('bare')], { bullet: false, align: 'center' })),
    text('other', paragraph([run('plain')], { bullet: true })),
    { box, picture: { mimeType: 'image/png', bytes: TINY_PNG } }, { box, picture: { format: 'emf', bytes: TINY_PNG, size: 0, drawn: null } }, { box },
  ]));
  const shapes = [...container.querySelectorAll<HTMLElement>('[data-ppt-shape]')];
  const { style } = shapes[0]!.querySelector('span')!;
  expect([style.fontWeight, style.fontStyle, style.textDecorationLine, style.fontSize]).to.deep.equal(['var(--lr-font-weight-bold)', 'italic', 'underline', '5cqi']);
  expect([shapes[0]!.getAttribute('role'), shapes[1]!.getAttribute('role')]).to.deep.equal(['heading', null]);
  const blocks = [...shapes[1]!.children] as HTMLElement[];
  expect(blocks.map((block) => [block.style.display, block.style.textAlign, block.querySelectorAll('br').length, block.style.marginInlineStart]))
    .to.deep.equal([['list-item', 'start', 1, '20cqi'], ['', 'start', 1, '0cqi'], ['', 'center', 0, '0cqi']]);
  expect(blocks[0]!.style.fontSize, 'deep levels stay readable').to.equal('1.667cqi');
  expect((shapes[2]!.firstElementChild as HTMLElement).style.display).to.equal('list-item');
  expect(shapes.map((shape) => shape.querySelectorAll('img').length)).to.deep.equal([0, 0, 0, 1, 0, 0]);
  expect([shapes[4]!.style.left, shapes[4]!.style.height]).to.deep.equal(['10%', '25%']);
});

it('moves between slides, reports only real changes and scales to a fit or to pixels', async () => {
  const { container, adapter } = mount(deckOf([text('title', paragraph([run('First')]))], [text('title', paragraph([run('Second')]))]));
  const seen: unknown[] = [];
  const stop = adapter.subscribe((event) => seen.push(event));
  for (const index of [0, -1, 2, 0.5, 1]) await adapter.goToSlide(index);
  stop();
  await adapter.goToSlide(0);
  expect(seen).to.deep.equal([{ kind: 'slide-change', index: 1 }]);
  expect([adapter.slideCount, adapter.currentSlideIndex, container.textContent]).to.deep.equal([2, 0, 'First']);
  const width = (): string => (container.firstElementChild as HTMLElement).style.width;
  await adapter.setZoom!(50);
  const fitted = width();
  await adapter.setFitMode!('none');
  expect([fitted, width()]).to.deep.equal(['50%', '480px']);

  const target = document.createElement('div');
  expect(['-1', '2', '0.5'].map((index) => adapter.renderThumbnailToContainer(Number(index), target))).to.deep.equal([null, null, null]);
  const thumbnail = adapter.renderThumbnailToContainer(1, target)!;
  await thumbnail.ready;
  adapter.renderThumbnailToContainer(1, target, { width: 40 });
  expect([...target.children].map((child) => (child as HTMLElement).style.width)).to.deep.equal(['96px', '40px']);
  thumbnail.dispose();
  expect(target.children.length).to.equal(1);
  adapter.destroy();
  await adapter.setZoom!(10);
  expect(container.childNodes.length).to.equal(0);
  expect(mount(deckOf()).container.childNodes.length, 'a deck without slides').to.equal(0);
});

it('searches the text of all slides and outlines one match at a time', async () => {
  const { container, adapter } = mount(deckOf(
    [text('other', paragraph([run('a.b'), run(' A.B')])), text('other', paragraph([run('aXb')])), { box }], [text('other', paragraph([run('a.b')]))],
  ), 'none');
  expect([adapter.searchText('').length, adapter.searchText('a.b').length, adapter.searchText('a.b', { matchCase: true }).length]).to.deep.equal([0, 3, 2]);
  const [first, second, elsewhere] = adapter.searchText('a.b');
  expect([first!.text.slice(first!.matchStart, first!.matchEnd), second!.matchStart, elsewhere!.slideIndex]).to.deep.equal(['a.b', 4, 1]);
  const old = await adapter.highlightSearchResult(first!);
  expect(outlined(container)).to.deep.equal(['a.b A.B']);
  const next = await adapter.highlightSearchResult({ ...first!, nodeId: '1' });
  old!.dispose();
  expect(outlined(container), 'an old handle leaves the newer outline alone').to.deep.equal(['aXb']);
  next!.dispose();
  expect(outlined(container)).to.deep.equal([]);
  expect([await adapter.highlightSearchResult(elsewhere!), await adapter.highlightSearchResult({ ...first!, nodeId: '9' })]).to.deep.equal([null, null]);
  const long = mount(deckOf([text('other', paragraph([run('x'.repeat(20_000))]))])).adapter;
  expect(long.searchText('x').length, 'one more than the viewer keeps').to.equal(10_001);
});

it('caps cumulative rendered picture bytes per slide and guards non-finite box fractions', () => {
  const largeSvg = { mimeType: 'image/svg+xml' as const, bytes: new Uint8Array(2 * 1024 * 1024) };
  const metafile = { format: 'emf' as const, bytes: new Uint8Array(64), size: 0, drawn: largeSvg };
  const oversizedSlide = Array.from({ length: 21 }, (): PptShape => ({ box, picture: metafile }));
  expect(() => mount(deckOf([], oversizedSlide))).to.throw('The pictures of a presentation slide are too large.');

  const { container } = mount(deckOf([{
    box: { x: Number.NaN, y: Number.POSITIVE_INFINITY, width: Number.NEGATIVE_INFINITY, height: Number.NaN },
    text: { kind: 'other', size: 18, paragraphs: [paragraph([run('Safe')])] },
  }]));
  const shape = container.querySelector<HTMLElement>('[data-ppt-shape]')!;
  expect([shape.style.left, shape.style.top, shape.style.width, shape.style.minHeight]).to.deep.equal(['0%', '0%', '0%', '0%']);
});
