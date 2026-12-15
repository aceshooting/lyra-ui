import { expect, fixture, html } from '@open-wc/testing';
import { resolveCssLength } from './css-length.js';

const rootFontSizePx = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

afterEach(() => {
  document.documentElement.style.fontSize = '';
});

it('treats a bare number and an explicit px length as the same pixel value', () => {
  expect(resolveCssLength(900)).to.equal(900);
  expect(resolveCssLength('900')).to.equal(900);
  expect(resolveCssLength('900px')).to.equal(900);
  expect(resolveCssLength(56.25)).to.equal(resolveCssLength('56.25px'));
  expect(resolveCssLength('56.25')).to.equal(resolveCssLength('56.25px'));
});

it('resolves rem against the document root font size', () => {
  expect(resolveCssLength('56.25rem')).to.equal(56.25 * rootFontSizePx());
  expect(resolveCssLength('1rem')).to.equal(rootFontSizePx());
});

it('re-reads the root font size on every call so rem tracks zoom and base-size changes', () => {
  document.documentElement.style.fontSize = '16px';
  const before = resolveCssLength('10rem');
  expect(before).to.equal(160);

  document.documentElement.style.fontSize = '20px';
  const after = resolveCssLength('10rem');

  expect(after).to.equal(200);
  expect(after).to.not.equal(before);
});

it('resolves em against the host element own font size', async () => {
  const host = await fixture<HTMLElement>(html`<div style="font-size: 10px">host</div>`);
  expect(resolveCssLength('3em', { host })).to.equal(30);

  host.style.fontSize = '25px';
  expect(resolveCssLength('3em', { host })).to.equal(75);
});

it('falls back to the root font size for em when no host is supplied', () => {
  document.documentElement.style.fontSize = '16px';
  expect(resolveCssLength('3em')).to.equal(48);
  expect(resolveCssLength('3em')).to.equal(resolveCssLength('3rem'));
});

it('falls back to the root font size for em when the host has no computed style', () => {
  document.documentElement.style.fontSize = '16px';
  const detached = document.createElement('div');
  expect(resolveCssLength('2em', { host: detached })).to.equal(32);
});

it('resolves rem and em from the host owner document rather than the ambient document', async () => {
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  if (!frameDocument) throw new Error('The iframe document was unavailable.');
  const previousRootSize = frameDocument.documentElement.style.fontSize;
  try {
    frameDocument.documentElement.style.fontSize = '10px';
    const host = frameDocument.createElement('div');
    host.style.fontSize = '12px';
    frameDocument.body.append(host);
    expect(resolveCssLength('2rem', { host })).to.equal(20);
    expect(resolveCssLength('2em', { host })).to.equal(24);
  } finally {
    frameDocument.documentElement.style.fontSize = previousRootSize;
    frame.remove();
  }
});

it('fails closed for relative units when the host owner document has no browsing context', () => {
  const ownerless = document.implementation.createHTMLDocument('ownerless');
  const host = ownerless.createElement('div');
  host.style.fontSize = '20px';
  ownerless.body.append(host);
  expect(resolveCssLength('2rem', { host })).to.be.undefined;
  expect(resolveCssLength('2em', { host })).to.be.undefined;
  expect(resolveCssLength('2px', { host })).to.equal(2);
});

it('tolerates surrounding whitespace and unit casing', () => {
  expect(resolveCssLength('  900px  ')).to.equal(900);
  expect(resolveCssLength('\t56.25rem\n')).to.equal(resolveCssLength('56.25rem'));
  expect(resolveCssLength('900PX')).to.equal(900);
  expect(resolveCssLength('56.25REM')).to.equal(resolveCssLength('56.25rem'));
});

it('returns undefined for unset, empty, and unparseable values', () => {
  expect(resolveCssLength(undefined)).to.be.undefined;
  expect(resolveCssLength('')).to.be.undefined;
  expect(resolveCssLength('   ')).to.be.undefined;
  expect(resolveCssLength('auto')).to.be.undefined;
  expect(resolveCssLength('abc')).to.be.undefined;
  expect(resolveCssLength('NaN')).to.be.undefined;
  expect(resolveCssLength('px')).to.be.undefined;
  expect(resolveCssLength('900 px')).to.be.undefined;
  expect(resolveCssLength('900px 900px')).to.be.undefined;
  // Lit writes `null` back to a property whose attribute was removed, which the
  // declared signature doesn't include but callers really do hit at runtime.
  expect(resolveCssLength(null as unknown as undefined)).to.be.undefined;
});

it('returns undefined for non-finite numbers', () => {
  expect(resolveCssLength(Number.NaN)).to.be.undefined;
  expect(resolveCssLength(Number.POSITIVE_INFINITY)).to.be.undefined;
  expect(resolveCssLength(Number.NEGATIVE_INFINITY)).to.be.undefined;
});

it('resolves percentages only with an explicit reference size', () => {
  expect(resolveCssLength('50%')).to.be.undefined;
  expect(resolveCssLength('50%', { percentBase: 640 })).to.equal(320);
  expect(resolveCssLength('-12.5%', { percentBase: 80 })).to.equal(-10);
  expect(resolveCssLength('50%', { percentBase: Number.NaN })).to.be.undefined;
});

it('resolves viewport units against explicit dimensions without depending on the ambient realm', () => {
  const viewportBasis = { inlineSize: 1_200, blockSize: 800 };
  expect(resolveCssLength('25vw', { viewportBasis })).to.equal(300);
  expect(resolveCssLength('25vh', { viewportBasis })).to.equal(200);
});

it('resolves viewport units against a supplied Window or the live ambient viewport', () => {
  expect(resolveCssLength('50vw', { viewportBasis: window })).to.equal(window.innerWidth / 2);
  expect(resolveCssLength('50vh', { viewportBasis: window })).to.equal(window.innerHeight / 2);
  expect(resolveCssLength('80vw')).to.equal(window.innerWidth * 0.8);
  expect(resolveCssLength('80vh')).to.equal(window.innerHeight * 0.8);
});

it('returns undefined for unsupported CSS units and expressions', () => {
  expect(resolveCssLength('40ch')).to.be.undefined;
  expect(resolveCssLength('12pt')).to.be.undefined;
  expect(resolveCssLength('10cm')).to.be.undefined;
  expect(resolveCssLength('calc(1rem + 2px)')).to.be.undefined;
  expect(resolveCssLength('var(--lr-breakpoint)')).to.be.undefined;
});

it('resolves zero, signed, and fractional lengths faithfully', () => {
  document.documentElement.style.fontSize = '16px';
  expect(resolveCssLength(0)).to.equal(0);
  expect(resolveCssLength('0')).to.equal(0);
  expect(resolveCssLength('0px')).to.equal(0);
  expect(resolveCssLength('0rem')).to.equal(0);
  expect(resolveCssLength('+900px')).to.equal(900);
  expect(resolveCssLength('.5rem')).to.equal(8);
  // Negative lengths are resolved, not rejected: the helper reports what the
  // value means in pixels and leaves range policy to the caller.
  expect(resolveCssLength(-5)).to.equal(-5);
  expect(resolveCssLength('-5px')).to.equal(-5);
  expect(resolveCssLength('-2rem')).to.equal(-32);
});

it('preserves a zero computed font size for rem and em', async () => {
  document.documentElement.style.fontSize = '0px';
  expect(resolveCssLength('2rem')).to.equal(0);
  expect(resolveCssLength('3em')).to.equal(0);

  document.documentElement.style.fontSize = '20px';
  const host = await fixture(html`<div style="font-size:0"></div>`);
  expect(resolveCssLength('2em', { host })).to.equal(0);
  expect(resolveCssLength('2rem', { host })).to.equal(40);
});

it('returns undefined for a number too large to be a finite length', () => {
  expect(resolveCssLength(`${'9'.repeat(400)}px`)).to.be.undefined;
  expect(resolveCssLength(`${'9'.repeat(400)}rem`)).to.be.undefined;
  expect(resolveCssLength('900px')).to.equal(900);
});

it('leaves viewport units unresolved without a window or basis, and rejects a non-finite basis dimension', () => {
  const ownerless = document.implementation.createHTMLDocument('ownerless');
  const host = ownerless.createElement('div');
  ownerless.body.append(host);
  expect(resolveCssLength('10vw', { host })).to.be.undefined;
  expect(resolveCssLength('10vh', { host })).to.be.undefined;
  expect(resolveCssLength('10vw', { host, viewportBasis: { inlineSize: 500, blockSize: 100 } })).to.equal(50);

  expect(resolveCssLength('10vw', { viewportBasis: { inlineSize: Number.NaN, blockSize: 100 } })).to.be.undefined;
  expect(resolveCssLength('10vh', { viewportBasis: { inlineSize: 500, blockSize: Number.POSITIVE_INFINITY } })).to.be.undefined;
  expect(resolveCssLength('10vh', { viewportBasis: { inlineSize: 500, blockSize: 100 } })).to.equal(10);
});

it('returns undefined when unit scaling overflows a finite number to Infinity or -Infinity', async () => {
  document.documentElement.style.fontSize = '16px';
  const host = await fixture<HTMLElement>(html`<div style="font-size: 16px">host</div>`);
  const huge = `1${'0'.repeat(308)}`;
  expect(Number.isFinite(Number.parseFloat(huge))).to.equal(true);
  expect(resolveCssLength(`${huge}rem`)).to.be.undefined;
  expect(resolveCssLength(`-${huge}rem`)).to.be.undefined;
  expect(resolveCssLength(`${huge}em`, { host })).to.be.undefined;
  expect(resolveCssLength(`-${huge}em`, { host })).to.be.undefined;
  expect(resolveCssLength(`${huge}%`, { percentBase: 1_000 })).to.be.undefined;
  expect(resolveCssLength(`-${huge}%`, { percentBase: 1_000 })).to.be.undefined;
  expect(resolveCssLength(`${huge}vw`, { viewportBasis: { inlineSize: 1_000, blockSize: 1_000 } })).to.be.undefined;
  expect(resolveCssLength(`-${huge}vh`, { viewportBasis: { inlineSize: 1_000, blockSize: 1_000 } })).to.be.undefined;
});

it('reads host computed style only once when resolving em', async () => {
  const host = await fixture<HTMLElement>(html`<div style="font-size: 10px">host</div>`);
  const original = window.getComputedStyle;
  let hostReads = 0;
  window.getComputedStyle = function (element: Element, pseudoElt?: string | null): CSSStyleDeclaration {
    if (element === host) hostReads += 1;
    return original.call(window, element, pseudoElt);
  };
  try {
    expect(resolveCssLength('3em', { host })).to.equal(30);
    expect(hostReads).to.equal(1);
  } finally {
    window.getComputedStyle = original;
  }
});

it('fails closed when ownerDocument.documentElement is missing', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameDoc = frame.contentDocument!;
  const host = frameDoc.createElement('div');
  frameDoc.documentElement.remove();
  expect(frameDoc.documentElement === null).to.equal(true);
  expect(frameDoc.defaultView !== null).to.equal(true);
  expect(resolveCssLength('2rem', { host })).to.be.undefined;
  expect(resolveCssLength('2em', { host })).to.be.undefined;
});

it('treats a non-string, non-number value as unparseable instead of throwing', () => {
  for (const value of [true, {}, [], Symbol.iterator] as unknown[]) {
    expect(resolveCssLength(value as string)).to.equal(undefined);
  }
});
