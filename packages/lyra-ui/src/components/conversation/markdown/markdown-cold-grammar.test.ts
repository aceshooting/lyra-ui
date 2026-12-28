import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-markdown.js';
import type { LyraMarkdown } from '../../lr-markdown.js';

// Alone in its file: the C++ grammar must be prepared for the first time on this page.
it('colours a whole C++ line on the first use of its grammar', async function () {
  this.timeout(60_000);
  const code = 'template<typename T> std::vector<T> fn(T a) { return "end"; }';
  const el = await fixture<LyraMarkdown>(html`<lr-markdown .content=${`\`\`\`cpp\n${code}\n\`\`\``}></lr-markdown>`);
  const tokens = () => Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="code-block"] .line > span'));
  await waitUntil(() => tokens().length > 0, 'highlighted', { timeout: 45_000 });
  const colourOf = (text: string) => tokens().find((token) => token.textContent!.trim() === text)?.style.color;
  expect(colourOf('return')).to.be.a('string').and.equal(colourOf('template'));
  expect(colourOf('"end"')).to.be.a('string').and.not.equal(colourOf('return'));
});
