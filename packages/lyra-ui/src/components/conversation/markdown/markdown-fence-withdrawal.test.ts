import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-markdown.js';
import type { LyraMarkdown } from './markdown.class.js';
import type { MarkdownFenceContent, MarkdownFenceRenderer } from '../../../internal/markdown-render-types.js';
import { markdownFenceOutputFor } from './markdown-fence-controller.js';
import { loadMarkdownDeps } from './markdown-loader.js';

const SOURCE = '```chart\nvalue\n```';
const block = (el: LyraMarkdown): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="code-block"]')!;
const output = (el: LyraMarkdown): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('[data-lr-fence-output]');

async function mount(chart: MarkdownFenceRenderer): Promise<LyraMarkdown> {
  await loadMarkdownDeps();
  const el = await fixture<LyraMarkdown>(html`
    <lr-markdown without-syntax-highlighting .content=${SOURCE} .fenceRenderers=${{ chart }}></lr-markdown>`);
  await el.updateComplete;
  return el;
}

describe('lr-markdown fence output that is withdrawn', () => {
  it('returns to the code block when the renderer stops producing output', async () => {
    const el = await mount(() => html`<button>Open chart</button>`);
    expect(block(el).hidden).to.equal(true);
    expect(markdownFenceOutputFor(block(el).querySelector('code')!.firstChild) === output(el)).to.equal(true);

    el.fenceRenderers = { chart: () => null };
    await el.updateComplete;
    expect(output(el) === null).to.equal(true);
    expect(block(el).hidden).to.equal(false);
    expect(markdownFenceOutputFor(block(el)) === null).to.equal(true);
    expect(markdownFenceOutputFor(null) === null).to.equal(true);
  });

  it('moves focus from withdrawn output to the code block', async () => {
    const el = await mount(() => html`<button>Open chart</button>`);
    output(el)!.shadowRoot!.querySelector('button')!.focus();
    el.fenceRenderers = { chart: () => null };
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === block(el)).to.equal(true);
  });

  it('withdraws earlier output when the replacing renderer fails', async () => {
    const el = await mount(() => html`<p>Chart</p>`);
    expect(output(el) !== null).to.equal(true);
    let failures = 0;
    el.addEventListener('lr-render-error', () => { failures++; });
    el.fenceRenderers = { chart: () => { throw new Error('broken'); } };
    await el.updateComplete;
    expect(output(el) === null).to.equal(true);
    expect(block(el).hidden).to.equal(false);
    expect(failures).to.equal(1);
  });

  it('drops a deferred result that a newer renderer superseded', async () => {
    let finish!: (value: MarkdownFenceContent) => void;
    const el = await mount(() => new Promise<MarkdownFenceContent>((resolve) => { finish = resolve; }));
    expect(output(el) === null).to.equal(true);
    el.fenceRenderers = { chart: () => html`<p>Newer</p>` };
    await el.updateComplete;
    finish(html`<p>Older</p>`);
    await aTimeout(0);
    expect(output(el)!.shadowRoot!.textContent!.trim()).to.equal('Newer');
  });

  it('reports deferred content that cannot be rendered', async () => {
    let failures = 0;
    const el = await mount(() => new Promise((resolve) => setTimeout(() => resolve(Object.create(null)), 0)));
    el.addEventListener('lr-render-error', () => { failures++; });
    await waitUntil(() => failures === 1, 'the failure is reported');
    expect(block(el).hidden).to.equal(false);
  });
});
