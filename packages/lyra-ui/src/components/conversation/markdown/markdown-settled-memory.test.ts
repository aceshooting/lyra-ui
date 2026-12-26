import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-markdown-core.js';
import type { LyraMarkdownCore } from './markdown-core.class.js';
import type { MarkdownFallbackCodeScanner } from './markdown-fallback-code.js';
import type { MarkdownProgressiveSession } from './markdown-progressive.js';

const section = (index: number) => `## Section number ${index}\n\nA paragraph that belongs to section ${index}.\n\n`;

async function stream(mode: 'plain' | 'progressive'): Promise<LyraMarkdownCore> {
  const el = await fixture<LyraMarkdownCore>(html`<lr-markdown-core streaming streaming-render=${mode}></lr-markdown-core>`);
  let content = '';
  for (let index = 0; index < 30; index++) {
    content += section(index);
    el.content = content;
    await el.updateComplete;
    // The parser loads on demand: go on once the first section went through the mode under test.
    if (index === 0 && mode === 'progressive') await waitUntil(() => el.shadowRoot!.querySelector('h2') !== null);
  }
  el.streaming = false;
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('h2').length === 30);
  return el;
}

describe('what a finished stream keeps', () => {
  it('keeps positions of the settled groups, not a cut of the source each group arrived in', async () => {
    const el = await stream('progressive');
    const session = (el as unknown as { progressiveSession: MarkdownProgressiveSession }).progressiveSession;
    expect(session.blocks.length).to.be.above(5);
    const own = session.blocks.flatMap((block) => Object.entries(block).filter(([, value]) => typeof value === 'string').map(([key]) => key));
    expect([...new Set(own)]).to.deep.equal(['html']);
    expect(session.blocks.map((block) => session.source.slice(block.start, block.end)).join('')).to.equal(el.content);
  });

  it('drops the plain-text scan once the document is rendered', async () => {
    const el = await stream('plain');
    const scanner = (el as unknown as { fallbackCode: MarkdownFallbackCodeScanner }).fallbackCode;
    expect(scanner.scannedCodeUnits).to.equal(0);
  });

  it('clears held preview state on suspend while keeping owned link definitions across resume', async () => {
    const el = await fixture<LyraMarkdownCore>(html`<lr-markdown-core streaming streaming-render="progressive"></lr-markdown-core>`);
    el.content = '[ref]: https://example.com/guide "Guide"\n\nFirst paragraph.\n\nUnfinished *tail';
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('p') !== null);
    const session = (el as unknown as { progressiveSession: MarkdownProgressiveSession }).progressiveSession;
    const internal = session as unknown as { lastPreview?: unknown };
    session.preview((source) => `${source}*`);
    expect(internal.lastPreview !== undefined).to.equal(true);
    el.streaming = false;
    await el.updateComplete;
    await waitUntil(() => internal.lastPreview === undefined);
    expect(internal.lastPreview).to.equal(undefined);
    expect(session.hasHeldMarkup).to.equal(false);

    // Resuming streaming after suspend still resolves previously declared reference definitions.
    el.streaming = true;
    el.content += '*\n\nSee [ref] now.\n\n';
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('a')?.getAttribute('href') === 'https://example.com/guide');
    expect(el.shadowRoot!.querySelector('a')?.getAttribute('title')).to.equal('Guide');
  });
});
