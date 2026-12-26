import { expect, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { pageOverflow } from '../../test/scroll-lock-state.js';
import { lockScroll } from './scroll-lock.js';

/** Resolves whether pressing PageDown scrolled the top-level page. */
async function pageDownScrolls(): Promise<boolean> {
  window.scrollTo({ top: 0, behavior: 'instant' });
  (document.activeElement as HTMLElement | null)?.blur();
  await sendKeys({ press: 'PageDown' });
  await waitUntil(() => window.scrollY > 0, undefined, { timeout: 400 }).catch(() => undefined);
  const scrolled = window.scrollY > 0;
  // Let an animated key scroll finish, or it would carry on into the next check.
  let previous = -1;
  while (window.scrollY !== previous) {
    previous = window.scrollY;
    // wait-reason: sample the scroll position until two reads agree, so an animated scroll has ended
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return scrolled;
}

afterEach(() => {
  document.body.removeAttribute('style');
  document.documentElement.style.overflow = '';
  document.documentElement.style.paddingInlineEnd = '';
});

it('locks the page through the body, or through a root that owns the viewport overflow', async () => {
  const root = document.documentElement;
  const tall = document.createElement('div');
  tall.style.height = '5000px';
  document.body.append(tall);
  try {
    for (const [rootOverflow, bodyContain, expected] of [
      ['', '', ['', 'hidden']],
      ['auto', '', ['hidden', '']],
      ['', 'paint', ['hidden', '']],
    ] as const) {
      root.style.overflow = rootOverflow;
      document.body.style.contain = bodyContain;
      const release = lockScroll();
      try {
        expect([root.style.overflow, document.body.style.overflow]).to.deep.equal(expected);
        expect(await pageDownScrolls(), `locked ${rootOverflow}${bodyContain}`).to.equal(false);
      } finally {
        release();
      }
      expect([root.style.overflow, document.body.style.overflow]).to.deep.equal([rootOverflow, '']);
      expect(await pageDownScrolls(), `released ${rootOverflow}${bodyContain}`).to.equal(true);
    }
  } finally {
    tall.remove();
  }
});

it('restores the previous overflow value once released', () => {
  document.documentElement.style.overflow = 'auto';
  const release = lockScroll();
  expect(pageOverflow()).to.equal('hidden');
  release();
  expect(pageOverflow()).to.equal('auto');
});

it('only unlocks once every concurrent lock has released', () => {
  const releaseA = lockScroll();
  const releaseB = lockScroll();
  releaseA();
  expect(pageOverflow()).to.equal('hidden');
  releaseB();
  expect(pageOverflow()).to.equal('');
});

it('is a no-op if the same release function is called twice', () => {
  const releaseA = lockScroll();
  const releaseB = lockScroll();
  releaseA();
  releaseA();
  expect(pageOverflow()).to.equal('hidden');
  // Clean up the still-outstanding second lock — otherwise this test would
  // permanently leak an un-released lock into the shared module-level ref
  // count, silently breaking every test that runs after it in this file.
  releaseB();
});

it('preserves the latest external overflow write while nested locks retain ownership', async () => {
  const root = document.body;
  const releaseA = lockScroll();
  const releaseB = lockScroll();

  root.style.setProperty('overflow', 'scroll', 'important');
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  expect(root.style.overflow).to.equal('hidden');

  releaseA();
  expect(root.style.overflow).to.equal('hidden');
  releaseB();
  expect(root.style.overflow).to.equal('scroll');
  expect(root.style.getPropertyPriority('overflow')).to.equal('important');
});

it('flushes an external overflow write when the final release happens in the same task', () => {
  const root = document.body;
  const release = lockScroll();
  root.style.setProperty('overflow', 'clip', 'important');

  release();
  expect(root.style.overflow).to.equal('clip');
  expect(root.style.getPropertyPriority('overflow')).to.equal('important');
});

describe('scrollbar-width gutter compensation', () => {
  // This test environment (Playwright/Chromium via @web/test-runner-playwright)
  // launches Chromium with `--hide-scrollbars`, one of Playwright's own
  // default Chromium launch args (confirmed by inspecting the actual
  // launched process, and empirically: `document.documentElement.clientWidth`
  // equals `window.innerWidth` even when the page is forced to overflow
  // vertically — `scrollHeight` exceeds `clientHeight` and
  // `document.scrollingElement` is `<html>`, but no layout space is ever
  // reserved for a scrollbar). There is no way, from page content alone, to
  // make a real, space-consuming scrollbar appear here, so a test that
  // merely forces a tall body and checks `innerWidth - clientWidth > 0`
  // would silently no-op (assert nothing) in this sandbox.
  //
  // Instead, stub the real `documentElement.clientWidth` getter to report
  // what a genuine classic (non-overlay) scrollbar would: a value smaller
  // than `innerWidth` by a fixed, known amount. This exercises the actual
  // production code path (`(doc.defaultView?.innerWidth ?? 0) -
  // root.clientWidth`) and asserts against real `getComputedStyle`/`style`
  // reads — only the otherwise-unreliable browser measurement is stubbed,
  // not `lockScroll` itself.
  const root = document.documentElement;
  const FAKE_SCROLLBAR_WIDTH = 17;
  let originalDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    originalDescriptor = Object.getOwnPropertyDescriptor(root, 'clientWidth');
    Object.defineProperty(root, 'clientWidth', {
      configurable: true,
      get: () => window.innerWidth - FAKE_SCROLLBAR_WIDTH,
    });
  });

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(root, 'clientWidth', originalDescriptor);
    } else {
      delete (root as unknown as Record<string, unknown>)['clientWidth'];
    }
    root.style.paddingInlineEnd = '';
  });

  it('adds inline-end padding equal to the scrollbar width while locked, then restores it', () => {
    const beforePadding = getComputedStyle(root).paddingInlineEnd;
    const release = lockScroll();
    const lockedPadding = parseFloat(getComputedStyle(root).paddingInlineEnd);
    expect(lockedPadding).to.be.closeTo(FAKE_SCROLLBAR_WIDTH, 0.5);

    release();
    expect(root.style.paddingInlineEnd).to.equal('');
    expect(getComputedStyle(root).paddingInlineEnd).to.equal(beforePadding);
  });

  it('adds to (not replaces) a pre-existing padding-inline-end value', () => {
    root.style.paddingInlineEnd = '10px';
    const release = lockScroll();
    const lockedPadding = parseFloat(getComputedStyle(root).paddingInlineEnd);
    expect(lockedPadding).to.be.closeTo(10 + FAKE_SCROLLBAR_WIDTH, 0.5);
    release();
  });

  it('restores the exact prior padding-inline-end value, not just clears it', () => {
    root.style.paddingInlineEnd = '7px';

    const release = lockScroll();
    expect(root.style.paddingInlineEnd).to.not.equal('7px');

    release();
    expect(root.style.paddingInlineEnd).to.equal('7px');
  });

  it('preserves later external overflow and padding intent while keeping the lock applied', async () => {
    const release = lockScroll();
    root.style.setProperty('overflow', 'scroll', 'important');
    root.style.setProperty('padding-inline-end', '77px', 'important');

    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(root.style.overflow).to.equal('hidden');
    expect(parseFloat(root.style.paddingInlineEnd)).to.be.closeTo(77 + FAKE_SCROLLBAR_WIDTH, 0.5);

    release();
    expect(root.style.overflow).to.equal('scroll');
    expect(root.style.getPropertyPriority('overflow')).to.equal('important');
    expect(root.style.paddingInlineEnd).to.equal('77px');
    expect(root.style.getPropertyPriority('padding-inline-end')).to.equal('important');
  });

  it('keeps compensating when the root padding is externally reset to zero while locked', async () => {
    root.style.paddingInlineEnd = '12px';
    const release = lockScroll();
    root.style.setProperty('padding-inline-end', '0px');
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(parseFloat(root.style.paddingInlineEnd)).to.be.closeTo(FAKE_SCROLLBAR_WIDTH, 0.5);
    release();
    expect(root.style.paddingInlineEnd).to.equal('0px');
  });

  it('does not add padding when there is no scrollbar to compensate for', () => {
    Object.defineProperty(root, 'clientWidth', {
      configurable: true,
      get: () => window.innerWidth, // no scrollbar removed: full width already
    });
    const beforePadding = root.style.paddingInlineEnd;
    const release = lockScroll();
    expect(root.style.paddingInlineEnd).to.equal(beforePadding);
    release();
  });

  it('adds no padding when the root reserves a stable scrollbar gutter', function () {
    if (!CSS.supports('scrollbar-gutter', 'stable')) this.skip();
    for (const gutter of ['stable', 'stable both-edges']) {
      root.style.setProperty('scrollbar-gutter', gutter);
      const beforePadding = getComputedStyle(root).paddingInlineEnd;
      const release = lockScroll();
      try {
        expect(getComputedStyle(root).paddingInlineEnd, `${gutter}: the kept gutter already compensates`)
          .to.equal(beforePadding);
        expect(pageOverflow()).to.equal('hidden');
      } finally {
        release();
        root.style.removeProperty('scrollbar-gutter');
      }
    }
  });
});

it('locks scroll on a given target document instead of only the top-level document', () => {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  const iframeDoc = iframe.contentDocument!;
  const release = lockScroll(iframeDoc);
  expect(pageOverflow(iframeDoc)).to.equal('hidden');
  release();
  expect(pageOverflow(iframeDoc)).to.equal('');
  iframe.remove();
});

it('measures a foreign document scrollbar through that document\'s owner window', () => {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  const foreignWindow = iframe.contentWindow!;
  const foreignDocument = iframe.contentDocument!;
  const root = foreignDocument.documentElement;
  const widthDescriptor = Object.getOwnPropertyDescriptor(root, 'clientWidth');
  const ambientDescriptor = Object.getOwnPropertyDescriptor(window, 'getComputedStyle');
  const ownerDescriptor = Object.getOwnPropertyDescriptor(foreignWindow, 'getComputedStyle');
  const ambientGetComputedStyle = window.getComputedStyle.bind(window);
  const ownerGetComputedStyle = foreignWindow.getComputedStyle.bind(foreignWindow);
  let ambientCalls = 0;
  let ownerCalls = 0;
  Object.defineProperty(root, 'clientWidth', {
    configurable: true,
    get: () => foreignWindow.innerWidth - 17,
  });
  Object.defineProperty(window, 'getComputedStyle', {
    configurable: true,
    value(target: Element, pseudo?: string | null) {
      ambientCalls += 1;
      return ambientGetComputedStyle(target, pseudo);
    },
  });
  Object.defineProperty(foreignWindow, 'getComputedStyle', {
    configurable: true,
    value(target: Element, pseudo?: string | null) {
      ownerCalls += 1;
      return ownerGetComputedStyle(target, pseudo);
    },
  });

  try {
    const release = lockScroll(foreignDocument);
    release();
    expect(ambientCalls).to.equal(0);
    expect(ownerCalls).to.be.greaterThan(0);
  } finally {
    if (widthDescriptor) Object.defineProperty(root, 'clientWidth', widthDescriptor);
    else delete (root as unknown as Record<string, unknown>)['clientWidth'];
    if (ambientDescriptor) Object.defineProperty(window, 'getComputedStyle', ambientDescriptor);
    if (ownerDescriptor) Object.defineProperty(foreignWindow, 'getComputedStyle', ownerDescriptor);
    iframe.remove();
  }
});

it('ref-counts each document independently, so locking one does not affect another', () => {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  const iframeDoc = iframe.contentDocument!;

  const releaseTop = lockScroll();
  const releaseIframe = lockScroll(iframeDoc);

  expect(pageOverflow()).to.equal('hidden');
  expect(pageOverflow(iframeDoc)).to.equal('hidden');

  releaseIframe();
  expect(pageOverflow(iframeDoc)).to.equal('');
  expect(pageOverflow()).to.equal('hidden');

  releaseTop();
  expect(pageOverflow()).to.equal('');

  iframe.remove();
});

it('locks a document without a browsing context without measuring a scrollbar', () => {
  const ownerless = document.implementation.createHTMLDocument('ownerless');
  const release = lockScroll(ownerless);
  expect(pageOverflow(ownerless)).to.equal('hidden');
  expect(ownerless.documentElement.style.paddingInlineEnd).to.equal('');
  release();
  expect(pageOverflow(ownerless)).to.equal('');
});

it('locks nothing in a document without a root element', () => {
  const release = lockScroll(document.implementation.createDocument(null, ''));
  expect(() => release()).not.to.throw();
});

it('preserves single-axis inline overflow-x and overflow-y declarations across lock and unlock', () => {
  document.body.style.overflowX = 'clip';
  const releaseBody = lockScroll();
  expect(document.body.style.overflowX).to.equal('hidden');
  expect(document.body.style.overflowY).to.equal('hidden');
  releaseBody();
  expect(document.body.style.overflowX).to.equal('clip');
  expect(document.body.style.overflowY).to.equal('');

  document.body.removeAttribute('style');
  document.documentElement.style.overflowX = 'clip';
  document.documentElement.style.overflowY = 'auto';
  const releaseRoot = lockScroll();
  expect(document.documentElement.style.overflowX).to.equal('hidden');
  expect(document.documentElement.style.overflowY).to.equal('hidden');
  releaseRoot();
  expect(document.documentElement.style.overflowX).to.equal('clip');
  expect(document.documentElement.style.overflowY).to.equal('auto');

  document.documentElement.style.overflowX = '';
  document.documentElement.style.overflowY = '';
});
