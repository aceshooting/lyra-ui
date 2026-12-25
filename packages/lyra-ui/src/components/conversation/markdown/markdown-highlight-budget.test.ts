import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-markdown.js';
import type { LyraMarkdown } from '../../lr-markdown.js';

// Ten of these fences highlight to more than the 2 MiB page-wide cache holds.
const fence = (id: number): string => {
  let code = '';
  for (let line = 0; code.length < 7_900; line++) code += `const v${id}_${line} = call(${line}, "s${line}");\n`;
  return `\`\`\`js\n${code}\`\`\`\n`;
};
const fences = (count: number): string => Array.from({ length: count }, (_, id) => fence(id)).join('\n');
const highlighted = (el: LyraMarkdown): number =>
  [...el.shadowRoot!.querySelectorAll('pre')].filter((pre) => pre.querySelector('span[style]')).length;

/** Counts renders and stops passing them on past `limit`: an endless pass loop never yields, so without
 *  the stop it would hang the test page instead of failing. */
function countRenders(el: LyraMarkdown, limit = 12): () => number {
  const render = el.renderMarkdown.bind(el);
  let count = 0;
  el.renderMarkdown = () => { if (++count <= limit) render(); };
  return () => count;
}

async function settledRenders(renders: () => number): Promise<number> {
  let last = -1;
  await waitUntil(() => { const same = renders() === last && last > 0; last = renders(); return same; },
    'rendering settles', { interval: 700, timeout: 20_000 });
  return last;
}

for (const streamingRender of ['plain', 'progressive'] as const) {
  describe(`lr-markdown larger than the highlight cache (${streamingRender})`, function () {
    this.timeout(60_000);

    it('settles when a new element shows a document that is only partly cached', async () => {
      const content = fences(12);
      const first = await fixture<LyraMarkdown>(html`<lr-markdown .content=${content} .streamingRender=${streamingRender}></lr-markdown>`);
      await waitUntil(() => highlighted(first) > 0, 'the first element highlights', { timeout: 20_000 });
      const second = document.createElement('lr-markdown') as LyraMarkdown;
      const renders = countRenders(second);
      second.streamingRender = streamingRender;
      second.content = content;
      second.streaming = streamingRender === 'progressive';
      first.after(second);
      await second.updateComplete;
      second.streaming = false;
      expect(await settledRenders(renders)).to.be.at.most(4);
      expect(second.shadowRoot!.querySelectorAll('pre').length).to.equal(12);
      expect(highlighted(second)).to.be.greaterThan(5);
    });

    it('settles when a fence is appended to a document that fills the cache', async () => {
      const el = await fixture<LyraMarkdown>(html`<lr-markdown .content=${fences(8)} .streamingRender=${streamingRender}></lr-markdown>`);
      await waitUntil(() => highlighted(el) > 5, 'the document highlights', { timeout: 20_000 });
      const renders = countRenders(el);
      el.streaming = streamingRender === 'progressive';
      el.content = fences(11);
      await el.updateComplete;
      el.streaming = false;
      expect(await settledRenders(renders)).to.be.at.most(4);
      expect(highlighted(el)).to.be.greaterThan(5);
    });
  });
}
