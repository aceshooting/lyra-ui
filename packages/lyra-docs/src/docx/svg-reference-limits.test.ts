import assert from 'node:assert/strict';
import test from 'node:test';
import { SaxesParser } from 'saxes';
import {
  MAX_SVG_USE_CLONES,
  MAX_SVG_USE_DEPTH,
  evaluateSvgReferenceCost,
  recordSvgElement,
  withinSvgReferenceLimits,
  type SvgNodeRecord,
} from './svg-reference-limits.js';
import { createSvgStyleMatcher, extractSvgStyleFragmentIds } from './svg-style-rules.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function parseSvg(body: string): { root: SvgNodeRecord; styleSheets: string[] } {
  const xml = `<svg xmlns="${SVG_NS}" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`;
  const stack: SvgNodeRecord[] = [];
  const styleBuffers: string[][] = [];
  const styleSheets: string[] = [];
  let root: SvgNodeRecord | null = null;
  const parser = new SaxesParser({ xmlns: true });
  parser.on('opentag', node => {
    const record = recordSvgElement(node.local, node.uri === SVG_NS, Object.values(node.attributes));
    if (stack.length > 0) stack[stack.length - 1]!.children.push(record);
    else root = record;
    stack.push(record);
    if (node.local.toLowerCase() === 'style') styleBuffers.push([]);
  });
  const styleText = (chunk: string) => {
    if (styleBuffers.length > 0) styleBuffers[styleBuffers.length - 1]!.push(chunk);
  };
  parser.on('text', styleText);
  parser.on('cdata', styleText);
  parser.on('closetag', tag => {
    stack.pop();
    if (tag.local.toLowerCase() === 'style') {
      styleSheets.push(styleBuffers.pop()!.join(''));
    }
  });
  parser.write(xml);
  parser.close();
  assert.ok(root);
  return { root, styleSheets };
}

test('rejects direct, indirect and paint-server SVG reference cycles', () => {
  for (const [label, body] of [
    ['self-referencing <use>', '<defs><g id="a"><use href="#a"/></g></defs><use href="#a"/>'],
    ['mutual <use> cycle', '<defs><g id="a"><use href="#b"/></g><g id="b"><use xlink:href="#a"/></g></defs><use href="#a"/>'],
    ['pattern fill cycle', '<defs><pattern id="p"><rect fill="url(#p)"/></pattern></defs><rect fill="url(#p)"/>'],
    ['inline style cycle', '<defs><pattern id="p"><rect style="fill: url(#p)"/></pattern></defs><rect style="fill: url(#p)"/>'],
    ['percent-encoded <use> cycle', '<defs><g id="a"><use href="#%61"/></g></defs><use href="#%61"/>'],
    ['percent-encoded <use> cycle beside a malformed escape', '<defs><g id="a%zz"><use href="#%61%zz"/></g></defs><use href="#a%zz"/>'],
    ['<use> cycle with a line break in the reference', '<defs><g id="ab"><use href="#a&#10;b"/></g></defs><use href="#ab"/>'],
    ['percent-encoded pattern cycle', '<defs><pattern id="p"><rect fill="url(#%70)"/></pattern></defs><rect fill="url(#%70)"/>'],
    ['percent-encoded inline style cycle', '<defs><pattern id="p"><rect style="fill: url(\'#%70\')"/></pattern></defs><rect style="fill: url(\'#%70\')"/>'],
    ['percent-encoded non-ASCII id', '<defs><g id="é"><use href="#%C3%A9"/></g></defs><use href="#é"/>'],
    ['filter cycle', '<defs><filter id="f"><feImage href="#f"/></filter></defs><rect filter="url(#f)"/>'],
  ] as const) {
    const parsed = parseSvg(body);
    assert.equal(evaluateSvgReferenceCost(parsed.root, parsed.styleSheets), Infinity, label);
    assert.equal(withinSvgReferenceLimits(parsed.root, parsed.styleSheets), false, label);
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

test('handles presentation-value inheritance termination, unknown expressions, inline non-inherited urls, marker <use> and nested passed references', () => {
  // Concrete paints, none and initial terminate inherited paint-server references.
  const ended = parseSvg(
    '<defs><pattern id="p"><rect/><rect/><rect/></pattern></defs>'
    + '<g fill="url(#p)"><rect fill="none"/><rect fill="initial"/><rect fill="red"/><rect fill="#00ff00"/><rect fill="transparent"/><rect fill="currentColor"/></g>',
  );
  assert.equal(evaluateSvgReferenceCost(ended.root), 0, 'all descendants overrode inherited paint with terminal values');

  // Unrecognized or non-terminal presentation values keep the inherited paint or marker reference.
  const kept = parseSvg(
    '<defs><pattern id="p"><rect/><rect/></pattern><marker id="m"><circle/></marker></defs>'
    + '<g fill="url(#p)" marker-start="url(#m)"><path d="M 0 0 L 1 1" fill="not-a-color" marker-start="not-a-marker"/></g>',
  );
  assert.ok(evaluateSvgReferenceCost(kept.root) > 0, 'unrecognized fill and marker values keep inherited references');

  // Dynamic expressions (var(), context-fill) fall back conservatively to worst-case paint servers.
  const heavyPattern = `<pattern id="p">${'<rect/>'.repeat(500)}</pattern>`;
  const dynamicPaint = parseSvg(`<defs>${heavyPattern}</defs>${'<rect fill="var(--paint)"/>'.repeat(250)}<rect fill="context-fill"/>`);
  assert.equal(withinSvgReferenceLimits(dynamicPaint.root), false, 'var() and context-fill account for worst-case paint server');

  // Inline style non-inherited properties (filter, clip-path) extract local fragment references.
  const inlineFilterCycle = parseSvg('<defs><filter id="f"><feImage style="filter: url(#f)"/></filter></defs><rect style="filter: url(#f)"/>');
  assert.equal(evaluateSvgReferenceCost(inlineFilterCycle.root), Infinity);
  const inlineClip = parseSvg('<defs><clipPath id="c"><rect/><rect/></clipPath></defs><rect style="clip-path: url(#c) !important"/>');
  assert.ok(evaluateSvgReferenceCost(inlineClip.root) > 0);

  // Markers passed through <use> account for marker, marker-mid and marker-end across marked shapes.
  const markerUse = parseSvg(
    '<defs><marker id="m"><circle/><circle/></marker><g id="shapes"><path d="M 0 0 L 1 1 L 2 2"/><polygon points="0,0 10,0 10,10"/><line/></g></defs>'
    + '<use href="#shapes" marker="url(#m)" marker-mid="url(#m)" marker-end="url(#m)"/>',
  );
  assert.ok(evaluateSvgReferenceCost(markerUse.root) > 0);

  // Nested <use> inside a <defs> target inherits passed references and propagates height and clone flags.
  const nestedPassed = parseSvg(
    '<defs><pattern id="p"><use href="#leaf"/></pattern><g id="leaf"><rect/></g><g id="inner"><rect/></g>'
    + '<g id="outer"><g fill="url(#p)"><use href="#inner"/></g></g></defs><use href="#outer"/>',
  );
  const nestedCost = evaluateSvgReferenceCost(nestedPassed.root);
  assert.ok(nestedCost > 0 && Number.isFinite(nestedCost), `expected finite positive cost, got ${nestedCost}`);
});

test('accounts for multi-token presentation attributes and non-NCName SVG2 IDs', () => {
  // Multi-token mask/filter/clip-path presentation attributes must extract every url(#...) reference.
  const levels = ['<g id="u0"><rect/><rect/><rect/><rect/></g>'];
  for (let i = 1; i <= 10; i++) {
    levels.push(`<g id="u${i}"><use href="#u${i - 1}"/><use href="#u${i - 1}"/><use href="#u${i - 1}"/><use href="#u${i - 1}"/></g>`);
  }
  const maskBomb = parseSvg(`<defs>${levels.join('')}<mask id="m"><use href="#u10"/></mask></defs><rect mask="url(#m) alpha"/>`);
  assert.equal(withinSvgReferenceLimits(maskBomb.root), false, 'mask="url(#m) alpha" must detect amplified clones');

  const multiFilterCycle = parseSvg('<defs><filter id="f"><feImage href="#f"/></filter></defs><rect filter="url(#f) opacity(1)"/>');
  assert.equal(evaluateSvgReferenceCost(multiFilterCycle.root), Infinity, 'filter="url(#f) opacity(1)" must detect cycle');

  const dualFilter = parseSvg('<defs><filter id="f1"><feImage href="#f1"/></filter><filter id="f2"><feOffset/></filter></defs><rect filter="url(#f2) url(#f1)"/>');
  assert.equal(evaluateSvgReferenceCost(dualFilter.root), Infinity, 'second url(#...) token in filter attribute must be recorded');

  const clipFillBox = parseSvg('<defs><clipPath id="c"><use href="#c"/></clipPath></defs><rect clip-path="url(#c) fill-box"/>');
  assert.equal(evaluateSvgReferenceCost(clipFillBox.root), Infinity, 'clip-path="url(#c) fill-box" must detect cycle');

  const commentedMask = parseSvg('<defs><mask id="m"><use href="#m"/></mask></defs><rect mask="url(/*c*/#m) alpha"/>');
  assert.equal(evaluateSvgReferenceCost(commentedMask.root), Infinity, 'CSS comment inside multi-token attribute is stripped first');

  // Numeric and Unicode SVG2 IDs must be tracked across attributes, hrefs and <style>.
  const numericMask = parseSvg('<defs><mask id="1"><use href="#1"/></mask></defs><rect mask="url(#1)"/>');
  assert.equal(evaluateSvgReferenceCost(numericMask.root), Infinity, 'numeric ID in mask="url(#1)"');

  const numericFeImage = parseSvg('<defs><filter id="1"><feImage href="#1"/></filter></defs><rect filter="url(#1)"/>');
  assert.equal(evaluateSvgReferenceCost(numericFeImage.root), Infinity, 'numeric ID in feImage href="#1"');

  const unicodeStyle = parseSvg('<defs><filter id="α"><feImage href="#α"/></filter></defs><style>rect { filter: url(#α); }</style><rect/>');
  assert.equal(evaluateSvgReferenceCost(unicodeStyle.root, unicodeStyle.styleSheets), Infinity, 'Unicode ID in <style> url(#α)');

  const unicodeFill = parseSvg('<defs><pattern id="α"><rect fill="url(#α)"/></pattern></defs><rect fill="url(#α)"/>');
  assert.equal(evaluateSvgReferenceCost(unicodeFill.root), Infinity, 'Unicode ID in fill="url(#α)"');
});

test('counts percent-encoded references like the plain ones, and never refuses a harmless one', () => {
  const bomb = (encode: (id: string) => string): string => {
    const defs = ['<g id="n0"><rect/></g>'];
    for (let i = 1; i <= 6; i++) defs.push(`<g id="n${i}">${`<use href="#${encode(`n${i - 1}`)}"/>`.repeat(10)}</g>`);
    return `<defs>${defs.join('')}</defs><use href="#${encode('n6')}"/>`;
  };
  for (const encode of [(id: string) => id, (id: string) => `%6E${id.slice(1)}`]) assert.equal(withinSvgReferenceLimits(parseSvg(bomb(encode)).root), false);
  const harmless = parseSvg('<defs><g id="a b%"><rect/></g></defs><use href="#a%20b%"/><use href="#%"/><use href="#%zz"/>');
  assert.equal(withinSvgReferenceLimits(harmless.root), true);
});

test('strings, comments and ignored declarations never hide a reference from the limits', () => {
  // 11,111 rectangles in the pattern, painted ten times: over the limit only when each painting is counted.
  const defs = `<defs><g id="g0">${'<rect/>'.repeat(10)}</g>`
    + [1, 2, 3].map(level => `<g id="g${level}">${`<use href="#g${level - 1}"/>`.repeat(10)}</g>`).join('')
    + '<pattern id="p"><use href="#g3"/></pattern></defs>';
  const shapes = '<rect/>'.repeat(10);
  const refused = (body: string): boolean => {
    const { root, styleSheets } = parseSvg(defs + body);
    return !withinSvgReferenceLimits(root, styleSheets);
  };
  assert.equal(refused(`<g fill="url(#p)">${shapes}</g>`), true);
  assert.equal(refused(`<g fill="url(#p)"><g fill="none">${shapes}</g></g>`), false);
  for (const css of [
    `.a{--x:"/*"} rect{fill:url(#p)} .b{--y:"*/"}`,
    `.a{--x:'/*'} /* url('# */ rect{fill:url(#p)} /* ') */ .b{--y:"*/"}`,
    `/* url("# */ rect{fill:url( "#p" )}`,
    `rect{fill:url(#%70)}`,
  ]) assert.equal(refused(`<style>${css}</style>${shapes}`), true, css);
  for (const style of [
    'fill:url(#p)', 'FILL : url( "#p" ) ! important', '--a:"/*";fill:url(#p);--b:"*/"', 'fill:url(#p);--b:";fill:none"', 'fill:url(#p);--b:(;fill:none;)',
    'fill:url(#p);fill:bogus', 'fill:url(#p)!important;fill:none', 'fill:url(#p);fi/**/ll:none', 'x{;}fill:url(#p)', 'fill:url(#p);--b:[(];fill:none;)]',
    'fill:url(#p)/* unclosed', 'fill:/*;*/url(#p)', 'fill:url(#p);background:url(#a;fill:none;)', 'fill:url(#p);--b:\u00e9url(/*);fill:none;*/)',
    `fill:url(#p);--b:url(${' '.repeat(80)}"/*)";fill:bogus;*/)`, '--a:"\n;fill:url(#p);--b:"',
  ]) assert.equal(refused(`<g style='${style.replace('\n', '&#10;')}'>${shapes}</g>`), true, style);
  // A declaration that a browser applies still ends the inherited or presentation value.
  for (const style of ['fill:none', 'fill:url(#p);fill:none', 'font-family:"a;b";fill:#fff', 'fill:red!important;fill:url(#p)', 'fill:none;/* fill:red */', 'filter:drop-shadow(0 0 2px rgb(0 0 0));fill:none'])
    assert.equal(refused(`<g fill="url(#p)" style='${style}'>${shapes}</g>`), false, style);
});

test('a mask, clip or filter from a style sheet counts for containers as for shapes', () => {
  const refused = (tag: string, rects: number): boolean => {
    const { root, styleSheets } = parseSvg(`<style>.c{mask:url(#m)}</style><defs><mask id="m">${'<rect/>'.repeat(rects)}</mask></defs>${`<${tag} class="c"/>`.repeat(500)}`);
    return !withinSvgReferenceLimits(root, styleSheets);
  };
  for (const tag of ['rect', 'g', 'a', 'svg', 'switch', 'image']) {
    assert.equal(refused(tag, 500), true, tag);
    assert.equal(refused(tag, 5), false, tag);
  }
});

test('markers and clones that a style sheet paints cost what the same attributes cost', () => {
  const cost = (css: string, body: string): number => {
    const { root, styleSheets } = parseSvg(`<style>${css.replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</style>${body}`);
    return evaluateSvgReferenceCost(root, styleSheets);
  };
  const rects = (count: number) => '<rect/>'.repeat(count), path = `M0 0${' L1 1'.repeat(1000)}`;
  const marker = `<defs><marker id="mk">${rects(500)}</marker></defs>`;
  const clones = `<defs><pattern id="p"><g>${'<circle/>'.repeat(500)}</g></pattern><g id="sub">${rects(1000)}</g></defs><use href="#sub"/>`;
  const markedClones = `${marker}<defs><g id="sub">${`<path d="M0 0${' L1 1'.repeat(200)}"/>`.repeat(10)}</g></defs><use href="#sub"/>`;
  for (const [css, body] of [
    ['path{marker-mid:url(#mk)}', `${marker}<path d="${path}"/>`],
    ['svg{marker:url(#mk)}', `${marker}<g><path d="${path}"/></g>`],
    ['path{--m:url(#mk);marker:var(--m)}', `${marker}<path d="${path}"/>`],
    [`path{d:path("${path}");marker-mid:url(#mk)}`, `${marker}<path d="M0 0"/>`],
    ['', `${marker}<path marker-mid="url(#mk)" style='d:path("${path}")'/>`],
    ['use{fill:url(#p)}', clones], ['svg{fill:url(#p)}', clones], ['#sub>rect{fill:url(#p)}', clones], ['rect{fill:url(#p)}', clones],
    ['use{marker-mid:url(#mk)}', markedClones],
    // One pattern in another: ten shapes, each with ten shapes, five times over.
    [[1, 2, 3, 4, 5].map(n => `#p${n - 1} rect{fill:url(#p${n})}`).join('') + '.top{fill:url(#p0)}',
      `<defs>${[0, 1, 2, 3, 4, 5].map(n => `<pattern id="p${n}">${rects(10)}</pattern>`).join('')}</defs><circle class="top"/>`],
    ['.c{mask:url(#m)} rect{mask:inherit}', `<defs><mask id="m">${'<circle/>'.repeat(500)}</mask></defs><g class="c">${rects(500)}</g>`],
    ['svg{--m:url(#m)} rect{mask:var(--m)}', `<defs><mask id="m">${'<circle/>'.repeat(500)}</mask></defs><g>${rects(500)}</g>`],
  ] as const) assert.equal(cost(css, body), Infinity, css || body.slice(-60));
  // The same rules on pictures of a usual size.
  assert.equal(cost('path{marker-mid:url(#mk)}', `<defs><marker id="mk"><path d="M0 0"/></marker></defs><path d="M0 0 L1 1"/>`), Infinity, 'the marker marks itself');
  assert.ok(cost('.line{marker-mid:url(#mk)}', `<defs><marker id="mk"><path d="M0 0"/></marker></defs>${'<path class="line" d="M0 0 L1 1 L2 2"/>'.repeat(200)}`) < 5_000);
});

test('a rule counts for the elements that its selector can match, and for no others', () => {
  // The pattern is over the limit as soon as one more shape than allowed uses it.
  const defs = `<defs><pattern id="p">${'<circle/>'.repeat(9_000)}</pattern></defs>`;
  const body = `${defs}<g id="a" class="x y">${'<rect class="r"/>'.repeat(12)}</g><g class="z"><g><path d="M0 0"/></g></g>`;
  const refused = (css: string, picture = body): boolean => {
    const { root, styleSheets } = parseSvg(`<style><![CDATA[${css}]]></style>${picture}`);
    return !withinSvgReferenceLimits(root, styleSheets);
  };
  for (const selector of ['rect', '.r', '*', '#a rect', '.x.y .r', 'svg > g > rect', 'svg|rect', 'rect:hover', 'rect[class]', ':is(rect, path)', 'path, rect', 'rect + rect',
    'g#a ~ rect', ':root rect', '.z, /* , */ .r', 'path:not(.a, .b), rect', 'rect::before'])
    for (const [before, after] of [['', ''], ['<!-- ', ' -->'], ['--> ', ''], ['@media (width > 1px) { @supports (fill: red) {', '}}'], ['@import-like "x;{"; ', '']])
      assert.equal(refused(`${before}${selector}{fill:url(#p)}${after}`), true, before + selector);
  for (const css of ['path{fill:url(#p)}', '.z rect{fill:url(#p)}', 'rect.x{fill:url(#p)}', '#b rect{fill:url(#p)}', 'rect rect{fill:url(#p)}', ':root{--c:url(#p)}', '#a:root rect{fill:url(#p)}',
    'rect{stroke:none}', '@font-face{font-family:a}', 'rect{color:red}', '', ';}', 'rect{fill:url(#p'.slice(0, 5)])
    assert.equal(refused(css), false, css);
  assert.equal(refused('g rect{fill:none}', body.replace('id="a"', 'fill="url(#p)"')), false, 'a rule ends the inherited paint');
  assert.equal(refused('g rect{fill:none!important}', body.replace('id="a"', 'fill="url(#p)"')), false);
  for (const css of ['rect:hover{fill:none}', '@media print{rect{fill:none}}', 'rect{fill:bogus}', 'g > rect{fill:none}'])
    assert.equal(refused(css, body.replace('id="a"', 'fill="url(#p)"')), true, css);
  for (const name of ['r\u{1f600}', 'r\u00a0', '\u00e9'])
    assert.equal(refused(`.${name}{fill:url(#p)}`, body.replaceAll('class="r"', `class="${name}"`)), true, name);
  // Blocks that browsers may read differently count for every element.
  for (const css of ['g{rect{fill:url(#p)}}', 'rect{a:"\n;fill:url(#p)}', 'rect{fill:url(#p)', '@keyframes k{to{fill:url(#p)}}', `${'@media all{'.repeat(40)}rect{fill:url(#p)}`])
    assert.equal(refused(css), true, css);
});

test('a picture that needs too many comparisons is refused quickly', () => {
  const { root } = parseSvg(`<g class="${Array.from({ length: 50 }, (_, index) => `c${index}`).join(' ')}">${'<rect/>'.repeat(20_000)}</g>`);
  const start = performance.now();
  assert.equal(evaluateSvgReferenceCost(root, ['*.a{fill:url(#p)}'.replace('.a', '').repeat(2_000)]), Infinity);
  assert.ok(performance.now() - start < 5_000);
  assert.equal(createSvgStyleMatcher(['g{color:red}']), null);
});

test('reading references takes linear time on text without any closing bracket or quote', () => {
  for (const unit of ['url(#', 'url("#', 'url(\'#', 'url(#a"', '/*url(']) {
    const start = performance.now();
    extractSvgStyleFragmentIds(unit.repeat(50_000));
    parseSvg(`<g style="${unit.replaceAll('"', '&quot;').repeat(5_000)}"/>`);
    assert.ok(performance.now() - start < 1_500, unit);
  }
});
