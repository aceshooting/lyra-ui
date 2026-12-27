import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { docxFixture, relationship } from '../../test/admission-fixtures.js';
import { admitDocx } from './admission.js';
import { evaluateSvgReferenceCost, recordSvgElement, type SvgNodeRecord } from './svg-reference-limits.js';

const coreRequire = createRequire(createRequire(import.meta.url).resolve('@aceshooting/lyra-ui/package.json'));
const fc = coreRequire('fast-check');
const { propertyRuns } = coreRequire('./test/property-options.ts');

// Few elements, of which each reference draws 11,111.
const tree = `<g id="t0">${'<circle/>'.repeat(10)}</g>${[1, 2, 3].map(level => `<g id="t${level}">${`<use href="#t${level - 1}"/>`.repeat(10)}</g>`).join('')}`;
const defs = `<defs>${tree}${['marker id="k"', 'mask id="m"', 'pattern id="p"'].map(tag => `<${tag}><use href="#t3"/></${tag.split(' ')[0]}>`).join('')}</defs>`;
const path = `M0 0${' L1 1'.repeat(12)}`, shapes = `<g class="o">${'<rect class="i" id="x"/>'.repeat(12)}</g>`;
const admitted = async (body: string): Promise<boolean> => (await admitDocx(docxFixture({
  'word/media/pic.svg': new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`),
  'word/_rels/document.xml.rels': relationship('media/pic.svg', 'image', 'Internal'),
}))).ok;
const sheet = (css: string): string => `<style><![CDATA[${css}]]></style>`;
const one = (...values: string[]) => fc.constantFrom(...values);
/** Places for a rule, in which it applies on some device or in some browser. */
const place = one('RULE', '@media all{RULE}', '@media (min-width:1px){RULE}', '@supports (fill:red){RULE}', '@layer a{RULE}', '@scope (svg){RULE}', 'svg{RULE}', '@container (width>1px){RULE}',
  '@media all{svg{RULE}}', '/* { */RULE', '<!-- RULE -->', '@font-face{font-family:a}RULE', '.none{fill:none}RULE', 'RULE}', 'RULE{', 'RULE/*', 'a{b:"\nRULE');

test('no form of a style hides an expensive reference from the admission', async () => {
  const subject = fc.oneof(
    fc.record({ body: fc.constant(`<g class="o"><path class="i" id="x" d="${path}"/></g>`), name: one('path', '*'), property: one('marker', 'marker-mid', 'MARKER-MID'), id: fc.constant('k') }),
    fc.record({ body: fc.constant(shapes), name: one('rect', '*'), property: one('mask', '-webkit-mask', 'mask-image', 'clip-path', 'filter', 'backdrop-filter', 'unheard-of'), id: fc.constant('m') }),
    fc.record({ body: fc.constant(shapes), name: one('rect', '*'), property: one('fill', 'stroke', 'Fill'), id: fc.constant('p') }),
  );
  await fc.assert(fc.asyncProperty(
    subject, place,
    one('NAME', '.i', '#x', 'NAME.i', 'g NAME', 'svg>g>NAME', '.o .i', 'NAME:hover', 'NAME[class]', ':is(NAME,a)', 'a,NAME', 'NAME,a', ':root NAME', 'g/**/ NAME', 'NAME:not(a,b)', '|NAME', '*|NAME'),
    one('url(#ID)', 'url("#ID")', 'URL( \'#ID\' )', 'var(--r)', 'var(--none,url(#ID))', 'url(#ID)!important', 'url(#ID) unheard-of', 'if(else:url(#ID))', 'url(#ID', '/**/url(#ID)'),
    one('', 'color:red;', ';;', 'x;', '--a:";";', '--a:{};', '(;', '*zoom:1;', 'font:12px "a;b";'), one('', ';', ';color:red', ';(', ';x{}', ';"', '/*', ';fill:bogus', ';--b:url(x', '!ie'),
    async ({ body, name, property, id }: Record<string, string>, where: string, selector: string, value: string, before: string, after: string) => {
      const rule = `${selector.replace('NAME', () => name!)}{${before}${property}:${value.replace('ID', () => id!)}${after}}`;
      const css = `:root{--r:url(#${id})}${where.replace('RULE', () => rule)}`;
      assert.equal(await admitted(sheet(css) + defs + body), false, css);
    }), propertyRuns());
});

test('a rule ends an expensive reference only when it certainly applies', async () => {
  const body = `<g marker-mid="url(#k)"><path class="i" d="${path}"/></g>`;
  assert.equal(await admitted(sheet('path{marker-mid:none}') + defs + body), true);
  await fc.assert(fc.asyncProperty(
    one('path', '.i', 'path.i', 'g path', '*'), fc.array(one('color:red', 'marker-mid:none', 'marker-mid:initial'), { maxLength: 3 }), fc.nat(12), fc.nat(4),
    async (selector: string, extra: string[], obstacle: number, choice: number) => {
      const rule = (names: string, value: string) => `${names}{${[...extra, `marker-mid:${value}`].join(';')}}`;
      const plain = rule(selector, 'none'), later = ['inherit', 'unset', 'revert', 'revert-layer', 'var(--x)'][choice]!;
      const css = [
        rule(`${selector}${[':hover', '[x]', '::before', ':not(*)', ':empty'][choice]}`, 'none'), rule(`${selector},${['', ':::x', '#1', 'a:b', '%'][choice]}`, 'none'),
        `${['@media print', '@supports (x:y)', '@layer a', '@scope (a)', 'a'][choice]}{${plain}}`, `${plain}${[`path{marker-mid:${later}}`, `.i{marker-mid:${later}}`, `*{all:${later}}`, `g>path{marker-mid:${later}!important}`, `path{marker-mid:${later}`][choice]}`,
        `${['@namespace "x";', '@unheard-of;', 'x;', '}', ')'][choice]}${plain}`, `${plain}${['}', '{', '/*', '"', 'a{'][choice]}`, rule(`${['PATH', '|path', 'x|path', 'b>path', '.I'][choice]}`, 'none'),
        rule(selector, later).replaceAll(':none', ':x').replaceAll(':initial', ':x'), `${selector}{marker-mid:${later}!important;marker-mid:none}`, `${selector}{marker-mid:none;marker:${later}}`, rule(selector, ['url(#\u007f)', 'url(#a b)', 'url(#)', 'url(#a) x', 'url( # a)'][choice]!), rule('a', 'none'), `${plain}path{${['&', 'x', '(', '*x:1', '"'][choice]}}`,
      ][obstacle]!;
      assert.equal(await admitted(sheet(css) + defs + body), false, css);
    }), propertyRuns());
});

test('CSS without a value that ends a reference never lowers the cost of a picture', async () => {
  const element = (name: string, attributes: Record<string, string>, ...children: SvgNodeRecord[]): SvgNodeRecord => {
    const record = recordSvgElement(name, true, Object.entries(attributes).map(([local, value]) => ({ local, uri: '', value })));
    record.children.push(...children);
    return record;
  };
  const picture = (style?: string) => element('svg', {},
    element('defs', {}, element('marker', { id: 'k' }, element('circle', {}), element('circle', {}), element('circle', {})), element('mask', { id: 'm' }, element('circle', {})), element('pattern', { id: 'p' }, element('circle', {}), element('circle', {}), element('circle', {}))),
    element('g', { 'fill': 'url(#p)', 'marker-mid': 'url(#k)', 'class': 'o' }, element('path', { d: 'M0 0L1 1L2 2', class: 'i', mask: 'url(#m)', ...(style === undefined ? {} : { style }) }), element('rect', { stroke: 'url(#p)' })));
  const plain = evaluateSvgReferenceCost(picture());
  assert.ok(plain > 10 && Number.isFinite(plain));
  const soup = fc.array(one('path', 'rect', 'g', '.i', '.o', '*', ' ', '>', ',', ':', ';', '{', '}', '(', ')', '[', ']', '"', '\'', '/*', '*/', '\\', '\n', '@media', '@layer', '!important', '--x', 'var(--x)', 'url(#k)', 'url(#p)', 'url(',
    'fill:', 'stroke:', 'marker-mid:', 'marker:', 'mask:', 'd:', 'all:', 'inherit', 'unset', 'revert', 'x', '1', '{fill:inherit}', 'path{marker-mid:url(#k)}', 'rect{mask:url(#m)}', '\u00e9', '\u212a', '&'), { maxLength: 24 })
    .map((parts: string[]) => parts.join(''));
  // Broken text counts as unknown at once, so most inputs are complete.
  const declaration = fc.tuple(one('fill', 'stroke', 'marker-mid', 'marker', 'mask', 'd', 'color', 'marker-end'), one('inherit', 'unset', 'revert', 'var(--x)', 'url(#k)', 'url(#p)', 'url(#p) x', 'x', '', 'url(#\u007f)'), one('', '', '!important'))
    .map(([property, value, end]: string[]) => `${property}:${value}${end}`);
  const declarations = fc.array(declaration, { minLength: 1, maxLength: 3 }).map((list: string[]) => list.join(';'));
  const rules = fc.array(fc.tuple(one('path', 'rect', 'g', '.i', '.o', '*', 'g path', '.o>rect', 'PATH', 'path,rect', 'path:hover'), declarations), { minLength: 1, maxLength: 3 })
    .map((list: string[][]) => list.map(([selector, block]) => `${selector}{${block}}`).join(''));
  await fc.assert(fc.property(fc.oneof(soup, rules, rules), fc.oneof(soup, declarations, declarations), (css: string, style: string) => {
    assert.ok(evaluateSvgReferenceCost(picture(), [css]) >= plain, css);
    assert.ok(evaluateSvgReferenceCost(picture(style)) >= plain, style);
    assert.ok(evaluateSvgReferenceCost(picture(style), [css, 'g{color:red}']) >= plain, `${css} | ${style}`);
  }), propertyRuns(2_000));
});
