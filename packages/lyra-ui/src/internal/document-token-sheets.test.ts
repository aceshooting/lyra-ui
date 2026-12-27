import { expect } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';
import { DOCUMENT_TOKEN_LAYER_ID, DOCUMENT_TOKEN_SENTINEL } from './document-tokens.generated.js';

// Which stylesheets of a page count as its token sheet. Either the sheet applies now and Lyra adds
// nothing, or Lyra adds its own copy: a page never ends up without tokens.

const MARK = `${DOCUMENT_TOKEN_SENTINEL}: ${DOCUMENT_TOKEN_LAYER_ID};`;
const ROOT = `:root { ${MARK} --lr-space-m: 7px; }`;
const OTHER = '.app { color: red; }';
const WIDE = '@media (min-width: 900px)';

interface Sheet {
  readonly css: string;
  /** Text of a sheet that `css` imports as `IMPORTED`. */
  readonly imported?: string;
  readonly media?: string;
  /** Reading the rules throws, as for a sheet of another origin. */
  readonly unreadable?: boolean;
}
/** Lyra's own copies while the page is narrow and while it is wide. */
type Copies = readonly [narrow: 0 | 1, wide: 0 | 1];
interface Look { readonly copies: number; readonly space: string }

/** Loads the token code in a new page with `sheet`, and looks at `widths` one after the other. */
function looks(sheet: Sheet, widths: readonly number[], expected: readonly number[], loaded: boolean): Promise<Look[]> {
  return inNewPage<Look[]>(`
    const { sheet, widths, expected, loaded, mark } = ${JSON.stringify({ sheet, widths, expected, loaded, mark: DOCUMENT_TOKEN_SENTINEL })};
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    window.frameElement.style.width = widths[0] + 'px';
    const tokens = await load('internal/document-tokens.ts');
    if (loaded) {
      const other = document.body.appendChild(document.createElement('iframe'));
      tokens.ensureLyraTokens(other.contentDocument.body);
      await tokens.lyraTokenLayerPending();
      other.remove();
    }
    const style = document.createElement('style');
    if (sheet.media) style.media = sheet.media;
    const url = sheet.imported && URL.createObjectURL(new Blob([sheet.imported], { type: 'text/css' }));
    style.textContent = url ? sheet.css.replace('IMPORTED', 'url("' + url + '")') : sheet.css;
    const ready = new Promise((resolve) => style.addEventListener('load', resolve, { once: true }));
    document.head.append(style);
    if (url) await ready;
    const rules = style.sheet;
    if (sheet.unreadable) Object.defineProperty(rules, 'cssRules', { get() { throw new DOMException('no access', 'SecurityError'); } });
    while (document.readyState !== 'complete') await pause(5);
    tokens.ensureLyraTokens(document.body);
    await tokens.lyraTokenLayerPending();
    const look = () => ({
      copies: document.adoptedStyleSheets.filter((own) => Array.from(own.cssRules).some((rule) => rule.cssText.includes(mark))).length,
      space: getComputedStyle(document.documentElement).getPropertyValue('--lr-space-m').trim(),
    });
    const result = [];
    for (let step = 0; step < widths.length; step++) {
      window.frameElement.style.width = widths[step] + 'px';
      await pause(60);
      for (let turn = 0; turn < 60 && look().copies !== expected[step]; turn++) await pause(25);
      result.push(look());
    }
    return result;
  `);
}

const always: Copies = [0, 0];
const never: Copies = [1, 1];
const whenWide: Copies = [1, 0];

const sheets: Record<string, readonly [Sheet, Copies]> = {
  'a root rule': [{ css: ROOT }, always],
  'a root rule far from the end': [{ css: `${ROOT} ${OTHER.repeat(6)}` }, always],
  'a root rule in :where()': [{ css: `:where(:root) { ${MARK} --lr-space-m: 7px; }` }, always],
  'a named layer with more rules': [{ css: `@layer tokens { ${OTHER} ${ROOT} ${OTHER} }` }, always],
  'a selector list that starts with the root': [{ css: `:root, :host, .app { ${MARK} --lr-space-m: 7px; }` }, always],
  'a layer named like a custom property': [{ css: `@layer --vendor { ${ROOT} }` }, always],
  'an anonymous layer with more rules': [{ css: `@layer { ${OTHER} ${ROOT} }` }, always],
  'layers in a layer': [{ css: `@layer a { @layer b { @layer { @layer c { ${OTHER} ${ROOT} } } } }` }, always],
  'a condition that holds': [{ css: `@supports (display: grid) { ${OTHER} ${ROOT} }` }, always],
  'a print rule before a root rule': [{ css: `@media print { ${ROOT} } ${ROOT}` }, always],
  'a print rule after a root rule': [{ css: `${ROOT} ${OTHER.repeat(3)} @media print { ${ROOT} }` }, always],
  'two media rules, one of which always matches': [{ css: `@media (max-width: 899px) { ${ROOT} } ${WIDE} { ${ROOT} }` }, always],
  'a media rule': [{ css: `${WIDE} { ${ROOT} }` }, whenWide],
  'a media rule with more rules': [{ css: `${WIDE} { ${OTHER} ${ROOT} ${OTHER} }` }, whenWide],
  'a media rule far from the end': [{ css: `${WIDE} { ${ROOT} } ${OTHER.repeat(6)}` }, whenWide],
  'a layer in a media rule': [{ css: `${WIDE} { @layer lr-theme { ${OTHER} ${ROOT} } }` }, whenWide],
  'a media rule in a layer': [{ css: `@layer lr-theme { ${WIDE} { ${ROOT} } }` }, whenWide],
  'a media rule in a media rule': [{ css: `@media screen { ${WIDE} { ${ROOT} } }` }, whenWide],
  'a media rule in a condition that holds': [{ css: `@supports (display: grid) { ${WIDE} { ${ROOT} } }` }, whenWide],
  'a media rule before a print rule': [{ css: `${WIDE} { ${ROOT} } @media print { ${ROOT} }` }, whenWide],
  'a media rule after a print rule': [{ css: `@media print { ${ROOT} } ${WIDE} { ${ROOT} }` }, whenWide],
  'a media attribute': [{ css: ROOT, media: '(min-width: 900px)' }, whenWide],
  'an import with a media query': [{ css: `@import IMPORTED (min-width: 900px);`, imported: ROOT }, whenWide],
  'an import with a media query before a print rule': [{ css: `@import IMPORTED (min-width: 900px); @media print { ${ROOT} }`, imported: ROOT }, whenWide],
  'an import of a media rule': [{ css: `@import IMPORTED;`, imported: `${WIDE} { ${OTHER} ${ROOT} }` }, whenWide],
  'an import for print': [{ css: `@import IMPORTED print;`, imported: ROOT }, never],
  'a print rule': [{ css: `@media print { ${ROOT} }` }, never],
  'a print rule in a media rule': [{ css: `${WIDE} { @media print { ${ROOT} } }` }, never],
  'a condition that does not hold': [{ css: `@supports (display: lyra-unknown) { ${ROOT} }` }, never],
  'keyframes': [{ css: `@keyframes app { from { ${MARK} } to { ${MARK} } }` }, never],
  'keyframes in a media rule': [{ css: `${WIDE} { @keyframes app { from { ${MARK} } } }` }, never],
  'keyframes in a layer': [{ css: `@layer app { @keyframes app { from { ${MARK} } } }` }, never],
  'a nested rule': [{ css: `.app { color: red; :root & { ${MARK} } }` }, never],
  'a rule for part of the page': [{ css: `.app { ${MARK} }` }, never],
  'a root rule with a further condition': [{ css: `:root.app { ${MARK} }` }, never],
  'a root rule in :where() with a further condition': [{ css: `:where(:root):not(.other) .app { ${MARK} }` }, never],
  'a rule that excludes the root': [{ css: `:not(.app, :root, .other) { ${MARK} }` }, never],
  // A selector other than the generators' own gets a second copy, even where it matches the root now.
  'an html rule': [{ css: `html { ${MARK} }` }, never],
  'a selector list with the root further on': [{ css: `:where(.app), :root { ${MARK} }` }, never],
  'a list with narrower forms of the root': [{ css: `:root.app, .other :root, :root[lang="x"] { ${MARK} }` }, never],
  'an attribute whose text names html': [{ css: `[data-tags="css, html, js"] { ${MARK} }` }, never],
  'an attribute whose text names the root': [{ css: `[data-x="a, :root, b"] { ${MARK} }` }, never],
  'a container rule': [{ css: `@container (min-width: 1px) { ${ROOT} }` }, never],
  'a scope rule': [{ css: `@scope (.app) { ${ROOT} }` }, never],
};

describe('document token layer: which stylesheet provides it', () => {
  for (const [name, [sheet, [narrow, wide]]] of Object.entries(sheets)) {
    for (const loaded of [false, true]) {
      it(`${name}, ${loaded ? 'with the token code loaded before' : 'on a page that has loaded'}`, async () => {
        const runs: (readonly [number[], number[]])[] = [[[600, 1000, 600], [narrow, wide, narrow]], [[1000, 600, 1000], [wide, narrow, wide]]];
        for (const [widths, expected] of narrow === wide ? runs.slice(0, 1) : runs) {
          const seen = await looks(sheet, widths, expected, loaded);
          expect(seen.map((look) => look.copies), `own copies at ${widths.join(', ')} px`).to.deep.equal(expected);
          for (const [step, look] of seen.entries()) {
            if (expected[step] === 0) expect(look.space, 'the sheet of the page applies').to.equal('7px');
            else expect(look.space, 'the page has tokens').not.to.equal('');
          }
        }
      }).timeout(20_000);
    }
  }

  for (const loaded of [false, true]) {
    it(`supplies tokens while a sheet that cannot be read does not match, ${loaded ? 'with the token code loaded before' : 'on a page that has loaded'}`, async () => {
      const seen = await looks({ css: `@layer lr-theme { ${ROOT} }`, media: '(min-width: 900px)', unreadable: true }, [1000, 600, 1000, 600], [0, 1, 0, 1], loaded);
      const [own, page] = [{ copies: 1, space: '0.75rem' }, { copies: 0, space: '7px' }];
      expect(seen).to.deep.equal([page, own, page, own]);
    });
  }
});

/** For the page scripts: `lookAt(document)`, `connect()`, and `width()`, which waits for the expected copies. */
const PAGE = `
  const { root, other, mark } = ${JSON.stringify({ root: ROOT, other: OTHER, mark: DOCUMENT_TOKEN_SENTINEL })};
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const tokens = await load('internal/document-tokens.ts');
  const lookAt = (doc) => ({
    copies: doc.adoptedStyleSheets.filter((own) => ((text) => text.includes(mark) && text.length > 2000)(Array.from(own.cssRules, (rule) => rule.cssText).join(''))).length,
    space: doc.defaultView.getComputedStyle(doc.documentElement).getPropertyValue('--lr-space-m').trim(),
  });
  const connect = async (doc = document) => { tokens.ensureLyraTokens(doc.body); await tokens.lyraTokenLayerPending(); await pause(20); };
  const width = async (value, copies, frame = window.frameElement) => {
    frame.style.width = value + 'px';
    await pause(60);
    for (let turn = 0; turn < 40 && lookAt(frame.contentDocument).copies !== copies; turn++) await pause(25);
    return lookAt(frame.contentDocument);
  };
  while (document.readyState !== 'complete') await pause(5);
`;
const OWN: Look = { copies: 1, space: '0.75rem' };
const PAGES: Look = { copies: 0, space: '7px' };

describe('document token layer: a remembered stylesheet that changes', () => {
  it('supplies tokens after a sheet got other rules while its media query did not match', async () => {
    const seen = await inNewPage<Look[]>(`${PAGE}
      const sheet = new CSSStyleSheet({ media: '(min-width: 900px)' });
      sheet.replaceSync(root);
      document.adoptedStyleSheets = [sheet];
      window.frameElement.style.width = '1000px';
      await connect();
      const seen = [await width(1000, 0), await width(600, 1)];
      sheet.replaceSync(other);
      tokens.adoptLyraTokens(document);
      seen.push(await width(1000, 1));
      sheet.replaceSync(root);
      tokens.adoptLyraTokens(document);
      seen.push(await width(1000, 0));
      return seen;
    `);
    expect(seen).to.deep.equal([PAGES, OWN, OWN, PAGES]);
  });

  it('supplies tokens after an import got other rules while its media query did not match', async () => {
    const seen = await inNewPage<Look[]>(`${PAGE}
      const style = document.createElement('style');
      style.textContent = '@import url("' + URL.createObjectURL(new Blob([root], { type: 'text/css' })) + '") (min-width: 900px);';
      const ready = new Promise((resolve) => style.addEventListener('load', resolve, { once: true }));
      document.head.append(style);
      await ready;
      window.frameElement.style.width = '1000px';
      await connect();
      const seen = [await width(1000, 0), await width(600, 1)];
      const imported = style.sheet.cssRules[0].styleSheet;
      imported.deleteRule(0);
      imported.insertRule(other);
      tokens.adoptLyraTokens(document);
      seen.push(await width(1000, 1));
      return seen;
    `);
    expect(seen).to.deep.equal([PAGES, OWN, OWN]);
  });

  for (const loaded of [false, true]) {
    it(`supplies tokens at the next connect after the rules of the page's sheet went, ${loaded ? 'with' : 'without'} the token code loaded`, async () => {
      const seen = await inNewPage<Look[]>(`${PAGE}
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(root);
        document.adoptedStyleSheets = [sheet];
        await connect();
        ${loaded ? 'tokens.adoptLyraTokens(document); await pause(200);' : ''}
        const seen = [lookAt(document)];
        sheet.replaceSync(other);
        await connect();
        seen.push(lookAt(document));
        return seen;
      `);
      expect(seen).to.deep.equal([PAGES, OWN]);
    });
  }

  for (const beside of [false, true]) {
    it(`supplies tokens at the next connect after a sheet that cannot be read was removed${beside ? ', beside another one that stays' : ''}`, async () => {
      const seen = await inNewPage<Look[]>(`${PAGE}
        const add = (text) => {
          const style = document.head.appendChild(document.createElement('style'));
          style.textContent = text;
          Object.defineProperty(style.sheet, 'cssRules', { get() { throw new DOMException('no access', 'SecurityError'); } });
          return style;
        };
        ${beside ? 'add(other);' : ''}
        const style = add(root);
        await connect();
        await pause(200);
        await connect();
        const seen = [lookAt(document)];
        style.remove();
        await connect();
        seen.push(lookAt(document));
        return seen;
      `);
      expect(seen).to.deep.equal([PAGES, OWN]);
    });
  }

  it('does not read all rules again at each connect', async () => {
    const reads = await inNewPage<number[]>(`${PAGE}
      await connect();
      const rules = '.a { color: red; }'.repeat(300);
      const result = [];
      for (const text of [rules, '@layer app { ' + rules + root + ' }', '@layer app { ' + root + rules + ' }']) {
        const host = document.body.appendChild(document.createElement('div'));
        const shadow = host.attachShadow({ mode: 'open' });
        shadow.innerHTML = '<style>' + text + '</style><section class="lr-dark"><b></b></section>';
        const start = async () => { tokens.ensureLyraTokens(shadow.querySelector('b')); await pause(20); };
        await start();
        const type = Object.getOwnPropertyDescriptor(CSSRule.prototype, 'type');
        let count = 0;
        Object.defineProperty(CSSRule.prototype, 'type', { ...type, get() { count++; return type.get.call(this); } });
        await start();
        Object.defineProperty(CSSRule.prototype, 'type', type);
        result.push(count);
      }
      return result;
    `);
    for (const count of reads) expect(count).to.be.below(20);
  });

  it('finds a token sheet whose query matched while its application root was out of the document', async () => {
    const seen = await inNewPage<number[]>(`${PAGE}
      window.frameElement.style.width = '600px';
      const host = document.body.appendChild(document.createElement('div'));
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = '<style>@media (min-width: 900px) { ' + root + ' }</style><section class="lr-dark"><b></b></section>';
      const start = async () => { tokens.ensureLyraTokens(shadow.querySelector('b')); await tokens.lyraTokenLayerPending(); await pause(20); };
      await start();
      const seen = [shadow.adoptedStyleSheets.length];
      host.remove();
      window.frameElement.style.width = '1000px';
      await pause(200);
      document.body.append(host);
      await start();
      return [...seen, shadow.adoptedStyleSheets.length];
    `);
    expect(seen).to.deep.equal([1, 0]);
  });

  it('watches the media query again in the next document of the same frame', async () => {
    const seen = await inNewPage<Look[]>(`${PAGE}
      const frame = document.body.appendChild(document.createElement('iframe'));
      const seen = [];
      for (const title of ['first', 'second']) {
        frame.style.width = '1000px';
        const ready = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
        frame.src = URL.createObjectURL(new Blob(['<!doctype html><title>' + title + '</title><style>@media (min-width: 900px) { ' + root + ' }</style><body></body>'], { type: 'text/html' }));
        await ready;
        await connect(frame.contentDocument);
        seen.push(await width(1000, 0, frame), await width(600, 1, frame), await width(1000, 0, frame));
      }
      return seen;
    `);
    expect(seen).to.deep.equal([PAGES, OWN, PAGES, PAGES, OWN, PAGES]);
  });
});
