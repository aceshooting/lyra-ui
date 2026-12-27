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
import { createSvgStyleMatcher, isCompleteValue, styleDeclarations } from './svg-style-rules.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** A group `t3` of few elements that draws 11,111. */
const TREE = `<g id="t0">${'<circle/>'.repeat(10)}</g>${[1, 2, 3].map(level => `<g id="t${level}">${`<use href="#t${level - 1}"/>`.repeat(10)}</g>`).join('')}`;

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
  // A plain value ends the inherited reference. Two values of one element are not compared, so each of them counts.
  for (const style of ['fill:none', 'fill:none!important', 'font-family:"a;b";fill:#fff', 'fill:none;/* fill:red */', 'filter:drop-shadow(0 0 2px rgb(0 0 0));fill:none', 'fill:red;fill:none']) {
    assert.equal(refused(`<g fill="url(#p)"><g style='${style}'>${shapes}</g></g>`), false, style);
    assert.equal(refused(`<g fill="url(#p)" style='${style}'>${shapes}</g>`), true, style);
    assert.equal(refused(`<g style='fill:url(#p);${style}'>${shapes}</g>`), true, style);
  }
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
  // Ten shapes with the pattern are over the limit.
  const defs = `<defs>${TREE}<pattern id="p"><use href="#t3"/></pattern></defs>`;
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
    'rect{stroke:none}', '@font-face{font-family:a}', 'rect{color:red}', ''])
    assert.equal(refused(css), false, css);
  assert.equal(refused('rect{fill:none}', body.replace('id="a"', 'fill="url(#p)"')), false, 'a rule ends the inherited paint');
  assert.equal(refused('.r{fill:none!important}', body.replace('id="a"', 'fill="url(#p)"')), false);
  for (const css of ['rect:hover{fill:none}', '@media print{rect{fill:none}}', 'rect{fill:bogus}', 'g > rect{fill:none}'])
    assert.equal(refused(css, body.replace('id="a"', 'fill="url(#p)"')), true, css);
  for (const name of ['r\u{1f600}', 'r\u00a0', '\u00e9'])
    assert.equal(refused(`.${name}{fill:url(#p)}`, body.replaceAll('class="r"', `class="${name}"`)), true, name);
  // Blocks that browsers may read differently count for every element.
  for (const css of [';}', 'rect{', 'g{rect{fill:url(#p)}}', 'rect{a:"\n;fill:url(#p)}', 'rect{fill:url(#p)', '@keyframes k{to{fill:url(#p)}}', `${'@media all{'.repeat(40)}rect{fill:url(#p)}`])
    assert.equal(refused(css), true, css);
});

test('a picture that needs too many comparisons is refused quickly', () => {
  const { root } = parseSvg(`<g class="${Array.from({ length: 50 }, (_, index) => `c${index}`).join(' ')}">${'<rect/>'.repeat(20_000)}</g>`);
  const start = performance.now();
  assert.equal(evaluateSvgReferenceCost(root, ['*.a{fill:url(#p)}'.replace('.a', '').repeat(2_000)]), Infinity);
  assert.ok(performance.now() - start < 5_000);
  assert.equal(createSvgStyleMatcher(['g{color:red}']), null);
  // Many rules for one group, whose paint every shape in it inherits.
  const css = Array.from({ length: 12_000 }, (_, index) => `g{fill:url(#a${index})}`).join('');
  assert.equal(evaluateSvgReferenceCost(root, [css]), 0, 'no such pattern');
  assert.equal(evaluateSvgReferenceCost(parseSvg(`<defs>${TREE}<pattern id="a7"><use href="#t3"/></pattern></defs><g>${'<rect/>'.repeat(10)}</g>`).root, [css]), Infinity);
  assert.ok(performance.now() - start < 5_000);
});

test('reading references takes linear time on text without any closing bracket or quote', () => {
  for (const unit of [' ', 'url(  ', '"url(#  "', '/**/', 'a,', 'a ', 'a>', '!important ', 'url(#', 'url("#', 'url(\'#', 'url(#a"', '/*url(']) {
    const start = performance.now();
    for (const read of [styleDeclarations, isCompleteValue]) read(unit.repeat(50_000));
    createSvgStyleMatcher([unit.repeat(50_000), `a{b:${unit.repeat(50_000)}}`]);
    parseSvg(`<g style="${unit.replaceAll('"', '&quot;').repeat(5_000)}"/>`);
    assert.ok(performance.now() - start < 1_500, unit);
  }
});

test('what a style sheet or an attribute leaves uncertain counts as the most expensive reference', () => {
  const many = (tag: string, count: number) => `<${tag}/>`.repeat(count), d = `M0 0${' L1 1'.repeat(1000)}`;
  const defs = `<defs><marker id="mk">${many('rect', 500)}</marker><mask id="m">${many('circle', 500)}</mask>${TREE}<pattern id="p"><use href="#t3"/></pattern><filter id="f">${many('feOffset', 500)}</filter></defs>`;
  const refused = (css: string, body: string): boolean => {
    const { root, styleSheets } = parseSvg(`<style><![CDATA[${css}]]></style>${defs}${body}`);
    return !withinSvgReferenceLimits(root, styleSheets);
  };
  const path = `<path d="${d}"/>`, rects = many('rect', 500), marked = `<g marker-mid="url(#mk)">${path}</g>`, painted = `<g fill="url(#p)">${many('rect', 12)}</g>`;
  for (const [css, body] of [
    // The reference stands where it is easily missed.
    [':root{--mk:url(#mk)} g{path{marker-mid:var(--mk)}}', path], [':root{--p:url(#p)} g{&{fill:var(--p)}}', `<g>${rects}</g>`],
    ['.c{mask:url(#m)} g{rect{mask:inherit}}', `<g class="c">${rects}</g>`],
    ['@scope (path){marker-mid:url(#mk)}', path], ['@scope (path){:scope{marker-mid:url(#mk)}}', path], ['@layer a{path{marker-mid:url(#mk)}}', path],
    ['@container style(--x){path{marker-mid:url(#mk)}}', path], ['@unheard-of{marker-mid:url(#mk)}', path],
    [':root{--mk:url(#mk)} path{marker-mid:var(--mk);(}', path], [':root{--m:url(#m)} rect{mask:var(--m);(}', rects],
    [':root{--f:url(#f)} rect{backdrop-filter:var(--f)}', rects], [':root{--m:url(#m)} rect{unheard-of:var(--m)}', rects],
    [':root{--m:url(#m)} rect{mask:unheard-of(--m)}', rects], ['rect{mask:url(#m) unheard-of(1)}', rects], [`path{d:path("${d}");(}`, '<path marker-mid="url(#mk)"/>'],
    [`g{--d:path("${d}")} path{d:var(--d)}`, '<g><path marker-mid="url(#mk)"/></g>'], [`g{d:path("${d}")} path{d:inherit}`, '<g><path marker-mid="url(#mk)"/></g>'],
    [`path{filter:${'url(#f) '.repeat(500)}}`, '<path/>'], ['rect{all:inherit}', `<g mask="url(#m)">${rects}</g>`], ['circle{fi\\6cl:url(#p)}', painted],
    ['', many('rect style="mask:var(--m); ("', 500)], ['', `<path marker-mid="url(#mk)" style='d:path("${d}"); ('/>`],
    ['', `<path filter="${'url(#f) '.repeat(500)}"/>`], ['', `<path d="${d}" marker-mid="url(#mk"/>`], ['path{marker-mid:child}', path],
    ['#two{marker-mid:url(#mk)}', `<path xml:id="one" id="two" d="${d}"/>`], ['', `<defs><pattern xml:id="one" id="two"><use href="#t3"/></pattern></defs>${many('rect fill="url(#two)"', 12)}`],
    // The rule that would end the reference does not certainly apply.
    ['g{fill:url(#p)} rect{fill:none} rect.a{fill:inherit}', `<g>${many('rect class="a"', 12)}</g>`], ['g{fill:url(#p)} rect{fill:none} rect.a{all:inherit}', `<g>${many('rect class="a"', 12)}</g>`],
    ...['inherit', 'unset', 'revert', 'revert-layer', 'var(--x)', 'unheard-of'].flatMap(value => [
      [`path{marker-mid:none} path.a{marker-mid:${value}}`, marked.replace('<path', '<path class="a"')], ['path{marker-mid:none}', marked.replace('<path', `<path style="marker-mid:${value}"`)],
    ] as const),
    ...['PATH', '|path', 'x|path', '*|path', 'path, :::invalid', 'path, a:hover', 'path:hover', 'pa/**/th', 'path::before', '#1, path', 'path[d]', 'g > path', '&', 'path, '].map(selector => [`${selector}{marker-mid:none}`, marked] as const),
    ['@namespace "http://example.com/";path{marker-mid:none}', marked], ['@namespace x "http://example.com/";path{marker-mid:none}', marked], ['@media print{path{marker-mid:none}}', marked], ['@media all{path{marker-mid:none}}', marked], ['path{marker-mid:none} @media print{path{marker-mid:inherit}}', marked],
    ['@media print{path{marker-mid:url(#mk)}}', path], ['@media print{marker-mid:url(#mk)}', path], ['@media print{g{path{marker-mid:url(#mk)}}}', `<g>${path}</g>`], ['@media print{@supports (x:y){path{marker-mid:url(#mk)}}}', path],
    ['@media print{@namespace "x";path{marker-mid:url(#mk)}}', path], ['@media print;path{marker-mid:none}', marked],
    ['@supports (x:y){path{marker-mid:none}}', marked], ['path{mar\u212aer-mid:none}', marked], ['path{marker-mid:none', marked], ['path{marker-mid:none;}}', marked], ['x;path{marker-mid:none}', marked],
    ['path{marker-mid:none x}', marked], ['path{marker-mid:non/**/e}', marked], ['path{marker-mid:none!ie}', marked], ['path{:marker-mid:none}', marked], ['#one{marker-mid:none}', marked.replace('<path', '<path xml:id="one"')],
    ['lineargradient rect{fill:none}', painted.replaceAll('<rect/>', '<linearGradient><rect/></linearGradient>')],
    ['', painted.replaceAll('<rect', '<rect FILL="none"')], ['', painted.replaceAll('<rect', '<rect fill="none !important"')], ['', painted.replaceAll('<rect', '<rect fill="none;"')],
    ['', `<g style="marker:url(#mk)"><path marker="none" d="${d}"/></g>`], ['.A{fill:none}', painted.replaceAll('<rect', '<rect class="a"')], ['.a{fill:none}', painted.replaceAll('<rect', '<rect CLASS="a"')],
  ] as const) assert.equal(refused(css, body), true, `${css.slice(0, 90)} | ${body.slice(0, 90)}`);
  // The same rule without the obstacle ends the reference.
  for (const css of ['path{marker-mid:none}', '/* a */ path /* b */ , rect{ marker-mid : none ! important ; }', '*{marker-mid:none}', 'path{marker:none}', 'path{marker-mid:url(#none);marker-mid:none}'])
    assert.equal(refused(css, marked), false, css);
});

test('drawings with usual style sheets stay within the limits', () => {
  // The forms that drawing programs write, each beside clips, masks, filters, patterns and markers.
  const targets = '<defs><clipPath id="c"><rect width="9" height="9"/></clipPath><mask id="m"><rect fill="#fff"/></mask><filter id="f"><feGaussianBlur stdDeviation="2"/></filter>'
    + '<pattern id="p"><path d="M0 0L9 9"/></pattern><linearGradient id="g"><stop offset="0" style="stop-color:#fff;stop-opacity:1"/></linearGradient><marker id="mk"><path d="M0 0L9 5z" style="fill:context-stroke"/></marker></defs>';
  for (const css of [
    '.cls-1{fill:none;}.cls-1,.cls-2{stroke:#231f20;stroke-miterlimit:10;}.cls-3{clip-path:url(#c);}.cls-4{fill:url(#g);}',
    '\n\t.st0{clip-path:url(#c);fill:#FFFFFF;}\n\t.st1{font-family:\'MyriadPro-Regular\';}\n\t.st2{enable-background:new    ;}\n\t.st3{opacity:0.5;filter:url(#f);}\n',
    '/* fonts */ @font-face { font-family: "Some Font"; font-weight: 400; } text { font: 12px/1.2 "Some Font", sans-serif; fill: rgb(1, 2, 3); fill: rgba(1,2,3,.5) }',
    '*{stroke-linejoin:round;stroke-linecap:butt} .axis > path { fill: none; stroke: #000; shape-rendering: crispEdges } .line { marker-end: url(#mk); mask: url(#m) }',
    '.st0{fill:#000} @media (prefers-color-scheme: dark) { .st0, .st1 { fill: #fff; } @media print { .st0 { fill: none } } } @media print{}', '@media screen,print{.st0{clip-path:url(#c)}}',
    '<!-- .fil0 {fill:#1F1A17;fill-rule:nonzero} .str0 {stroke:url(#g);stroke-width:7.62} -->', 'a:hover{fill:red} .st0{fill:url(#p);transform:translate(1px, 2px) rotate(45deg)}',
  ]) {
    const { root, styleSheets } = parseSvg(`<style type="text/css"><![CDATA[${css}]]></style>${targets}<g class="cls-3 st0 axis"><path class="cls-1 line st3 str0" d="M0 0L9 9" style="fill:none;stroke:#000;stroke-width:1px;-inkscape-font-specification:'Sans, Normal';marker-end:url(#mk)"/><text class="cls-4 st1">a</text></g>`);
    assert.ok(evaluateSvgReferenceCost(root, styleSheets) < 200, css);
  }
});

test('importance, marker groups, invalid addresses, copies and unusual ids never hide a reference', () => {
  const many = (tag: string, count: number) => `<${tag}/>`.repeat(count), d = `M0 0${' L1 1'.repeat(1000)}`;
  const defs = `<defs>${TREE}<marker id="mk">${many('rect', 500)}</marker><pattern id="p"><use href="#t3"/></pattern></defs>`;
  const marked = `<g marker-mid="url(#mk)"><path class="a" d="${d}"/></g>`, plain = `<path d="${d}"/>`, painted = `<g fill="url(#p)">${many('rect', 12)}</g>`;
  const inline = (style: string, parent = 'marker-mid="url(#mk)"') => `<g ${parent}><path style="${style}" d="${d}"/></g>`;
  const copied = (rule: string, content = `<g id="sub" marker-mid="url(#mk)"><path d="${d}"/></g>`) => `<style>${rule}</style>${defs}<defs><g id="wrap" class="c"><g>${content}</g></g></defs><use href="#sub"/>`;
  const sheet = (css: string, body: string) => `<style>${css}</style>${defs}${body}`;
  for (const body of [
    ...['var(--mk)', 'inherit', 'unset', 'revert', 'revert-layer'].flatMap(value => [sheet(`:root{--mk:url(#mk)} path{marker-mid:${value}!important;marker-mid:none}`, marked), defs + inline(`marker-mid:${value} ! important;marker-mid:none`),
      sheet(`@media (min-width:0px){:root{--mk:url(#mk)} path{marker-mid:${value}!important;marker-mid:none}}`, marked), sheet(`path{marker-mid:${value}!important} .a{marker-mid:none}`, marked)]),
    ...['url(#p) red', 'inherit', 'var(--p)'].map(value => sheet(`g{--p:url(#p)} rect{fill:${value}!important;fill:none}`, painted)),
    ...['inherit', 'unset', 'revert', 'var(--x)'].flatMap(value => [defs + inline(`marker-mid:none;marker:${value}`), defs + inline(`marker:none;marker-mid:${value}`, 'style="marker:url(#mk)"'), defs + inline(`marker:initial;marker-mid:${value}`, 'style="marker:url(#mk)"'),
      sheet(`path{marker-mid:none} .a{marker:${value}}`, marked), sheet(`g{marker:url(#mk)} path{marker:none} .a{marker-mid:${value}}`, `<g><path class="a" d="${d}"/></g>`), sheet(`path{marker-mid:none} @media (min-width:0px){.a{marker:${value}}}`, marked)]),
    ...['&#x7f;', '&#x85;', 'a&#x7f;b', 'a&lt;b', ''].flatMap(id => [sheet(`path{marker-mid:url(#${id})}`, marked), defs + inline(`marker-mid:url(#${id})`), defs + marked.replace('<path', `<path marker-mid="url(#${id})"`), sheet(`rect{fill:url(#${id})}`, painted)]),
    ...['defs path', 'svg path', ':root path', '#wrap path', '.c path', 'g g path', 'svg g > path', '#wrap .c path'].map(selector => copied(`${selector}{marker-mid:none}`)),
    copied('defs symbol path{marker-mid:none}', `<symbol id="sub" marker-mid="url(#mk)"><path d="${d}"/></symbol>`), copied('symbol{marker-mid:none}', `<g marker-mid="url(#mk)"><symbol id="sub"><path d="${d}"/></symbol></g>`),
    copied('defs rect{fill:none}', `<g id="sub" fill="url(#p)">${many('rect', 12)}</g>`),
    ...['f 1', 'f%201', 'f&#9;1', '%', '\u00e9 "'].map(id => `<defs><filter id="${id.replace('"', '&quot;')}"><feImage href="#${id.replace('"', '&quot;')}"/></filter><filter id="x" href="#${id.replace('"', '&quot;')}"/></defs><rect filter="url(#x)"/>`),
    `<defs><g id="b 1">${many('rect', 5_000)}</g><filter id="f">${'<feImage xlink:href="#b 1"/>'.repeat(30)}</filter></defs><rect filter="url(#f)"/>`, `${defs}<defs><pattern id="p 0"><use href="#t3"/></pattern><pattern id="p1" href="#p%200"/></defs>${many('rect fill="url(#p1)"', 12)}`,
    ...[['\u00e9', '%E9'], ['a\u00ffb', 'a%FFb'], ['\u00c3\u00a9\u00e9', '\u00e9%E9']].flatMap(([id, address]) => [`${defs}<defs><pattern id="${id}"><use href="#t3"/></pattern></defs>${many(`rect fill="url(#${address})"`, 12)}`, `<defs><g id="${id}"><use href="#${address}"/></g></defs><use href="#${address}"/>`]),
    ...[['t ', 't '], ['t&#9;', 't&#9;'], ['t&#10;', 't&#10;'], ['t&#13;', 't&#13;'], ['t &#10;', 't &#10;'], ['t', 't '], ['t  ', 't%20 '], ['a&#9;b', 'a&#9;%62'], ['a&#10;b', 'a&#10;%62'], ['a&#9; ', 'a&#9;%20']].flatMap(([id, address]) => [
      `<defs><g id="${id}"><use href="#${address}"/></g></defs><use href="#${address}"/>`, `${defs}<defs><g id="${id}"><use href="#t3"/></g></defs>${many(`use xlink:href="#${address}"`, 12)}`,
      `${defs}<defs><pattern id="${id}"><use href="#t3"/></pattern><pattern id="p1" href="#${address}"/></defs>${many('rect fill="url(#p1)"', 12)}`,
      ...['linearGradient', 'radialGradient'].map(tag => `<defs><${tag} id="g1" href="#${address}"/><${tag} id="${id}" href="#g1"/></defs><rect fill="url(#g1)"/>`),
      `<defs><g id="${id}">${many('rect', 5_000)}</g><filter id="f">${many(`feImage href="#${address}"`, 30)}</filter></defs><rect filter="url(#f)"/>`]),
    `${defs}<text>${'<a fill="url(#p)">M</a>'.repeat(12)}</text>`, sheet('a{stroke:url(#p)}', `<text>${'<a>M</a>'.repeat(12)}</text>`),
    ...['FillPaint', 'StrokePaint', ' fillpaint '].map(input => `${defs}<filter id="f"><feOffset in2="${input}"/></filter><g fill="url(#p)" filter="url(#f)"/>`),
    ...['linearGradient', 'radialGradient'].map(tag => `<defs><${tag} id="g 1" href="#g 2"/><${tag} id="g 2" href="#g 1"/></defs><rect fill="url('#g 1')"/>`),
  ]) {
    const { root, styleSheets } = parseSvg(body);
    assert.equal(withinSvgReferenceLimits(root, styleSheets), false, body.replace(defs, '').slice(0, 200));
  }
  assert.ok(evaluateSvgReferenceCost(parseSvg(sheet('.a{fill:none}', plain)).root) < 10);
  // Ids that drawing programs write refer to their part, in every property, and count as such.
  for (const [id, address] of ['Layer/Clip', 'Drop+Shadow', 'Icon@2x', 'A&amp;B', 'clip$1', 'a,b'].flatMap(name => [[name, name], [name, `'${name}'`]]).concat([['Mask (1)', "'Mask (1)'"], ['A, B', "'A, B'"]])) {
    const url = address!.startsWith("'") ? `url('#${address!.slice(1)})` : `url(#${address})`;
    for (const [tag, property] of [['clipPath', 'clip-path'], ['mask', 'mask'], ['filter', 'filter'], ['pattern', 'fill'], ['marker', 'marker-mid']] as const) {
      const body = (count: number) => `<defs><${tag} id="${id}">${many('rect', count)}</${tag}></defs>${many(`path d="M0 0L1 1" ${property}="${url}"`, 60)}`;
      assert.equal(withinSvgReferenceLimits(parseSvg(body(2)).root), true, `${property} ${url}`);
      assert.equal(withinSvgReferenceLimits(parseSvg(body(4_000)).root), false, `${property} ${url}`);
    }
  }
});

test('an address that browsers may read differently is refused, and every other one counts for the ids it can name', () => {
  const many = (tag: string, count: number) => `<${tag}/>`.repeat(count);
  /** The same address in a link, an attribute, an inline style and a style sheet. */
  const uses = (id: string, address: string): string[] => {
    const defs = `<defs>${TREE}<pattern id="${id}"><use href="#t3"/></pattern><mask id="${id}"><use href="#t3"/></mask></defs>`, url = `url('#${address}')`;
    return [
      `<defs><g id="${id}"><use href="#${address}"/></g></defs><use href="#${address}"/>`,
      `<defs>${TREE}<g id="${id}"><use href="#t3"/></g></defs>${many(`use xlink:href=" #${address}"`, 12)}`,
      `<defs><linearGradient id="g1" href="#${address}"/><linearGradient id="${id}" href="#g1"/></defs><rect fill="url(#g1)"/>`,
      ...[`fill="${url}"`, `mask="${url}"`, `style="fill:${url}"`, `style="mask:${url}"`].map(attribute => defs + many(`rect ${attribute}`, 12)),
      ...['fill', 'mask'].map(property => `<style>rect{${property}:${url}}</style>${defs}${many('rect', 12)}`),
    ];
  };
  const refused = (body: string): boolean => { const { root, styleSheets } = parseSvg(body); return !withinSvgReferenceLimits(root, styleSheets); };
  for (const [id, address] of [
    ['%6 1b', '%6 1%62'], ['% 61b', '% 61%62'], ['%6&#9;1b', '%6&#9;1%62'], ['%6&#10;1b', '%6&#10;1%62'], ['%6&#13;1b', '%6&#13;1%62'], ['%6 1', '%6 1'],
    ['&#xfffd; &#xfffd;', '%C3 %A9'], ['&#xfffd;&#9;&#xfffd;', '%C3&#9;%A9'], ['&#xfffd;&#10;&#xfffd;', '%C3&#10;%A9'], ['&#xfffd;&#13;&#xfffd;', '%C3&#13;%A9'], ['&#xfffd; &#xfffd;', '%E2 %82%AC'], ['&#xfffd; &#xfffd;', '%F0 %9F%98%80'], ['&#xfffd; &#xfffd;', '%E0%A0 %80'],
    ['a%FF', '%61%FF'], ['a%ff', '%61%ff'], ['a %FF', 'a%20%FF'], ['%C3&#9;%A9', '%C3%09%A9'], ['%%FF', '%25%FF'], ['a%ED%A0%80', '%61%ED%A0%80'], ['a%C0%AF', '%61%C0%AF'],
    ['a%C3%A9%FF', '%61%C3%A9%FF'], ['a&#9;%FF', '%61&#9;%FF'], ['%61%FF', '%25%36%31%FF'], ['a\u00ff', 'a%FF'], ['a&#xfffd;', 'a%FF'], ['a&#x7f;b', '%61&#x7f;b'],
    ['Layer 1', 'Layer%201'], ['Layer%201', 'Layer%201'], ['Layer 1', 'Layer 1'], ['100% = full', '100% = full'], ['50% dark', '50% dark'], ['50% &#9;dark', '50% &#9;dark'], ['50%dark', '50%&#9;dark'], ['Layer 1 ', 'Layer 1 '], ['Layer 1', 'Layer 1 '],
    ['a&#9;b', 'a&#9;b'], ['ab', 'a&#9;b'], ['ab', 'a&#10;b &#13;'], ['a&#9;b', 'a&#9;b '], ['Mask [1]', 'Mask [1]'], ['\u00e9', '%C3%A9'],
  ] as const) for (const body of uses(id, address)) assert.equal(refused(body), true, `${id} <- ${address}: ${body.slice(-90)}`);

  const text = `<defs>${TREE}<pattern id="p"><use href="#t3"/></pattern><text id="t">M</text>`, tref = many('tref href="#t"', 12);
  for (const body of [
    ...['fill', 'stroke'].map(property => `${text}</defs><text fill="none">${many(`tref href="#t" ${property}="url(#p)"`, 12)}</text>`),
    `<style>tref{fill:url(#p)}</style>${text}</defs><text fill="none"><tspan>${tref}</tspan></text>`,
    `${text}<g id="u"><text>${tref}</text></g></defs><use href="#u" fill="url(#p)"/>`,
  ]) assert.equal(refused(body), true, body.slice(-120));

  // Harmless pictures of drawing programs.
  for (const [body, cost] of [
    ['<g id="Layer 1"><defs><clipPath id="Layer1"><rect/></clipPath></defs><rect clip-path="url(#Layer1)"/></g>', 2],
    ['<g id="Page 1"><defs><linearGradient id="Page1"><stop/></linearGradient></defs><rect fill="url(#Page1)"/></g>', 1],
    ['<g id="g 1"><g id="g1"/><use href="#g1"/></g>', 1], ['<g id="g1"><g id="g 1"/><use href="#g 1"/></g>', 1],
    ['<defs><g id="Layer 1"><rect/></g></defs><use href="#Layer%201"/>', 2],
    ...['Mask [1]', 'Card #1', '100% = full', '50% dark', '100% fade', 'a*b', 'a~b', 'a?b', 'a;b', 'a/*b*/', 'a{b}', 'Layer 1 ', ' Layer 1', 'a&#9;b'].flatMap(id => ['mask', 'clipPath', 'filter'].map(tag =>
      [`<defs><${tag} id="${id}"><rect/></${tag}></defs><rect ${tag === 'clipPath' ? 'clip-path' : tag}="url('#${id}')"/>`, 2] as const)),
  ] as const) assert.equal(evaluateSvgReferenceCost(parseSvg(body).root), cost, body);
});

test('long addresses are read in linear time', () => {
  const size = 250_000;
  for (const address of [' '.repeat(size), '%61'.repeat(size / 3), '%C3 '.repeat(size / 4), '&#9;a'.repeat(size / 5), '% '.repeat(size / 2)]) {
    for (const body of [`<use href="#a${address}b"/>`, `<rect mask="url('#a${address}b')"/>`, `<rect style="fill:url('#a${address}b')"/>`]) {
      const started = performance.now();
      evaluateSvgReferenceCost(parseSvg(body).root);
      assert.ok(performance.now() - started < 2_000, body.slice(0, 40));
    }
  }
});
