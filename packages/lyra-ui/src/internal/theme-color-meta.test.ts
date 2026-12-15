import { expect, oneEvent } from '@open-wc/testing';
import { syncThemeColorMeta } from './theme-color-meta.js';

const surfaces = { shadcn: ['#fefefe', '#121212'] };

it('leaves a detached server document without a browsing context untouched', () => {
  const doc = document.implementation.createHTMLDocument('Server document');
  syncThemeColorMeta(doc, surfaces, true);
  expect(doc.head.querySelectorAll('meta[name="theme-color"]').length).to.equal(0);
});

it('resolves a late stylesheet in an independent parser realm and ignores pending paints after release', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    doc.open();
    doc.write('<!doctype html><head><meta name="theme-color" media="(orientation: portrait)" content="#123456"></head><body>');
    const root = doc.documentElement;
    root.setAttribute('data-lr-look', 'host-look');
    root.setAttribute('data-lr-mode', 'dark');
    syncThemeColorMeta(doc, surfaces, true);
    const owned = doc.querySelector<HTMLMetaElement>('meta[data-lr-theme-color]')!;
    expect(owned.content).to.equal('rgb(18, 18, 18)');
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'data:text/css,' + encodeURIComponent(':root { --lr-theme-color-surface-default: rgb(47 63 79); }');
    const loadedSheet = oneEvent(link, 'load');
    doc.head.append(link);
    await loadedSheet;
    expect(owned.content).to.equal('rgb(47, 63, 79)');
    owned.remove();
    root.style.setProperty('--lr-theme-color-surface-default', 'red');
    const finished = oneEvent(frame, 'load');
    doc.close();
    await finished;
    expect(owned.content).to.equal('rgb(47, 63, 79)');
    expect(doc.head.querySelector('meta')!.content).to.equal('#123456');
  } finally { frame.remove(); }
});

it('uses the system appearance before a host supplies CSS and degrades when media or color resolution is unavailable', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    const view = frame.contentWindow!;
    const expected = view.matchMedia('(prefers-color-scheme: dark)').matches ? 'rgb(18, 18, 18)' : 'rgb(254, 254, 254)';
    syncThemeColorMeta(doc, surfaces);
    expect(doc.head.querySelector('meta')!.content).to.equal(expected);
    // An isolated document view with a partial CSSOM, as in a server-side DOM renderer.
    const computed = view.getComputedStyle.bind(view);
    Object.defineProperty(view, 'matchMedia', { configurable: true, value: undefined });
    Object.defineProperty(view, 'getComputedStyle', { configurable: true, value: (element: Element) => {
      const style = computed(element);
      return element.localName === 'meta' ? Object.create(style, { backgroundColor: { value: '' } }) : style;
    } });
    syncThemeColorMeta(doc, surfaces);
    expect(doc.head.querySelector('meta')!.content).to.equal('#fefefe');
  } finally { frame.remove(); }
});

it('reads the latest managed token attribute during deferred first-paint callbacks instead of a stale closure', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    doc.open();
    doc.write('<!doctype html><head></head><body>');
    syncThemeColorMeta(doc, surfaces, true, '--lr-token-initial');
    const owned = doc.querySelector<HTMLMetaElement>('meta[data-lr-theme-color]')!;
    // A subsequent call switches the active token before the stylesheet or DOMContentLoaded fires.
    syncThemeColorMeta(doc, surfaces, false, '--lr-token-updated');
    expect(owned.getAttribute('data-lr-theme-color-token')).to.equal('--lr-token-updated');

    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'data:text/css,' + encodeURIComponent(
      ':root { --lr-token-initial: rgb(11 22 33); --lr-token-updated: rgb(44 55 66); --lr-color-surface: rgb(77 88 99); }',
    );
    const loadedSheet = oneEvent(link, 'load');
    doc.head.append(link);
    await loadedSheet;
    expect(owned.content).to.equal('rgb(44, 55, 66)');

    // Clearing the token before DOMContentLoaded/load falls back to --lr-color-surface rather than stale --lr-token-initial.
    syncThemeColorMeta(doc, surfaces, false, null);
    const finished = oneEvent(frame, 'load');
    doc.close();
    await finished;
    expect(owned.hasAttribute('data-lr-theme-color-token')).to.equal(false);
    expect(owned.content).to.equal('rgb(77, 88, 99)');
  } finally {
    frame.remove();
  }
});
