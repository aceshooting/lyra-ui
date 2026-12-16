import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { activeSvgContent } from './passive-svg.mjs';
import { packageDir } from './test-support.mjs';

const svg = body => `<?xml version="1.0"?>\n<!-- <script> in a comment is inert -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">${body}</svg>`;

test('accepts drawings, gradients and references inside the document', () => {
  assert.deepEqual(activeSvgContent(svg(
    '<defs><linearGradient id="a"><stop offset="0"/></linearGradient></defs><g><path fill="url(#a)" d=\'M0 0h1\'/><use href="#b"/></g>')), []);
});

for (const [label, body, expected] of [
  ['a script element', '<script>alert(1)</script>', /<script> element/u],
  ['an event handler', '<path onload="alert(1)" d="M0 0"/>', /onload handler/u],
  ['an upper-case event handler', '<path ONLOAD = \'alert(1)\'/>', /ONLOAD handler/u],
  ['embedded HTML', '<foreignObject></foreignObject>', /<foreignObject> element/u],
  ['a prefixed script element', '<x:script/>', /<x:script> element/u],
  ['a script link', '<use xlink:href="javascript:alert(1)"/>', /xlink:href reference/u],
  ['a data link', '<use href="data:image/svg+xml,x"/>', /href reference/u],
  ['a remote link', '<use href="https://example.com/a.svg#b"/>', /href reference/u],
  ['a remote paint', '<path fill="url( https://example.com/a)"/>', /fill reference/u],
  ['an escaped style', '<path style="fill:u\\72l(x)"/>', /style reference/u],
  ['an encoded link', '<use href="&#106;avascript:alert(1)"/>', /entity reference/u],
  ['an animated attribute', '<set attributeName="href" to="x"/>', /<set> element/u],
  ['another namespace', '<g xmlns:h="http://www.w3.org/1999/xhtml"/>', /xmlns:h namespace/u],
  ['a document type', '<!DOCTYPE svg>', /markup declaration/u],
  ['a stylesheet instruction', '<?xml-stylesheet href="x"?>', /markup declaration/u],
  ['an unquoted attribute', '<path onload=alert(1) />', /malformed <path> attributes/u],
  ['an unterminated tag', '<path d="M0 0', /malformed markup/u],
]) {
  test(`refuses ${label}`, () => assert.match(activeSvgContent(svg(body)).join('; '), expected));
}

test('every shipped vector, standard and detailed, is passive', () => {
  for (const directory of ['flags', 'flags/detailed']) {
    const files = readdirSync(join(packageDir, directory)).filter(name => name.endsWith('.svg'));
    assert.ok(files.length > 0, directory);
    for (const file of files) {
      assert.deepEqual(activeSvgContent(readFileSync(join(packageDir, directory, file), 'utf8')), [], `${directory}/${file}`);
    }
  }
});
