import { expect, fixture, html } from '@open-wc/testing';
import * as anchorTarget from './anchor-target.js';
import { hasExpandedTextSelection, observeTextSelection, textSelectionShadowRoots } from './text-selection-observer.js';
import type { TextSelectRect } from './document-anchors.js';

type SelectionStub = Partial<Selection> & {
  getComposedRanges?: (options: { shadowRoots: ShadowRoot[] }) => StaticRange[];
};

function stubProperty(target: object, key: string, value: unknown): () => void {
  const own = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, value });
  return () => {
    if (own) Object.defineProperty(target, key, own);
    else Reflect.deleteProperty(target, key);
  };
}

function legacySelection(range: Range | null, extra: SelectionStub = {}): SelectionStub {
  return {
    rangeCount: range ? 1 : 0,
    isCollapsed: range?.collapsed ?? true,
    getRangeAt: () => range!,
    ...extra,
  };
}

async function frames(count = 2): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}

async function shadowFixture(): Promise<{ host: HTMLElement; root: ShadowRoot; content: HTMLElement }> {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<p part="content">shadow selection text</p><p part="other">outside</p>';
  return { host, root, content: root.querySelector<HTMLElement>('[part="content"]')! };
}

function contentRange(content: Element): Range {
  const range = document.createRange();
  range.selectNodeContents(content.firstChild!);
  return range;
}

describe('observeTextSelection', () => {
  it('is not re-exported by the anchor-target barrel', () => {
    expect('observeTextSelection' in anchorTarget).to.equal(false);
  });

  it('lists the host and content shadow roots once each, and none for light-DOM content', async () => {
    const { host, root, content } = await shadowFixture();
    expect(textSelectionShadowRoots(host, content).length).to.equal(1);
    expect(textSelectionShadowRoots(host, content)[0] === root).to.equal(true);
    const page = await fixture<HTMLDivElement>(html`<div><span>light</span></div>`);
    expect(textSelectionShadowRoots(page, page.firstElementChild!).length).to.equal(0);
  });

  it('delivers a cancelled drag during capture and releases the document listeners', async () => {
    const page = await fixture<HTMLDivElement>(html`<div><span>Selected</span><button></button></div>`);
    const content = page.firstElementChild!;
    const outside = page.lastElementChild!;
    const selection = window.getSelection()!;
    const reports: string[] = [];
    const release = observeTextSelection(page, content, (_range, text) => reports.push(text));
    outside.addEventListener('pointercancel', event => event.stopPropagation());
    try {
      outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, button: 0 }));
      selection.removeAllRanges();
      selection.addRange(contentRange(content));
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(reports).to.deep.equal([]);
      outside.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
      expect(reports).to.deep.equal(['Selected']);
      release();
      const shorter = contentRange(content);
      shorter.setEnd(content.firstChild!, 3);
      selection.removeAllRanges();
      selection.addRange(shorter);
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(reports).to.deep.equal(['Selected']);
    } finally {
      release();
      selection.removeAllRanges();
    }
  });

  it('notifies every observer sharing a content root, and keeps the rest after one unsubscribes', async () => {
    const page = await fixture<HTMLDivElement>(html`<div><span>Shared</span></div>`);
    const content = page.firstElementChild!;
    const selection = window.getSelection()!;
    const reports: string[] = [];
    const releaseFirst = observeTextSelection(page, content, (_range, text) => reports.push(`first:${text}`));
    const releaseSecond = observeTextSelection(page, content, (_range, text) => reports.push(`second:${text}`));
    try {
      selection.removeAllRanges();
      selection.addRange(contentRange(content));
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(reports.sort()).to.deep.equal(['first:Shared', 'second:Shared']);
      releaseFirst();
      reports.length = 0;
      const shorter = contentRange(content);
      shorter.setEnd(content.firstChild!, 3);
      selection.removeAllRanges();
      selection.addRange(shorter);
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(reports).to.deep.equal(['second:Sha']);
    } finally {
      releaseFirst();
      releaseSecond();
      selection.removeAllRanges();
    }
  });

  it('routes a composed selection through the shadow root the content moved into after binding', async () => {
    const page = await fixture<HTMLDivElement>(html`<div></div>`);
    const content = document.createElement('p');
    content.textContent = 'moved text';
    page.append(content);
    const reports: string[] = [];
    const release = observeTextSelection(page, content, (_range, text) => reports.push(text));
    const later = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = later.attachShadow({ mode: 'open' });
    root.append(content);
    const seen: number[] = [];
    const restore = stubProperty(window, 'getSelection', () => ({
      ...legacySelection(null),
      getComposedRanges: (options: { shadowRoots: ShadowRoot[] }) => {
        seen.push(options.shadowRoots.length);
        if (!options.shadowRoots.includes(root)) return [];
        const range = contentRange(content);
        return [new StaticRange({ startContainer: range.startContainer, startOffset: range.startOffset, endContainer: range.endContainer, endOffset: range.endOffset })];
      },
    }));
    try {
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(reports).to.deep.equal(['moved text']);
    } finally {
      release();
      restore();
    }
  });

  it('reports synchronously from mouseup only when opted in, sharing the range de-duplication', async () => {
    const page = await fixture<HTMLDivElement>(html`<div><span>Opted in</span><span>Default</span></div>`);
    const [optedIn, plain] = [...page.children] as HTMLElement[];
    const reports: string[] = [];
    const releaseOptedIn = observeTextSelection(page, optedIn!, (_range, text) => reports.push(`in:${text}`),
      undefined, { mouseup: true });
    const releasePlain = observeTextSelection(page, plain!, (_range, text) => reports.push(`plain:${text}`));
    const selection = window.getSelection()!;
    try {
      selection.removeAllRanges();
      selection.addRange(contentRange(optedIn!));
      optedIn!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      expect(reports).to.deep.equal(['in:Opted in']);
      optedIn!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      optedIn!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      expect(reports.length, 'an unchanged range reports once').to.equal(1);
      selection.removeAllRanges();
      selection.addRange(contentRange(plain!));
      plain!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      expect(reports.length, 'mouseup is opt-in').to.equal(1);
      releaseOptedIn();
      selection.removeAllRanges();
      selection.addRange(contentRange(optedIn!));
      optedIn!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      expect(reports.length, 'release removes the mouseup listener').to.equal(1);
    } finally {
      releaseOptedIn();
      releasePlain();
      selection.removeAllRanges();
    }
  });

  it('reports the same text again after a selection of only whitespace', async () => {
    const page = await fixture<HTMLElement>(html`<p>one two</p>`);
    const reports: string[] = [];
    const text = page.firstChild!;
    let offsets: [number, number] = [0, 3];
    const release = observeTextSelection(page, page, (_range, value) => reports.push(value), undefined, {
      readRange: () => {
        const range = document.createRange();
        range.setStart(text, offsets[0]);
        range.setEnd(text, offsets[1]);
        return range;
      },
    });
    try {
      for (offsets of [[0, 3], [3, 4], [0, 3]] as [number, number][]) page.dispatchEvent(new PointerEvent('pointerup'));
      expect(reports).to.deep.equal(['one', 'one']);
    } finally {
      release();
    }
  });

  it('reads through a supplied range reader, failing closed when it throws or points elsewhere', async () => {
    const page = await fixture<HTMLDivElement>(html`<div><span>Reader text</span><b>elsewhere</b></div>`);
    const content = page.querySelector('span')!;
    let next: () => Range | null = () => contentRange(content);
    const reports: string[] = [];
    const release = observeTextSelection(page, content, (_range, text) => reports.push(text), undefined, {
      readRange: () => next(),
    });
    try {
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(reports).to.deep.equal(['Reader text']);
      next = () => { throw new Error('selection unavailable'); };
      content.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
      next = () => contentRange(content);
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(reports.length, 'an unreadable range resets the de-duplication').to.equal(2);
      next = () => contentRange(page.querySelector('b')!);
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      next = () => null;
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(reports.length).to.equal(2);
    } finally {
      release();
    }
  });

  it('retries the legacy shadow selection only when asked after the composed query yields no range', async () => {
    const { host, root, content } = await shadowFixture();
    const range = contentRange(content);
    const restoreView = stubProperty(window, 'getSelection', () => legacySelection(null, {
      getComposedRanges: () => [],
    }));
    const restoreShadow = stubProperty(root, 'getSelection', () => legacySelection(range));
    const reports: string[] = [];
    const releaseStrict = observeTextSelection(host, content, (_range, text) => reports.push(`strict:${text}`));
    const releaseFallback = observeTextSelection(host, content, (_range, text) => reports.push(`fallback:${text}`),
      undefined, { legacyFallback: true });
    try {
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(reports).to.deep.equal(['fallback:shadow selection text']);
    } finally {
      releaseStrict();
      releaseFallback();
      restoreShadow();
      restoreView();
    }
  });

  it('keeps a composed range and ignores a collapsed one when a legacy fallback is allowed', async () => {
    const { host, content } = await shadowFixture();
    const range = contentRange(content);
    let composed: StaticRange[] = [range];
    const restoreView = stubProperty(window, 'getSelection', () => legacySelection(null, {
      getComposedRanges: () => composed,
    }));
    const reports: string[] = [];
    const release = observeTextSelection(host, content, (_range, text) => reports.push(text), undefined, {
      legacyFallback: true,
    });
    try {
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      const collapsed = document.createRange();
      collapsed.setStart(content.firstChild!, 2);
      composed = [collapsed];
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(reports).to.deep.equal(['shadow selection text']);
    } finally {
      release();
      restoreView();
    }
  });

  it('reports no selection when the legacy range read throws', async () => {
    const page = await fixture<HTMLDivElement>(html`<div><span>Throwing range</span></div>`);
    const content = page.firstElementChild!;
    const restore = stubProperty(window, 'getSelection', () => legacySelection(contentRange(content), {
      getRangeAt: () => { throw new DOMException('gone', 'IndexSizeError'); },
    }));
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => { errors.push(event.message); };
    window.addEventListener('error', onError);
    let reports = 0;
    const release = observeTextSelection(page, content, () => { reports++; });
    try {
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(reports).to.equal(0);
      expect(errors).to.deep.equal([]);
    } finally {
      release();
      window.removeEventListener('error', onError);
      restore();
    }
  });

  it('routes nothing when the composed query throws during a document selection change', async () => {
    const { host, content } = await shadowFixture();
    const restore = stubProperty(window, 'getSelection', () => legacySelection(null, {
      getComposedRanges: () => { throw new TypeError('hostile selection'); },
    }));
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => { errors.push(event.message); };
    window.addEventListener('error', onError);
    let reports = 0;
    const release = observeTextSelection(host, content, () => { reports++; });
    try {
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(reports).to.equal(0);
      expect(errors).to.deep.equal([]);
    } finally {
      release();
      window.removeEventListener('error', onError);
      restore();
    }
  });

  it('still reports the bounded text when the selection geometry cannot be read', async () => {
    const page = await fixture<HTMLDivElement>(html`<div><span>Geometry fails</span></div>`);
    const content = page.firstElementChild!;
    const range = contentRange(content);
    Object.defineProperty(range, 'getClientRects', { configurable: true, value: () => { throw new Error('detached'); } });
    const reports: { text: string; rects: readonly TextSelectRect[] }[] = [];
    const release = observeTextSelection(page, content, (_range, text, rects) => reports.push({ text, rects }),
      undefined, { readRange: () => range });
    try {
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(reports.map(({ text }) => text)).to.deep.equal(['Geometry fails']);
      expect(reports[0]!.rects.length).to.equal(0);
      expect(Object.isFrozen(reports[0]!.rects)).to.equal(true);
    } finally {
      release();
    }
  });
});

describe('hasExpandedTextSelection', () => {
  it('returns true only for non-collapsed selections contained within root across shadow boundaries', async () => {
    const page = await fixture<HTMLDivElement>(html`<div><span id="inside">inside text</span><span id="outside">outside text</span></div>`);
    const inside = page.querySelector('#inside')!;
    const outside = page.querySelector('#outside')!;
    const selection = window.getSelection()!;
    try {
      selection.removeAllRanges();
      expect(hasExpandedTextSelection(inside, [])).to.equal(false);

      // Selection outside root must return false.
      selection.addRange(contentRange(outside));
      expect(hasExpandedTextSelection(inside, [])).to.equal(false);
      expect(hasExpandedTextSelection(outside, [])).to.equal(true);

      // Collapsed selection inside root must return false.
      selection.removeAllRanges();
      const collapsed = document.createRange();
      collapsed.setStart(inside.firstChild!, 2);
      collapsed.setEnd(inside.firstChild!, 2);
      selection.addRange(collapsed);
      expect(hasExpandedTextSelection(inside, [])).to.equal(false);

      // Non-collapsed selection inside shadow root returns true for content, false for sibling.
      const { host, root, content } = await shadowFixture();
      const other = root.querySelector('[part="other"]')!;
      const range = contentRange(content);
      const restore = stubProperty(window, 'getSelection', () => legacySelection(null, {
        getComposedRanges: () => [range],
      }));
      try {
        expect(hasExpandedTextSelection(content, [root])).to.equal(true);
        expect(hasExpandedTextSelection(host, [root])).to.equal(true);
        expect(hasExpandedTextSelection(other, [root])).to.equal(false);
      } finally {
        restore();
      }
    } finally {
      selection.removeAllRanges();
    }
  });

  it('returns false instead of throwing when selection APIs throw', async () => {
    const { host, root } = await shadowFixture();
    const restore = stubProperty(window, 'getSelection', () => legacySelection(null, {
      getComposedRanges: () => { throw new TypeError('hostile selection'); },
    }));
    try {
      expect(hasExpandedTextSelection(host, [root])).to.equal(false);
    } finally {
      restore();
    }
  });
});

it('keeps other observers working when one cannot list its shadow roots', async () => {
  const { host, root, content } = await shadowFixture();
  const texts: string[] = [];
  const broken = observeTextSelection(host, content, () => texts.push('broken'), () => { throw new Error('hostile'); });
  const working = observeTextSelection(host, content, (_range, text) => texts.push(text), () => [root]);
  const restore = stubProperty(window, 'getSelection', () => legacySelection(contentRange(content), {
    getComposedRanges: () => [new StaticRange({ startContainer: content.firstChild!, startOffset: 0, endContainer: content.firstChild!, endOffset: 6 })],
  }));
  try {
    document.dispatchEvent(new Event('selectionchange'));
    await frames();
    expect(texts).to.deep.equal(['shadow']);
  } finally {
    restore();
    broken();
    working();
  }
});
