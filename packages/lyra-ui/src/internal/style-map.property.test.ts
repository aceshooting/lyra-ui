import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { styleMap } from './style-map.js';

/** The directive's server-side `render()`. */
function serialize(info: Record<string, string>): string {
  const result = styleMap(info) as unknown as { _$litDirective$: new (part: unknown) => { render(value: unknown): unknown } };
  return String(new result._$litDirective$({ type: 1, name: 'style', strings: ['', ''] }).render(info));
}

// Fragments that start, end or disguise CSS tokens, joined without separators.
const FRAGMENTS = ['url(', 'URL(', 'url', 'src(', 'var(', '(', ')', '[', ']', '{', '}', '"', "'", ';', ':', ',', ' ', '\t', '\n', '\r', '\f',
  '\\', '/', '*', '/*', '*/', '//', '#', '@', '-', '--', '-->', '<!--', '+', '.', '%', '!', '1', '1e', 'a', 'u+', '\u00a0', '\u00d7', '\u00e9', '\u2028'];

const anyFragments = fc.array(fc.constantFrom(...FRAGMENTS), { maxLength: 9 }).map((parts) => parts.join(''));

/** Parses a serialized style attribute in the browser and reports whether `color: blue` survived alone. */
function survives(text: string): boolean {
  const element = document.createElement('div');
  element.setAttribute('style', text);
  return element.style.color === 'blue' && [...element.style].every((property) => property === '--a' || property === 'color');
}

it('detects a breakout with the browser parser', () => {
  expect(survives('--a:url(a.png);color:blue;')).to.equal(true);
  expect(survives("--a:url(a'b) ');color:blue;")).to.equal(false);
  expect(survives('--a:#url([);color:blue;')).to.equal(false);
});

it('never serializes a value that changes how the browser reads the next declaration', async () => {
  let kept = 0;
  await fc.assert(fc.property(anyFragments, (value) => {
    const text = serialize({ '--a': value, color: 'blue' });
    if (text.startsWith('--a:')) kept += 1;
    expect(survives(text), JSON.stringify(value)).to.equal(true);
  }), propertyRuns(5_000));
  expect(kept, 'the property also covers accepted values').to.be.greaterThan(250);
});

it('agrees with the browser for every short url() body and look-alike', () => {
  // Every body of up to five of the characters that end, open or disguise a url token: five is the
  // shortest breakout, `a')')`. The two quote characters behave alike, so one stands for both.
  let bodies = [''];
  const all = [...bodies];
  for (let length = 1; length <= 5; length++) {
    bodies = bodies.flatMap((body) => ['a', ')', "'", '(', '[', ' '].map((character) => body + character));
    all.push(...bodies);
  }
  const broken: string[] = [];
  let kept = 0;
  for (const opener of ['url(', '#url(', '@url(', '-url(', '1url(', '1.url(', '\u00d7url(', '\u00e9url(', 'url (']) {
    for (const body of all) {
      const text = serialize({ '--a': opener + body, color: 'blue' });
      if (!text.startsWith('--a:')) continue;
      kept += 1;
      if (!survives(text)) broken.push(opener + body);
    }
  }
  expect(broken.slice(0, 10)).to.deep.equal([]);
  expect(kept, 'valid url values are kept').to.be.greaterThan(500);
});
