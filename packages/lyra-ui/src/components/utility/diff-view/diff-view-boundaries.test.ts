import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import '../../lr-diff-view.js';
import type { LyraDiffView } from './diff-view.class.js';

const part = (el: LyraDiffView, selector: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(selector)!;

describe('lr-diff-view boundaries', () => {
  it('paints no highlight for an anchor of another kind and keeps resolving line ranges', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'a\nb'} .newText=${'a\nc'}
      .highlights=${[{ id: 'page', anchor: { kind: 'page', page: 1 } }, { id: 'line', anchor: { kind: 'line-range', start: 1 } }]}></lr-diff-view>`);
    expect(el.shadowRoot!.querySelectorAll('[part="line-highlight-action"]').length).to.equal(1);
    expect(await el.scrollToAnchor('line')).to.equal(true);
  });

  it('renders plain text when its grammars are an array rather than a map', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view language="json" .oldText=${'{"a":1}'} .newText=${'{"a":2}'}></lr-diff-view>`);
    Reflect.set(el, 'languages', [{ name: 'json' }]);
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('[part="line"]')].map(line => line.textContent?.trim()))
      .to.deep.equal(['- {"a":1}', '+ {"a":2}']);
    expect(el.shadowRoot!.querySelectorAll('[part="line"] span[style]').length).to.equal(0);
  });

  it('applies its height cap to the notice shown for an oversized diff', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view max-lines="2" max-height="48px" .oldText=${'a\nb\nc\nd'} .newText=${'a'}></lr-diff-view>`);
    expect(part(el, '[part="limit"]').textContent).to.equal('Diff is too large to display.');
    expect(part(el, '[part="base"]').style.getPropertyValue('--lr-diff-view-max-height')).to.equal('48px');
  });

  it('does not copy after copying was switched off in the same task', async () => {
    const written: string[] = [];
    await withClipboard({ writeText: async (text: string) => { written.push(text); } }, async () => {
      const el = await fixture<LyraDiffView>(html`<lr-diff-view copyable .oldText=${'a'} .newText=${'b'}></lr-diff-view>`);
      let copies = 0;
      el.addEventListener('lr-copy', () => { copies += 1; });
      const button = part(el, '[part="copy-button"]');
      button.click();
      await waitUntil(() => copies === 1, 'the enabled button did not copy');
      button.click();
      await waitUntil(() => copies === 2, 'the enabled button did not copy again');
      written.length = 0;
      el.copyable = false;
      button.click();
      await el.updateComplete;
      expect(written).to.deep.equal([]);
      expect(copies).to.equal(2);
    });
  });

  it('reports no matches for a search superseded by a newer one', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'alpha\nbeta'} .newText=${'alpha\nbeta\nalphabet'}></lr-diff-view>`);
    const superseded = el.search('beta');
    const current = el.search('alpha');
    expect(await superseded).to.equal(0);
    expect(await current).to.equal(2);
    expect(await el.search('beta')).to.equal(1);
    expect(part(el, '[data-active-match]').textContent).to.include('beta');
  });

  it('brings earlier and later matches of a capped split diff back into its block range', async () => {
    const lines = Array.from({ length: 40 }, (_, index) => (index === 3 ? 'x'.repeat(400) : `line ${index}${index === 1 || index === 38 ? ' needle' : ''}`));
    const el = await fixture<LyraDiffView>(html`<lr-diff-view layout="split" max-height="60px"
      .oldText=${lines.join('\n')} .newText=${[...lines.slice(0, -1), 'changed'].join('\n')}></lr-diff-view>`);
    const base = part(el, '[part="base"]');
    const inRange = (): boolean => {
      const match = el.shadowRoot!.querySelector('[data-active-match]')!.getBoundingClientRect();
      const port = base.getBoundingClientRect();
      return match.top >= port.top - 1 && match.bottom <= port.bottom + 1;
    };
    expect(await el.search('needle')).to.equal(2);
    expect(inRange()).to.equal(true);
    expect(await el.searchNext()).to.equal(true);
    expect(base.scrollTop).to.be.greaterThan(0);
    expect(inRange()).to.equal(true);
    const bottom = base.scrollTop;
    expect(await el.searchPrevious()).to.equal(true);
    expect(base.scrollTop).to.be.lessThan(bottom);
    expect(inRange()).to.equal(true);
  });
});

it('searches with the case rules of the viewer locale', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view locale="en" .oldText=${'TITLE'} .newText=${'TITLE two'}></lr-diff-view>`);
  // Turkish and Azeri lower-case I to a dotless letter; a longer code such as `trv` is another language.
  for (const [locale, matches] of [['en', 2], ['tr', 0], ['tr-TR', 0], ['az-Latn', 0], ['trv', 2]] as const) {
    expectLocaleFallback(locale, ['diffViewLabel', 'viewerSearchNoMatches', 'viewerSearchMatchCount', 'viewerSearchActiveMatch']);
    el.locale = locale;
    await el.updateComplete;
    expect(await el.search('title'), locale).to.equal(matches);
  }
});
