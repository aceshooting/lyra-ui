import { expect } from '@open-wc/testing';
import { html, render } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { progressiveMarkdownBlocks } from './markdown-live-blocks.js';
import { streamingTailText } from '../../../internal/markdown-streaming-tail.js';

describe('streamingTailText', () => {
  it('refuses to bind outside a child position', () => {
    const host = document.createElement('div');

    expect(() => render(html`<p title=${streamingTailText('tail')}></p>`, host)).to.throw(
      'Streaming text requires a child part.',
    );
  });

  it('grows one text node in place, skips identical updates, and replaces when text diverges', () => {
    const host = document.createElement('div');
    const show = (text: string): Text => {
      render(html`<p>${streamingTailText(text)}</p>`, host);
      return [...host.querySelector('p')!.childNodes].find((node): node is Text => node.nodeType === Node.TEXT_NODE)!;
    };

    const first = show('Hel');
    const grown = show('Hello');
    expect(grown === first).to.equal(true);
    expect(grown.data).to.equal('Hello');

    const observer = new MutationObserver(() => {});
    observer.observe(host.querySelector('p')!, { characterData: true, childList: true, subtree: true });
    try {
      const unchanged = show('Hello');
      expect(unchanged === first).to.equal(true);
      expect(observer.takeRecords()).to.have.length(0);

      const extended = show('Hello!');
      expect(extended === first).to.equal(true);
      expect(extended.data).to.equal('Hello!');
      expect(observer.takeRecords()).to.have.length(1);
    } finally {
      observer.disconnect();
    }

    const diverged = show('Goodbye');
    expect(diverged === first).to.equal(true);
    expect(diverged.data).to.equal('Goodbye');
  });
});

describe('progressiveMarkdownBlocks', () => {
  it('clears pre-existing committed DOM content on first mount before inserting block parts', () => {
    const host = document.createElement('div');
    const show = (content: unknown): void => {
      render(html`<section>${content}</section>`, host);
    };
    show(unsafeHTML('<p class="stale">Fallback</p>'));
    expect(host.querySelector('.stale')?.textContent).to.equal('Fallback');

    const blocks = [{ html: '<p class="fresh">Block 0</p>' }];
    show(progressiveMarkdownBlocks(blocks, 1, 0));
    expect(host.querySelector('.stale') === null).to.equal(true);
    expect([...host.querySelectorAll('section p')].map((el) => el.textContent)).to.deep.equal(['Block 0']);
  });

  it('clamps out-of-range start indices without throwing or leaving sparse holes', () => {
    const host = document.createElement('div');
    const blocks = [{ html: '<p>One</p>' }];
    const show = (revision: number, start: number): void => {
      render(html`<section>${progressiveMarkdownBlocks(blocks, revision, start)}</section>`, host);
    };
    show(1, 0);
    const firstParagraph = host.querySelector('p')!;

    // Out-of-bounds positive start must clamp to parts.length so newly appended blocks render without holes.
    blocks.push({ html: '<p>Two</p>' }, { html: '<p>Three</p>' });
    show(2, 99);
    expect([...host.querySelectorAll('p')].map((el) => el.textContent)).to.deep.equal(['One', 'Two', 'Three']);
    expect(host.querySelector('p') === firstParagraph, 'earlier block keeps its DOM node').to.equal(true);

    // Negative start must clamp to 0 rather than indexing blocks[-1].
    blocks[0] = { html: '<p>One updated</p>' };
    show(3, -5);
    expect([...host.querySelectorAll('p')].map((el) => el.textContent)).to.deep.equal(['One updated', 'Two', 'Three']);

    // Shrinking removes trailing parts cleanly.
    blocks.length = 1;
    show(4, 1);
    expect([...host.querySelectorAll('p')].map((el) => el.textContent)).to.deep.equal(['One updated']);
  });
});
