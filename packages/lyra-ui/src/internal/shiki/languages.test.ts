import { expect } from '@open-wc/testing';
import { bundledLanguages } from 'shiki';
import { loadShikiHighlighter, loadShikiLanguage } from './full.js';
import { highlightToHtml } from './tokenize.js';

// Not code of any one language, but every grammar runs all patterns of its top level on it.
const SAMPLE = `graph TD
const name = "text"; // note
# note
-- note
if (x > 1) { return [1, 2.5]; }
<a href="b">c</a>
key: value
@book{a, b = 1}
\\section{a} {{ a }} {% if a %} {template .a}
**bold** a\tb
吾有一數。曰三。
`;

it('loads every bundled language and highlights a sample with it', async function () {
  this.timeout(120_000);
  const highlighter = (await loadShikiHighlighter())!;
  const failed: string[] = [];
  const oneColour: string[] = [];
  for (const language of Object.keys(bundledLanguages)) {
    const markup = await loadShikiLanguage(highlighter, language) ? highlightToHtml(highlighter, SAMPLE, language) : null;
    if (markup === null) failed.push(language);
    else if (new Set(markup.match(/<span style="color:[^;]+/g)).size < 2) oneColour.push(language);
  }
  expect(failed, 'no language stays plain').to.deep.equal([]);
  expect(oneColour, 'languages that find only plain text in the sample').to.deep.equal([]);
});
