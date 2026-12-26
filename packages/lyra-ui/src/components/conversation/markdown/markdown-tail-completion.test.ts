import { expect } from '@open-wc/testing';
import { completeStreamingMarkdown } from './markdown-tail-completion.js';

const complete = (source: string, options: Partial<{ gfm: boolean; math: boolean }> = {}): string =>
  completeStreamingMarkdown(source, { gfm: true, math: false, ...options });

const cases: Record<string, readonly (readonly [source: string, shown: string])[]> = {
  'closes emphasis, strikethrough and code spans': [
    ['a **bold te', 'a **bold te**'],
    ['a **bold ', 'a **bold** '],
    ['a **bold*', 'a **bold**'],
    ['a **bold** b', 'a **bold** b'],
    ['a ***both', 'a ***both***'],
    ['a *one **two', 'a *one **two***'],
    ['a ~~gone', 'a ~~gone~~'],
    ['a `co', 'a `co`'],
    ['a ``co`', 'a ``co``'],
    ['**a `co', '**a `co`**'],
    ['- item\n- **bo', '- item\n- **bo**'],
    ['| a | b |\n| - | - |\n| **x** | *y', '| a | b |\n| - | - |\n| **x** | *y*'],
  ],
  'holds back a run that shows nothing yet': [
    ['a *', 'a '],
    ['a **', 'a '],
    ['a ** b', 'a ** b'],
    ['a `', 'a '],
    ['2 * 3', '2 * 3'],
    ['snake_case', 'snake_case'],
    ['a\\', 'a'],
    ['a \\*b', 'a \\*b'],
  ],
  'shows the words of an unfinished link and never half an address': [
    ['see [the do', 'see the do'],
    ['see [the docs](https://exa', 'see the docs'],
    ['see [**the** docs](https://exa', 'see **the** docs'],
    ['see [the docs](https://example.com)', 'see [the docs](https://example.com)'],
    ['see [1] and', 'see [1] and'],
    ['see ![alt](https://exa', 'see '],
    ['see https://exa', 'see https:\\//exa'],
    ['see https://example.com now', 'see https://example.com now'],
  ],
  'holds back half a tag': [
    ['a <', 'a '],
    ['a <span cla', 'a '],
    ['a <b>x', 'a <b>x'],
    ['a < b', 'a < b'],
  ],
  'waits for the text of a new line of block markup': [
    ['text\n-', 'text\n'],
    ['text\n- ', 'text\n'],
    ['text\n\n1.', 'text\n\n'],
    ['text\n\n##', 'text\n\n'],
    ['- [ ', ''],
    ['- [x] do', '- [x] do'],
    ['text\n\n---\n', 'text\n\n---\n'],
    ['text\n\n``', 'text\n\n'],
  ],
  'waits for the delimiter row of a table': [
    ['| a | b', ''],
    ['text\n\n| a | b |\n', 'text\n\n'],
    ['| a | b |\n| -', ''],
    ['| a | b |\n| - | - |\n', '| a | b |\n| - | - |\n'],
    ['| a | b |\n| - | - |\n| x', '| a | b |\n| - | - |\n| x'],
  ],
  'leaves code alone': [
    ['- a\n  ```js\n  x **y', '- a\n  ```js\n  x **y'],
    ['- a\n  ```j', '- a\n'],
    ['- a\n  ```js\n  x\n  ``', '- a\n  ```js\n  x\n'],
  ],
};

for (const [name, rows] of Object.entries(cases)) {
  it(name, () => {
    for (const [source, shown] of rows) expect(complete(source), JSON.stringify(source)).to.equal(shown);
  });
}

it('holds back an unfinished formula but not a price', () => {
  const math = { math: true };
  expect(complete('so $x^2 +', math)).to.equal('so ');
  expect(complete('so $$\nx^2', math)).to.equal('so ');
  expect(complete('so $x^2$ and', math)).to.equal('so $x^2$ and');
  expect(complete('costs $5 or', math)).to.equal('costs $5 or');
  expect(complete('so $x^2 +')).to.equal('so $x^2 +');
});

it('shows a construct that stays unfinished for too long as written', () => {
  const long = 'x'.repeat(2100);
  expect(complete(`a <b ${long}`)).to.equal(`a <b ${long}`);
  expect(complete(`a $$${long}`, { math: true })).to.equal(`a $$${long}`);
});

it('leaves tables and strikethrough alone without GitHub extensions', () => {
  expect(complete('| a | b', { gfm: false })).to.equal('| a | b');
  expect(complete('a ~~b', { gfm: false })).to.equal('a ~~b');
});

it('reads a long run of spaces, addresses or backticks in one pass', () => {
  const gap = ' '.repeat(3000);
  for (const source of [`a\n${gap}x`, `- a\n- ${gap}x`, `a\n> ${gap}x`, `a ${'www.'.repeat(20_000)} b`, `\`a ${'``'.repeat(10_000)}b`]) {
    const start = performance.now();
    complete(source);
    expect(performance.now() - start, `${source.length} characters`).to.be.lessThan(500);
  }
  expect(complete(`a\n${gap}x`)).to.equal(`a\n${gap}x`);
});
