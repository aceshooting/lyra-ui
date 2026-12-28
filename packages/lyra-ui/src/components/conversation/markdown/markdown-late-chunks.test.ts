import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import '../../lr-markdown-core.js';
import type { LyraMarkdownCore } from './markdown-core.class.js';
import { setMarkdownRuntimeLoadersForTest } from './markdown-lazy-modules.js';
import { getMarkdownDepsIfLoaded, loadMarkdownDeps } from './markdown-loader.js';

const content = (el: LyraMarkdownCore): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
const mount = (text: string) => fixture<LyraMarkdownCore>(html`<lr-markdown-core without-syntax-highlighting .content=${text}></lr-markdown-core>`);

describe('Markdown whose code arrives late or not at all', () => {
  // First: it needs a page on which the sanitizer has not been loaded yet.
  it('renders Markdown once a missing sanitizer can be loaded, also in a view that was there before', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    expectDevWarning('lyra-markdown-dompurify-unavailable');
    expect(getMarkdownDepsIfLoaded() === undefined).to.equal(true);
    let online = false;
    let attempts = 0;
    __setDompurifyImporterForTesting(() => {
      attempts += 1;
      return online ? import('dompurify') : Promise.reject(new Error('chunk unavailable'));
    });
    try {
      const el = await mount('**one**');
      const other = await mount('**other**');
      await waitUntil(() => el.getAttribute('aria-busy') !== 'true' && other.getAttribute('aria-busy') !== 'true');
      expect(content(el).querySelector('strong') === null).to.equal(true);
      const failed = attempts;
      el.streaming = true;
      for (const text of ['**two', '**two**']) { el.content = text; await el.updateComplete; await nextFrame(); }
      expect(attempts, 'streamed tokens do not ask again').to.equal(failed);
      online = true;
      el.streaming = false;
      await waitUntil(() => content(el).querySelector('strong')?.textContent === 'two', 'settled content asks again');
      const loaded = attempts;
      other.content = '**adopted**';
      await other.updateComplete;
      expect(content(other).querySelector('strong')?.textContent).to.equal('adopted');
      expect(attempts).to.equal(loaded);
    } finally {
      __setDompurifyImporterForTesting(undefined);
    }
  });

  describe('with its parser', () => {
    before(() => loadMarkdownDeps());
    afterEach(() => setMarkdownRuntimeLoadersForTest());

    it('streams plain text, asks once for a missing progressive renderer and reports it', async () => {
      let attempts = 0;
      setMarkdownRuntimeLoadersForTest({ progressive: () => { attempts += 1; return Promise.reject(new Error('chunk unavailable')); } });
      const el = await mount('Before');
      let errors = 0;
      el.addEventListener('lr-render-error', () => { errors += 1; });
      el.streaming = true;
      for (const text of ['# H', '# H\n\n**a**', '# H\n\n**a** **b**', '# H\n\n**a** **b** c']) {
        el.content = text;
        await el.updateComplete;
        await nextFrame();
        await nextFrame();
      }
      expect(attempts).to.equal(1);
      expect(errors).to.equal(1);
      expect(content(el).textContent).to.contain('**b** c');
      el.streaming = false;
      await el.updateComplete;
      expect(content(el).querySelector('h1')?.textContent).to.equal('H');
      expect(content(el).querySelectorAll('strong').length).to.equal(2);

      setMarkdownRuntimeLoadersForTest();
      el.streaming = true;
      el.content = '# Next\n\n**a** b\n\nmore';
      await waitUntil(() => content(el).querySelector('h1')?.textContent === 'Next', 'the next stream is progressive again');
    });

    it('asks once per stream for a missing code header and reports it', async () => {
      const header = await import('./markdown-code-header.js');
      let attempts = 0;
      let online = false;
      setMarkdownRuntimeLoadersForTest({ codeHeader: () => { attempts += 1; return online ? Promise.resolve(header) : Promise.reject(new Error('chunk unavailable')); } });
      const el = await mount('Before');
      let errors = 0;
      el.addEventListener('lr-render-error', () => { errors += 1; });
      el.streaming = true;
      await el.updateComplete;
      el.codeBlockHeader = true;
      let text = '```js\n';
      for (const line of ['a\n', 'b\n', 'c\n', '```\n']) {
        el.content = text += line;
        await el.updateComplete;
        await nextFrame();
      }
      expect([attempts, errors]).to.deep.equal([1, 1]);
      online = true;
      el.streaming = false;
      await waitUntil(() => content(el).querySelector('[part="code-block-copy"]') !== null, 'settled content asks again');
      expect([attempts, errors]).to.deep.equal([2, 1]);
    });

    for (const arrives of [true, false]) it(`reports no selection of text that was replaced while the quote code ${arrives ? 'loads' : 'fails to load'}`, async () => {
      const quote = await import('./markdown-quote-runtime.js');
      const pending: Array<() => void> = [];
      setMarkdownRuntimeLoadersForTest({ quote: () => new Promise((resolve, reject) => { pending.push(() => { if (arrives) resolve(quote); else reject(new Error('offline')); }); }) });
      const el = await mount('Alpha beta');
      await waitUntil(() => content(el).querySelector('p') !== null);
      const selected: string[] = [];
      el.addEventListener('lr-text-select', (event) => { selected.push(event.detail.text); });
      const text = content(el).querySelector('p')!.firstChild!;
      const selection = window.getSelection()!;
      selection.setBaseAndExtent(text, 0, text, 5);
      document.dispatchEvent(new Event('selectionchange'));
      content(el).dispatchEvent(new Event('pointerup', { bubbles: true, composed: true }));
      await waitUntil(() => pending.length > 0, 'the selection asks for the quote code');
      el.content = 'Gamma delta';
      await el.updateComplete;
      for (const resolve of pending) resolve();
      await nextFrame();
      selection.removeAllRanges();
      expect(selected).to.deep.equal([]);
    });
  });
});
