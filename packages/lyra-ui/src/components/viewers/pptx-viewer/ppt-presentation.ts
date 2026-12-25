import { BinaryWorkBudget } from '../../../internal/binary-reader.js';
import { pictureDataUrl, shownPicture } from '../../../internal/office-art.js';
import { MAX_SLIDE_PICTURE_BYTES, type PptDeck, type PptShape } from './ppt-parser.js';
import type {
  PptxFitMode,
  PptxTextSearchResult,
  PptxViewerAdapter,
  PptxViewerAdapterEvent,
} from './pptx-loader.js';
import type { PptRun } from './ppt-text-style.js';

/** One more than the viewer keeps, so a cut-off result reads as inexact. */
const MAX_SEARCH_RESULTS = 10_001;
/** Characters around a match reported for quote matching. */
const SEARCH_CONTEXT = 64;
const CSS_PIXELS_PER_POINT = 96 / 72;

function shapeText(shape: PptShape): string {
  return shape.text?.paragraphs.map(({ runs }) => runs.map(({ text }) => text).join('')).join('\n') ?? '';
}

function percent(fraction: number): string {
  return `${Number.isFinite(fraction) ? Math.round(fraction * 100_000) / 1_000 : 0}%`;
}

function appendRun(document: Document, parent: Element, run: PptRun, points: number, slideWidth: number): void {
  const span = document.createElement('span');
  span.style.fontSize = `${Math.round(points / slideWidth * 100_000) / 1_000}cqi`;
  if (run.bold) span.style.fontWeight = 'var(--lr-font-weight-bold)';
  if (run.italic) span.style.fontStyle = 'italic';
  if (run.underline) span.style.textDecorationLine = 'underline';
  run.text.split('\n').forEach((line, index) => {
    if (index > 0) span.append(document.createElement('br'));
    span.append(document.createTextNode(line));
  });
  parent.append(span);
}

function buildShape(
  document: Document,
  shape: PptShape,
  index: number,
  deck: PptDeck,
  pictureBytes: BinaryWorkBudget,
): HTMLElement {
  const element = document.createElement('div');
  element.dataset['pptShape'] = String(index);
  const { style } = element;
  // Slide positions are geometry, the same in both writing directions.
  style.position = 'absolute';
  style.left = percent(shape.box.x);
  style.top = percent(shape.box.y);
  style.width = percent(shape.box.width);
  if (shape.picture) {
    style.height = percent(shape.box.height);
    const picture = shownPicture(shape.picture);
    // The empty box keeps the place of the shape in the slide, which search results count on.
    if (!picture) return element;
    pictureBytes.spend(picture.bytes.length);
    const image = document.createElement('img');
    image.alt = '';
    image.src = pictureDataUrl(picture);
    image.style.display = 'block';
    image.style.width = '100%';
    image.style.height = '100%';
    element.append(image);
    return element;
  }
  style.minHeight = percent(shape.box.height);
  style.overflowWrap = 'anywhere';
  const { text } = shape;
  if (!text) return element;
  if (text.kind === 'title') {
    element.setAttribute('role', 'heading');
    element.setAttribute('aria-level', '2');
  }
  for (const paragraph of text.paragraphs) {
    const block = document.createElement('div');
    const points = text.kind === 'body' ? Math.max(12, text.size - paragraph.level * 4) : text.size;
    block.style.unicodeBidi = 'plaintext';
    block.style.textAlign = paragraph.align;
    block.style.marginInlineStart = `${paragraph.level * 5}cqi`;
    if (paragraph.runs.length > 0 && (paragraph.bullet ?? text.kind === 'body')) {
      block.style.display = 'list-item';
      block.style.listStyle = 'disc inside';
      block.style.fontSize = `${Math.round(points / deck.width * 100_000) / 1_000}cqi`;
    }
    for (const run of paragraph.runs) appendRun(document, block, run, run.size || points, deck.width);
    if (paragraph.runs.length === 0) block.append(document.createElement('br'));
    element.append(block);
  }
  return element;
}

function assertSlidePictureLimits(deck: PptDeck): void {
  for (const shapes of deck.slides) {
    const pictureBytes = new BinaryWorkBudget(MAX_SLIDE_PICTURE_BYTES, 'The pictures of a presentation slide are too large.');
    for (const shape of shapes) {
      const picture = shape.picture && shownPicture(shape.picture);
      if (picture) pictureBytes.spend(picture.bytes.length);
    }
  }
}

function buildSlide(document: Document, deck: PptDeck, index: number): HTMLElement {
  const slide = document.createElement('div');
  const { style } = slide;
  style.position = 'relative';
  style.boxSizing = 'border-box';
  style.containerType = 'inline-size';
  style.aspectRatio = `${deck.width} / ${deck.height}`;
  style.background = 'var(--lr-color-surface)';
  style.color = 'var(--lr-color-text)';
  style.lineHeight = 'var(--lr-line-height-compact)';
  const pictureBytes = new BinaryWorkBudget(MAX_SLIDE_PICTURE_BYTES, 'The pictures of a presentation slide are too large.');
  deck.slides[index]!.forEach((shape, at) => slide.append(buildShape(document, shape, at, deck, pictureBytes)));
  return slide;
}

/** Shows a parsed deck one slide at a time through the viewer's renderer-neutral surface. */
export function mountPptDeck(
  deck: PptDeck,
  container: HTMLElement,
  view: { fit: PptxFitMode; zoomPercent: number },
): PptxViewerAdapter {
  assertSlidePictureLimits(deck);
  const listeners = new Set<(event: PptxViewerAdapterEvent) => void>();
  let { fit, zoomPercent } = view;
  let current = 0;
  let slide: HTMLElement | undefined;
  let marked: HTMLElement | undefined;

  const applyView = (): void => {
    if (!slide) return;
    slide.style.width = fit === 'none'
      ? `${deck.width * CSS_PIXELS_PER_POINT * zoomPercent / 100}px`
      : `${zoomPercent}%`;
  };
  const unmark = (): void => {
    if (!marked) return;
    marked.style.outline = '';
    marked = undefined;
  };
  const show = (index: number): void => {
    unmark();
    slide = undefined;
    current = index;
    if (index < deck.slides.length) {
      slide = buildSlide(container.ownerDocument, deck, index);
      applyView();
    }
    container.replaceChildren(...(slide ? [slide] : []));
  };
  show(0);

  return Object.freeze({
    get slideCount() { return deck.slides.length; },
    get currentSlideIndex() { return current; },
    async goToSlide(index: number): Promise<void> {
      if (index === current || !Number.isSafeInteger(index) || index < 0 || index >= deck.slides.length) return;
      show(index);
      container.scrollTop = 0;
      for (const listener of listeners) listener(Object.freeze({ kind: 'slide-change', index }));
    },
    searchText(query: string, options?: { matchCase?: boolean }): PptxTextSearchResult[] {
      const results: PptxTextSearchResult[] = [];
      if (!query) return results;
      const pattern = new RegExp(query.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'), options?.matchCase ? 'gu' : 'giu');
      for (const [slideIndex, shapes] of deck.slides.entries()) {
        for (const [shapeIndex, shape] of shapes.entries()) {
          const text = shapeText(shape);
          for (const match of text.matchAll(pattern)) {
            const start = Math.max(0, match.index - SEARCH_CONTEXT);
            const end = match.index + match[0].length;
            results.push({
              slideIndex,
              nodeId: String(shapeIndex),
              matchStart: match.index - start,
              matchEnd: end - start,
              text: text.slice(start, end + SEARCH_CONTEXT),
            });
            if (results.length >= MAX_SEARCH_RESULTS) return results;
          }
        }
      }
      return results;
    },
    async highlightSearchResult(result: PptxTextSearchResult) {
      unmark();
      if (result.slideIndex !== current) return null;
      const element = slide?.children[Number(result.nodeId)] as HTMLElement | undefined;
      if (!element) return null;
      element.style.outline = 'var(--lr-border-width-thick) solid var(--lr-color-warning)';
      marked = element;
      return Object.freeze({
        dispose() { if (marked === element) unmark(); },
      });
    },
    renderThumbnailToContainer(index: number, target: HTMLElement, options?: { width?: number }): ReturnType<PptxViewerAdapter['renderThumbnailToContainer']> {
      if (!Number.isSafeInteger(index) || index < 0 || index >= deck.slides.length) return null;
      const thumbnail = buildSlide(target.ownerDocument, deck, index);
      thumbnail.dataset['pptxThumbnail'] = '';
      thumbnail.style.width = `${options?.width ?? 96}px`;
      thumbnail.style.overflow = 'hidden';
      target.append(thumbnail);
      return Object.freeze({
        ready: Promise.resolve(),
        dispose() { thumbnail.remove(); },
      });
    },
    clearSearchHighlights: unmark,
    subscribe(listener: (event: PptxViewerAdapterEvent) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async setFitMode(mode: PptxFitMode): Promise<boolean> {
      fit = mode;
      applyView();
      return true;
    },
    async setZoom(value: number): Promise<boolean> {
      zoomPercent = value;
      applyView();
      return true;
    },
    destroy() {
      listeners.clear();
      unmark();
      slide = undefined;
      container.replaceChildren();
    },
  });
}
