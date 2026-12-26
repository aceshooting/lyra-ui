import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { sendKeys } from '@web/test-runner-commands';
import JSZip from 'jszip';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import type { PptxRendererModule, PptxViewerApi } from './pptx-loader.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function rels(entries: Array<[string, string, string]>): string {
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries
    .map(([id, type, target]) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
}

function notesPart(text: string): string {
  return `<p:notes xmlns:p="${P}" xmlns:a="${A}"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="n"/><p:cNvSpPr/>`
    + `<p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody>${text.split('\n')
      .map((line) => `<a:p><a:r><a:t>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a:t></a:r></a:p>`).join('')}`
    + '</p:txBody></p:sp></p:spTree></p:cSld></p:notes>';
}

/** A deck whose slides carry the given notes; `null` means the slide has no notes relationship. */
async function deck(notes: Array<string | null>): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('ppt/presentation.xml', `<p:presentation xmlns:p="${P}" xmlns:r="${R}"><p:sldIdLst>${notes
    .map((_text, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 1}"/>`).join('')}</p:sldIdLst></p:presentation>`);
  zip.file('ppt/_rels/presentation.xml.rels', rels(notes.map((_text, index) => [`rId${index + 1}`, 'slide', `slides/slide${index + 1}.xml`])));
  notes.forEach((text, index) => {
    zip.file(`ppt/slides/slide${index + 1}.xml`, `<p:sld xmlns:p="${P}"/>`);
    if (text === null) return;
    zip.file(`ppt/slides/_rels/slide${index + 1}.xml.rels`, rels([['rId1', 'notesSlide', `../notesSlides/notesSlide${index + 1}.xml`]]));
    zip.file(`ppt/notesSlides/notesSlide${index + 1}.xml`, notesPart(text));
  });
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

interface Calls {
  scroll: Array<ScrollIntoViewOptions | undefined>;
}

function install(
  el: LyraPptxViewer,
  options: { slideCount?: number; slidePaths?: string[] } = {},
): Calls {
  const calls: Calls = { scroll: [] };
  const module: PptxRendererModule = {
    PptxViewer: {
      open: async () => {
        const viewer = new EventTarget() as PptxViewerApi & { presentationData?: unknown };
        viewer.slideCount = options.slideCount ?? 3;
        viewer.currentSlideIndex = 0;
        viewer.goToSlide = async (index: number, scroll?: ScrollIntoViewOptions) => {
          calls.scroll.push(scroll);
          viewer.currentSlideIndex = index;
          viewer.dispatchEvent(new CustomEvent('slidechange', { detail: { index } }));
        };
        viewer.searchText = () => [];
        viewer.highlightSearchResult = async () => null;
        viewer.renderThumbnailToContainer = () => null;
        viewer.clearSearchHighlights = () => {};
        viewer.destroy = () => {};
        if (options.slidePaths) viewer.presentationData = { slides: options.slidePaths.map((slidePath) => ({ slidePath })) };
        return viewer;
      },
    },
    RECOMMENDED_ZIP_LIMITS: {} as never,
  };
  el.loadRenderer = async () => module;
  return calls;
}

async function open(el: LyraPptxViewer, bytes: ArrayBuffer): Promise<void> {
  const loaded = oneEvent(el, 'lr-load');
  el.data = bytes;
  await loaded;
  await el.updateComplete;
}

const part = (el: LyraPptxViewer, name: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

async function notesSettled(el: LyraPptxViewer): Promise<void> {
  await waitUntil(() => part(el, 'notes')?.getAttribute('aria-busy') === 'false', 'notes did not settle');
}

describe('lr-pptx-viewer speaker notes', () => {
  it('does not render notes unless with-notes is set', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    expect([el.withNotes, el.showNotes]).to.deep.equal([false, false]);
    expect([el.hasAttribute('with-notes'), el.hasAttribute('show-notes')]).to.deep.equal([false, false]);
    install(el, { slideCount: 1 });
    await open(el, await deck(['First']));
    expect(part(el, 'notes') === null).to.equal(true);
    // Reading notes does not need them shown.
    expect(await el.getSlideNotes()).to.equal('First');
    expect(part(el, 'notes') === null).to.equal(true);
  });

  it('shows the current slide notes as plain text in a labelled region and follows navigation', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes></lr-pptx-viewer>`);
    install(el);
    await open(el, await deck(['Open with <b>the</b> story\nSecond line', null, '']));
    await notesSettled(el);
    const region = part(el, 'notes')!;
    expect(region.getAttribute('role')).to.equal('region');
    const label = el.shadowRoot!.getElementById(region.getAttribute('aria-labelledby')!);
    expect(label?.textContent).to.equal('Speaker notes');
    const text = part(el, 'notes-text')!;
    expect(text.textContent).to.equal('Open with <b>the</b> story\nSecond line');
    expect(text.querySelector('b') === null).to.equal(true);
    expect(getComputedStyle(text).whiteSpace).to.equal('pre-wrap');

    await el.goToSlide(1);
    await el.updateComplete;
    expect(part(el, 'notes-text') === null).to.equal(true);
    expect(part(el, 'notes-empty')!.textContent).to.equal('This slide has no speaker notes.');
    await el.goToSlide(2);
    await el.updateComplete;
    expect(part(el, 'notes-empty') !== null).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('says that the notes code could not be loaded, and tries again on the next slide', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes></lr-pptx-viewer>`);
    install(el);
    const load = el.loadNotesReader;
    el.loadNotesReader = () => Promise.reject(new Error('chunk unavailable'));
    await open(el, await deck(['First', 'Second', null]));
    await waitUntil(() => part(el, 'notes-unavailable') !== null, 'the notes are unavailable');
    const message = part(el, 'notes-unavailable')!.textContent!;
    await waitUntil(() => [...sinkTexts('polite'), ...sinkTexts('assertive')].includes(message), 'the announcement');
    el.loadNotesReader = load;
    await el.goToSlide(1);
    await waitUntil(() => part(el, 'notes-text')?.textContent === 'Second', 'the notes arrive');
  });

  it('reads notes when with-notes is turned on after loading and keeps deprecated show-notes working with one warning', async () => {
    const usage = [{ tag: 'lr-pptx-viewer', kind: 'property', name: 'showNotes' }] as const;
    const canonicalWarnings = await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      install(el, { slideCount: 1 });
      await open(el, await deck(['Later']));
      el.withNotes = true;
      await el.updateComplete;
      expect([el.withNotes, el.showNotes, el.hasAttribute('with-notes'), el.hasAttribute('show-notes')]).to.deep.equal([
        true,
        true,
        true,
        false,
      ]);
      await notesSettled(el);
      expect(part(el, 'notes-text')!.textContent).to.equal('Later');
      el.withNotes = false;
      await el.updateComplete;
      expect([el.showNotes, el.hasAttribute('with-notes'), el.hasAttribute('show-notes')]).to.deep.equal([
        false,
        false,
        false,
      ]);
    });
    expect(canonicalWarnings.length).to.equal(0);

    const aliasWarnings = await captureDeprecationWarnings(usage, async () => {
      const legacy = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer show-notes></lr-pptx-viewer>`);
      install(legacy, { slideCount: 1 });
      await open(legacy, await deck(['Legacy notes']));
      await notesSettled(legacy);
      expect([legacy.withNotes, legacy.hasAttribute('with-notes')]).to.deep.equal([true, true]);
      expect(part(legacy, 'notes-text')!.textContent).to.equal('Legacy notes');
      legacy.withNotes = false;
      await legacy.updateComplete;
      expect(legacy.showNotes).to.equal(false);
      legacy.showNotes = true;
      await legacy.updateComplete;
      expect(legacy.withNotes).to.equal(true);
    });
    expect(aliasWarnings.length).to.equal(1);
    expect(aliasWarnings[0]!.message).to.contain('with-notes');
  });

  it('resolves getSlideNotes by zero-based index and null for invalid input or no presentation', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    expect(await el.getSlideNotes()).to.equal(null);
    install(el);
    await open(el, await deck(['Zero', null, 'Two']));
    expect(await el.getSlideNotes(2)).to.equal('Two');
    expect(await el.getSlideNotes(1)).to.equal('');
    expect(await el.getSlideNotes(3)).to.equal(null);
    expect(await el.getSlideNotes(-1)).to.equal(null);
    expect(await el.getSlideNotes(0.5)).to.equal(null);
  });

  it('shows the unavailable state when notes cannot be aligned with the rendered slides', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes></lr-pptx-viewer>`);
    install(el, { slideCount: 2 });
    let renderErrors = 0;
    el.addEventListener('lr-render-error', () => { renderErrors++; });
    await open(el, await deck(['Only one']));
    await notesSettled(el);
    expect(part(el, 'notes-unavailable')!.textContent).to.equal('Speaker notes for this slide could not be read.');
    expect(await el.getSlideNotes(0)).to.equal(null);
    expect(renderErrors).to.equal(0);
  });

  it('aligns notes by the renderer slide paths when it exposes them', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    install(el, { slideCount: 2, slidePaths: ['ppt/slides/slide2.xml', 'ppt/slides/slide1.xml'] });
    await open(el, await deck(['One', 'Two']));
    expect(await el.getSlideNotes(0)).to.equal('Two');
    expect(await el.getSlideNotes(1)).to.equal('One');
  });

  it('routes notes copy through strings overrides', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes .strings=${{
      pptxViewerNotesLabel: 'Notes orateur',
      pptxViewerNoNotes: 'Aucune note.',
    }}></lr-pptx-viewer>`);
    install(el, { slideCount: 1 });
    await open(el, await deck([null]));
    await notesSettled(el);
    expect(part(el, 'notes-label')!.textContent).to.equal('Notes orateur');
    expect(part(el, 'notes-empty')!.textContent).to.equal('Aucune note.');
  });

  it('caps the notes region with its token, scrolls it by keyboard and wraps long text at 320px', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size:320px">
      <lr-pptx-viewer with-notes style="--lr-pptx-viewer-notes-max-height: 3rem"></lr-pptx-viewer></div>`);
    const el = wrapper.querySelector('lr-pptx-viewer')!;
    install(el, { slideCount: 1 });
    await open(el, await deck([`${'x'.repeat(200)}\n${Array.from({ length: 20 }, (_line, index) => `Line ${index}`).join('\n')}`]));
    await notesSettled(el);
    const notes = part(el, 'notes')!;
    const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(Math.abs(notes.getBoundingClientRect().height - 3 * rootSize)).to.be.below(1);
    await waitUntil(() => notes.getAttribute('tabindex') === '0', 'overflowing notes got no tab stop');
    expect(notes.scrollWidth).to.be.at.most(notes.clientWidth + 1);
    expect(el.getBoundingClientRect().width).to.be.at.most(320);
  });

  it('resolves a pending notes read for a replaced deck to null and shows only the current notes', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    install(el, { slideCount: 1 });
    const [retired, current] = await Promise.all([deck(['Retired deck']), deck(['Current deck'])]);
    const firstLoad = oneEvent(el, 'lr-load');
    el.data = retired;
    await firstLoad;
    const pending = el.getSlideNotes(0);
    const nextLoad = oneEvent(el, 'lr-load');
    el.data = current;
    expect(await pending).to.equal(null);
    await nextLoad;
    el.withNotes = true;
    await el.updateComplete;
    await notesSettled(el);
    expect(part(el, 'notes-text')!.textContent).to.equal('Current deck');
    expect(await el.getSlideNotes(0)).to.equal('Current deck');
  });

  it('replaces notes with the next presentation and never shows the retired deck', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes></lr-pptx-viewer>`);
    install(el, { slideCount: 1 });
    await open(el, await deck(['Old deck']));
    await notesSettled(el);
    await open(el, await deck(['New deck']));
    await notesSettled(el);
    expect(part(el, 'notes-text')!.textContent).to.equal('New deck');
    expect(await el.getSlideNotes(0)).to.equal('New deck');
  });
});

/**
 * Headless engines do not grant element fullscreen without a real gesture, so these tests stand in
 * the platform's fullscreen element and notification; the viewer's own behaviour is real.
 */
function stubFullscreen(el: LyraPptxViewer): { enter(): void; exit(): void; exits: () => number; restore(): void } {
  let exits = 0;
  const ownExit = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, writable: true, value: async () => { exits++; } });
  const notify = () => el.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
  return {
    enter() {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => el });
      notify();
    },
    exit() {
      Reflect.deleteProperty(document, 'fullscreenElement');
      notify();
    },
    exits: () => exits,
    restore() {
      Reflect.deleteProperty(document, 'fullscreenElement');
      if (ownExit) Object.defineProperty(document, 'exitFullscreen', ownExit);
      else Reflect.deleteProperty(document, 'exitFullscreen');
    },
  };
}

describe('lr-pptx-viewer presenter fullscreen', () => {
  it('rejects with NotSupportedError and stays put when fullscreen is unavailable', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => false });
    let changes = 0;
    el.addEventListener('lr-fullscreen-change', () => { changes++; });
    try {
      expect(el.canRequestFullscreen()).to.equal(false);
      let name = '';
      await el.requestFullscreen().catch((error: Error) => { name = error.name; });
      expect(name).to.equal('NotSupportedError');
      expect(changes).to.equal(0);
      // Exiting while not fullscreen is a harmless no-op.
      await el.exitFullscreen();
    } finally {
      Reflect.deleteProperty(document, 'fullscreenEnabled');
    }
  });

  it('forwards fullscreen options to the platform and preserves its rejection', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const options: FullscreenOptions = { navigationUI: 'hide' };
    const denied = new TypeError('User activation required');
    const prototype = HTMLElement.prototype;
    const original = Object.getOwnPropertyDescriptor(prototype, 'requestFullscreen');
    const enabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    let calledOnViewer = false;
    let received: FullscreenOptions | undefined;
    try {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(prototype, 'requestFullscreen', {
        configurable: true,
        value(this: HTMLElement, request?: FullscreenOptions) {
          calledOnViewer = this === el;
          received = request;
          return Promise.reject(denied);
        },
      });
      const outcome = await el.requestFullscreen(options).then(() => undefined, (error: unknown) => error);
      expect(outcome).to.equal(denied);
      expect(calledOnViewer).to.equal(true);
      expect(received).to.equal(options);
    } finally {
      if (original) Object.defineProperty(prototype, 'requestFullscreen', original);
      else Reflect.deleteProperty(prototype, 'requestFullscreen');
      if (enabled) Object.defineProperty(document, 'fullscreenEnabled', enabled);
      else Reflect.deleteProperty(document, 'fullscreenEnabled');
    }
  });

  it('reports no fullscreen and rejects asynchronously on an engine without element fullscreen', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    let owner: object | null = HTMLElement.prototype;
    while (owner && !Object.hasOwn(owner, 'requestFullscreen')) owner = Object.getPrototypeOf(owner) as object | null;
    const descriptor = owner ? Object.getOwnPropertyDescriptor(owner, 'requestFullscreen') : undefined;
    try {
      if (owner) Reflect.deleteProperty(owner, 'requestFullscreen');
      expect(el.canRequestFullscreen()).to.equal(false);
      let name = '';
      let request: Promise<void> | undefined;
      expect(() => { request = el.requestFullscreen(); }).not.to.throw();
      await request!.catch((error: Error) => { name = error.name; });
      expect(name).to.equal('NotSupportedError');
    } finally {
      if (owner && descriptor) Object.defineProperty(owner, 'requestFullscreen', descriptor);
    }
    expect(el.canRequestFullscreen()).to.equal(document.fullscreenEnabled !== false);
    const detached = document.createElement('lr-pptx-viewer');
    expect(detached.canRequestFullscreen()).to.equal(false);
  });

  it('announces enter and exit, takes focus while presenting and returns it afterwards', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button>Present</button><lr-pptx-viewer></lr-pptx-viewer></div>`);
    const el = wrapper.querySelector('lr-pptx-viewer')!;
    const trigger = wrapper.querySelector('button')!;
    install(el);
    await open(el, await deck(['a', 'b', 'c']));
    const fullscreen = stubFullscreen(el);
    try {
      await focusByKeyboard(trigger);
      const entered = oneEvent(el, 'lr-fullscreen-change');
      fullscreen.enter();
      expect((await entered).detail).to.deep.equal({ fullscreen: true });
      await waitUntil(() => el.shadowRoot!.activeElement === part(el, 'base'), 'focus did not move into the viewer');
      const exited = oneEvent(el, 'lr-fullscreen-change');
      fullscreen.exit();
      expect((await exited).detail).to.deep.equal({ fullscreen: false });
      expect(document.activeElement === trigger).to.equal(true);
    } finally {
      fullscreen.restore();
    }
  });

  it('navigates slides with presenter keys only while fullscreen, and Escape exits', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    install(el, { slideCount: 4 });
    await open(el, await deck(['a', 'b', 'c', 'd']));
    const fullscreen = stubFullscreen(el);
    try {
      el.shadowRoot!.querySelector<HTMLElement>('[part="previous-button"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }),
      );
      await el.updateComplete;
      expect(el.page).to.equal(1);

      fullscreen.enter();
      await waitUntil(() => el.shadowRoot!.activeElement === part(el, 'base'));
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => el.page === 2);
      await sendKeys({ press: 'PageDown' });
      await waitUntil(() => el.page === 3);
      await sendKeys({ press: 'PageUp' });
      await waitUntil(() => el.page === 2);
      await sendKeys({ press: 'End' });
      await waitUntil(() => el.page === 4);
      await sendKeys({ press: 'ArrowRight' });
      await el.updateComplete;
      expect(el.page).to.equal(4);
      await sendKeys({ press: 'Home' });
      await waitUntil(() => el.page === 1);
      await sendKeys({ press: 'ArrowLeft' });
      await el.updateComplete;
      expect(el.page).to.equal(1);

      // Browser and system chords stay with the platform.
      const chord = new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, composed: true, cancelable: true });
      part(el, 'base')!.dispatchEvent(chord);
      await el.updateComplete;
      expect(el.page).to.equal(1);
      expect(chord.defaultPrevented).to.equal(false);

      await sendKeys({ press: 'Escape' });
      expect(fullscreen.exits()).to.equal(1);
    } finally {
      fullscreen.restore();
    }
  });

  it('swaps the horizontal arrows under right-to-left direction', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl"><lr-pptx-viewer></lr-pptx-viewer></div>`);
    const el = wrapper.querySelector('lr-pptx-viewer')!;
    install(el);
    await open(el, await deck(['a', 'b', 'c']));
    const fullscreen = stubFullscreen(el);
    try {
      fullscreen.enter();
      await waitUntil(() => el.shadowRoot!.activeElement === part(el, 'base'));
      await sendKeys({ press: 'ArrowLeft' });
      await waitUntil(() => el.page === 2);
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => el.page === 1);
    } finally {
      fullscreen.restore();
    }
  });

  it('reports leaving fullscreen when removed while presenting', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    install(el, { slideCount: 1 });
    await open(el, await deck(['a']));
    const fullscreen = stubFullscreen(el);
    const details: boolean[] = [];
    el.addEventListener('lr-fullscreen-change', (event) => { details.push(event.detail.fullscreen); });
    try {
      fullscreen.enter();
      el.remove();
      expect(details).to.deep.equal([true, false]);
      // A second notification for the same state is not repeated.
      fullscreen.exit();
      expect(details).to.deep.equal([true, false]);
    } finally {
      fullscreen.restore();
    }
  });

  it('is accessible while presenting', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes></lr-pptx-viewer>`);
    install(el, { slideCount: 2 });
    await open(el, await deck(['a', null]));
    await notesSettled(el);
    const fullscreen = stubFullscreen(el);
    try {
      fullscreen.enter();
      await waitUntil(() => el.shadowRoot!.activeElement === part(el, 'base'));
      expect(getComputedStyle(part(el, 'base')!).outlineStyle === 'auto').to.equal(false);
      await expect(el).to.be.accessible();
    } finally {
      fullscreen.restore();
    }
  });

  it('keeps focus on the viewer when there is nowhere to return it', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button>Present</button><button>Other</button><lr-pptx-viewer></lr-pptx-viewer></div>`);
    const el = wrapper.querySelector('lr-pptx-viewer')!;
    const [trigger, other] = [...wrapper.querySelectorAll('button')];
    install(el, { slideCount: 1 });
    await open(el, await deck(['a']));
    const fullscreen = stubFullscreen(el);
    try {
      await focusByKeyboard(trigger!);
      fullscreen.enter();
      await waitUntil(() => el.shadowRoot!.activeElement === part(el, 'base'));
      trigger!.remove();
      fullscreen.exit();
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement === part(el, 'base')).to.equal(true);
      expect(part(el, 'base')!.getAttribute('tabindex')).to.equal('-1');
      await focusByKeyboard(other!);
      await el.updateComplete;
      expect(part(el, 'base')!.hasAttribute('tabindex')).to.equal(false);
    } finally {
      fullscreen.restore();
    }
  });

  it('notices another element taking fullscreen over it and stops observing the document afterwards', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><div id="other"></div><lr-pptx-viewer></lr-pptx-viewer></div>`);
    const el = wrapper.querySelector('lr-pptx-viewer')!;
    const other = wrapper.querySelector<HTMLElement>('#other')!;
    install(el, { slideCount: 1 });
    await open(el, await deck(['a']));
    const fullscreen = stubFullscreen(el);
    const details: boolean[] = [];
    el.addEventListener('lr-fullscreen-change', (event) => { details.push(event.detail.fullscreen); });
    try {
      fullscreen.enter();
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => other });
      other.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
      expect(details).to.deep.equal([true, false]);
      // No longer presenting: a later document-level change is not observed.
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => el });
      other.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
      expect(details).to.deep.equal([true, false]);
    } finally {
      fullscreen.restore();
    }
  });

  it('leaves presenter mode when a shadow descendant takes fullscreen', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const fullscreen = stubFullscreen(el);
    const details: boolean[] = [];
    el.addEventListener('lr-fullscreen-change', (event) => { details.push(event.detail.fullscreen); });
    try {
      fullscreen.enter();
      const descendant = part(el, 'base')!;
      // The document retargets a fullscreen shadow descendant to the host.
      Object.defineProperty(el.shadowRoot!, 'fullscreenElement', { configurable: true, get: () => descendant });
      descendant.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
      expect(details).to.deep.equal([true, false]);
      await el.exitFullscreen();
      expect(fullscreen.exits()).to.equal(0);
    } finally {
      Reflect.deleteProperty(el.shadowRoot!, 'fullscreenElement');
      fullscreen.restore();
    }
  });

  it('re-syncs on a move, which ends fullscreen without notifying the element', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><section></section><lr-pptx-viewer></lr-pptx-viewer></div>`);
    const el = wrapper.querySelector('lr-pptx-viewer')!;
    install(el, { slideCount: 1 });
    await open(el, await deck(['a']));
    const fullscreen = stubFullscreen(el);
    const details: boolean[] = [];
    el.addEventListener('lr-fullscreen-change', (event) => { details.push(event.detail.fullscreen); });
    try {
      fullscreen.enter();
      Reflect.deleteProperty(document, 'fullscreenElement');
      wrapper.querySelector('section')!.append(el);
      expect(details).to.deep.equal([true, false]);
      expect(el.isConnected).to.equal(true);
    } finally {
      fullscreen.restore();
    }
  });

  it('scrolls to slides instantly under reduced motion and smoothly otherwise', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-pptx-viewer></lr-pptx-viewer></div>`);
    const el = wrapper.querySelector('lr-pptx-viewer')!;
    const calls = install(el);
    await open(el, await deck(['a', 'b', 'c']));
    await el.goToSlide(1);
    expect(calls.scroll.at(-1)).to.deep.equal({ behavior: 'smooth', block: 'center' });
    wrapper.setAttribute('data-lr-motion', 'reduce');
    await el.goToSlide(2);
    expect(calls.scroll.at(-1)).to.deep.equal({ behavior: 'instant', block: 'center' });
  });
});
