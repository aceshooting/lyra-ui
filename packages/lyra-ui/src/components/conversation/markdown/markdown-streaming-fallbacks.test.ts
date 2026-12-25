import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-markdown.js';
import type { LyraMarkdown } from './markdown.class.js';
import { loadMarkdownDeps } from './markdown-loader.js';

const content = (el: LyraMarkdown): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;

async function streaming(source: string, mode: 'progressive' | 'full'): Promise<LyraMarkdown> {
  await loadMarkdownDeps();
  const el = await fixture<LyraMarkdown>(html`<lr-markdown streaming without-syntax-highlighting></lr-markdown>`);
  (el as unknown as { streamingRender: string }).streamingRender = mode;
  el.content = source;
  await el.updateComplete;
  await waitUntil(() => content(el).textContent!.includes('One'), 'the first block is rendered');
  return el;
}

describe('lr-markdown streaming without platform services', () => {
  it('keeps rendering appended text when the page has no animation frames to give', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'requestAnimationFrame')!;
    for (const mode of ['progressive', 'full'] as const) {
      const el = await streaming('One\n\n', mode);
      Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, writable: true, value: undefined });
      try {
        el.content = 'One\n\nTwo\n\n';
        await el.updateComplete;
        await waitUntil(() => content(el).textContent!.includes('Two'), `${mode} renders without frames`);
      } finally {
        Object.defineProperty(window, 'requestAnimationFrame', original);
      }
    }
  });

  it('paints quotes with marks and keeps them while more text streams in', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'Highlight');
    Object.defineProperty(window, 'Highlight', { configurable: true, writable: true, value: undefined });
    try {
      const el = await streaming('One quoted line\n\n', 'progressive');
      el.highlights = [{ id: 'q', anchor: { kind: 'text-quote', quote: 'quoted' } }] as LyraMarkdown['highlights'];
      await el.updateComplete;
      el.content = 'One quoted line\n\nTwo\n\n';
      await el.updateComplete;
      await waitUntil(() => content(el).textContent!.includes('Two'));
      el.streaming = false;
      await el.updateComplete;
      await waitUntil(() => content(el).querySelector('mark') !== null, 'the quote is marked once settled');
      expect(content(el).querySelector('mark')!.textContent).to.equal('quoted');
    } finally {
      if (original) Object.defineProperty(window, 'Highlight', original);
      else delete (window as { Highlight?: unknown }).Highlight;
    }
  });

  it('switches from progressive to complete text without losing the quote', async () => {
    const el = await streaming('One quoted line\n\nTwo\n\n', 'progressive');
    el.highlights = [{ id: 'q', anchor: { kind: 'text-quote', quote: 'quoted' } }] as LyraMarkdown['highlights'];
    await el.updateComplete;
    await nextFrame();
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'Two' })).to.equal(true);
    el.streaming = false;
    el.content = 'Replaced quoted text';
    await el.updateComplete;
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'quoted' })).to.equal(true);
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'Two' })).to.equal(false);
  });
});
