import assert from 'node:assert/strict';
import test from 'node:test';
import { SaxesParser } from 'saxes';
import {
  MAX_SVG_USE_CLONES,
  MAX_SVG_USE_DEPTH,
  evaluateSvgReferenceCost,
  extractSvgStyleFragmentIds,
  recordSvgElement,
  withinSvgReferenceLimits,
  type SvgNodeRecord,
} from './svg-reference-limits.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function stripCssComments(css: string): string {
  let out = '', index = 0;
  while (index < css.length) {
    const start = css.indexOf('/*', index);
    if (start === -1) return out + css.slice(index);
    out += css.slice(index, start);
    const end = css.indexOf('*/', start + 2);
    if (end === -1) return out;
    index = end + 2;
  }
  return out;
}

function parseSvg(body: string): { root: SvgNodeRecord; styleIds: string[] } {
  const xml = `<svg xmlns="${SVG_NS}" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`;
  const stack: SvgNodeRecord[] = [];
  const styleBuffers: string[][] = [];
  const styleIds: string[] = [];
  let root: SvgNodeRecord | null = null;
  const parser = new SaxesParser({ xmlns: true });
  parser.on('opentag', node => {
    const record = recordSvgElement(node.local, node.uri === SVG_NS, Object.values(node.attributes), stripCssComments);
    if (stack.length > 0) stack[stack.length - 1]!.children.push(record);
    else root = record;
    stack.push(record);
    if (node.local.toLowerCase() === 'style') styleBuffers.push([]);
  });
  parser.on('text', chunk => {
    if (styleBuffers.length > 0) styleBuffers[styleBuffers.length - 1]!.push(chunk);
  });
  parser.on('closetag', tag => {
    stack.pop();
    if (tag.local.toLowerCase() === 'style') {
      styleIds.push(...extractSvgStyleFragmentIds(stripCssComments(styleBuffers.pop()!.join(''))));
    }
  });
  parser.write(xml);
  parser.close();
  assert.ok(root);
  return { root, styleIds };
}

test('rejects direct, indirect and paint-server SVG reference cycles', () => {
  for (const [label, body] of [
    ['self-referencing <use>', '<defs><g id="a"><use href="#a"/></g></defs><use href="#a"/>'],
    ['mutual <use> cycle', '<defs><g id="a"><use href="#b"/></g><g id="b"><use xlink:href="#a"/></g></defs><use href="#a"/>'],
    ['pattern fill cycle', '<defs><pattern id="p"><rect fill="url(#p)"/></pattern></defs><rect fill="url(#p)"/>'],
    ['inline style cycle', '<defs><pattern id="p"><rect style="fill: url(#p)"/></pattern></defs><rect style="fill: url(#p)"/>'],
    ['filter cycle', '<defs><filter id="f"><feImage href="#f"/></filter></defs><rect filter="url(#f)"/>'],
  ] as const) {
    const parsed = parseSvg(body);
    assert.equal(evaluateSvgReferenceCost(parsed.root, parsed.styleIds), Infinity, label);
    assert.equal(withinSvgReferenceLimits(parsed.root, parsed.styleIds), false, label);
  }
});

test('rejects reference chains reaching MAX_SVG_USE_DEPTH and accepts shallow chains', () => {
  const chain = (depth: number) => {
    const defs = ['<g id="n0"><rect/></g>'];
    for (let i = 1; i <= depth; i++) defs.push(`<g id="n${i}"><use href="#n${i - 1}"/></g>`);
    return `<defs>${defs.join('')}</defs><use href="#n${depth}"/>`;
  };
  const tooDeep = parseSvg(chain(MAX_SVG_USE_DEPTH));
  assert.equal(withinSvgReferenceLimits(tooDeep.root), false);
  const ok = parseSvg(chain(10));
  assert.equal(withinSvgReferenceLimits(ok.root), true);
  assert.ok(evaluateSvgReferenceCost(ok.root) < MAX_SVG_USE_CLONES);
});

test('accounts for inherited paint servers passed through <use> and marker vertex repetition', () => {
  const bigPattern = `<pattern id="p">${'<rect/>'.repeat(100)}</pattern>`;
  const manyShapes = `<g id="s">${'<rect/>'.repeat(50)}</g>`;
  const fannedUse = `<g id="u">${'<use href="#s"/>'.repeat(25)}</g>`;
  const bomb = parseSvg(`<defs>${bigPattern}${manyShapes}${fannedUse}</defs><use href="#u" fill="url(#p)"/>`);
  assert.equal(withinSvgReferenceLimits(bomb.root), false, '50 * 25 * 100 > 100,000');

  const marker = `<marker id="m">${'<circle/>'.repeat(400)}</marker>`;
  const path = `<path d="M 0 0 ${Array.from({ length: 300 }, (_, i) => `L ${i} ${i}`).join(' ')}" marker-mid="url(#m)"/>`;
  const markerBomb = parseSvg(`<defs>${marker}</defs>${path}`);
  assert.equal(withinSvgReferenceLimits(markerBomb.root), false, 'high-vertex path repeating heavy marker');

  const cheapGradient = parseSvg(`<defs><linearGradient id="g">${'<stop/>'.repeat(10)}</linearGradient></defs>${'<rect fill="url(#g)"/>'.repeat(500)}`);
  assert.equal(withinSvgReferenceLimits(cheapGradient.root), true, 'cheap gradient reused across 500 shapes');
});
