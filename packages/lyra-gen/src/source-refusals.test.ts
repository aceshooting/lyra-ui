/** What malformed or hostile model source answers in every format: a code at its place, and the preview shown before it stays. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { emitMarkup } from './authoring.js';
import { createCatalog } from './catalog.js';
import { createIslandParser } from './islands.js';
import { createJsonViewStream, parseJsonView } from './json-stream.js';
import { createLinesParser, parseLines } from './lines.js';
import { createMarkupElementReader, parseMarkup } from './parser.js';
import { createProgressiveMarkupParser } from './progressive.js';
import { validateView } from './runtime.js';
import type { LyraGenDiagnostic, LyraGenNode, LyraGenSchema, LyraGenView } from './types.js';

const text: LyraGenSchema = { type: 'string' };
const catalog = createCatalog({ id: 'source', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  text: { tag: 'p', properties: { tone: text }, text: true },
  field: { tag: 'input', properties: { value: text, label: text }, required: ['label'], accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'input', property: 'value' } } },
}, queries: { sales: { params: { type: 'object', properties: { region: text }, additionalProperties: false } } } });
const reference = { id: catalog.id, version: catalog.version };
const context = { catalog: reference, surfaceId: 's', revision: 0, allowedTags: ['stack', 'text', 'field'] };
const codes = (result: { readonly diagnostics: readonly LyraGenDiagnostic[] }): string[] => result.diagnostics.map(item => item.code);
const viewOf = (root: LyraGenNode): LyraGenView => ({ version: '1', catalog: reference, surfaceId: 's', revision: 0, root });

test('each node directive in Markup is refused by its own code when it has the wrong shape', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['reads={{"__proto__":"/a"}}', 'invalid-json-key'], ['reads={{"onclick":"/a"}}', 'invalid-reads'], ['reads={{"tone":1}}', 'invalid-reads'], ['reads={{"tone":"/a~2"}}', 'invalid-reads'], ['reads={["/a"]}', 'invalid-reads'],
    ['liveReads={{"onclick":"/a"}}', 'invalid-live-reads'], ['liveReads={{"tone":"a"}}', 'invalid-live-reads'], ['liveReads={null}', 'invalid-live-reads'],
    ['dataQuery={["sales"]}', 'invalid-data-query'], ['itemReads={null}', 'invalid-item-reads'], ['repeat={"/rows"}', 'invalid-repeat'], ['visible={1}', 'invalid-visible'],
  ];
  for (const [attribute, code] of cases) {
    const result = parseMarkup(`<text id="a" ${attribute}/>`, context);
    assert.equal(result.status, 'error', attribute);
    assert.equal(result.view, undefined);
    if (code !== 'invalid-json-key') assert.deepEqual(codes(result), [code], attribute);
  }
  assert.deepEqual(codes(parseMarkup(null as never, context)), ['invalid-input']);
  assert.throws(() => createMarkupElementReader(context).openTag('<text id="a"> more', 1), { code: 'trailing-content' });
});

test('a view with every node directive keeps its meaning through Markup', () => {
  const root: LyraGenNode = { id: 'root', type: 'stack', children: [
    { id: 'field', type: 'field', props: { label: 'Region' }, bindings: { value: '/region' } },
    { id: 'copy', type: 'text', text: 'Copy', reads: { tone: '/region' }, visible: { source: 'state', pointer: '/region', op: 'truthy' }, a11y: { description: 'A copy' } },
    { id: 'live', type: 'text', text: 'Live', liveReads: { tone: '/tone' }, dataQuery: { name: 'sales', paramReads: { region: '/region' } } },
    { id: 'rows', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'text', text: 'Row', itemReads: { tone: '/tone' } }] },
  ] };
  const checked = validateView(viewOf(root), catalog);
  assert.ok(checked.ok, JSON.stringify(checked.diagnostics));
  const source = emitMarkup(viewOf(root), catalog);
  assert.ok(source.ok, JSON.stringify(source.diagnostics));
  const parsed = parseMarkup(source.value, context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.view?.root)), root);
  const dotted = createCatalog({ id: 'dotted', version: '1', components: { text: { tag: 'p', properties: { 'a.b': text, id: text }, text: true } } });
  for (const key of ['a.b', 'id']) {
    const refused = emitMarkup({ ...viewOf({ id: 'a', type: 'text', props: { [key]: 'x' } }), catalog: { id: 'dotted', version: '1' } }, dotted);
    assert.deepEqual([refused.ok, codes(refused)], [false, ['authoring.property']], key);
  }
});

const json = (root: string, extra = ''): string => `{"version":"1","catalog":{"id":"source","version":"1"},"surfaceId":"s","revision":0,${extra}"root":${root}}`;
const jsonOptions = { catalog, surfaceId: 's', revision: 0, progressive: { minCodeUnits: 0 } } as unknown as Parameters<typeof createJsonViewStream>[0];

test('JSON with a wrong frame shows no preview and is refused at the end or where it breaks', () => {
  const good = '{"id":"root","type":"stack","children":[{"id":"a","type":"text","text":"A"},{"id":"b","type":"text","text":"B"}]}';
  const previews = (source: string): number => {
    const stream = createJsonViewStream(jsonOptions);
    let shown = 0;
    for (const character of source) if (stream.push(character).partial) shown++;
    assert.notEqual(stream.finish().status, source === json(good) ? 'error' : 'complete', source);
    return shown;
  };
  assert.ok(previews(json(good)) > 0);
  assert.equal(previews(json(good, '"grant":true,')), 0);
  assert.equal(previews(json('[1,{"id":"a","type":"text"}]')), 0);
  assert.equal(previews(json('null')), 0);
  // What is no node is left out of a preview instead of ending the stream with an exception.
  for (const child of ['null', '7', '"text"', '[]', '{}', '{"id":"x","type":"stack","children":"y"}']) assert.ok(previews(json(`{"id":"root","type":"stack","children":[${child},{"id":"a","type":"text","text":"A"},${child}]}`)) > 0, child);
  assert.ok(previews(json(`{"id":"root","type":"stack","children":[{"id":"a","type":"text","text":"A"},${Array.from({ length: 60 }, () => 'null').join(',')}]}`)) > 0);
  for (const broken of ['{"a":"\\q"}', '{"a":"\\u12G4"}', '{"a":"\u0001"}', '{"a":nul}', '{"a":01}', '[1}', '{"a" 1}', '{,}', '{"a":1,}']) {
    const result = parseJsonView(broken, jsonOptions);
    assert.equal(result.status, 'error', broken);
    assert.equal(result.view, undefined);
    assert.ok(codes(result).every(code => code.startsWith('json.')), `${broken} ${codes(result)}`);
  }
});

const header = 'lines/1 source 1';
test('a line that breaks the grammar names its defect, and what no role declares reaches validation', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['  stack#root', 'lines.indent'], ['text#a tone="x"y', 'lines.separator'], ['text#a tone=]', 'lines.value'], ['text#a @reads=[}', 'lines.json'], ['text#a tone={"a":1', 'lines.unterminated'], ['text#a @reads={"a":1}}', 'lines.separator'], ['text#a tone={"a":01}', 'lines.json'],
  ];
  for (const [line, code] of cases) {
    const result = parseLines(`${header}\n${line}\n`, catalog, { surfaceId: 's', revision: 0 });
    assert.deepEqual([result.ok, codes(result)[0]], [false, code], line);
  }
  assert.deepEqual(codes(parseLines('lines/1 {"id":"source"} 1\n', catalog, { surfaceId: 's', revision: 0 })), ['lines.catalog-mismatch']);
  assert.deepEqual(codes(parseLines('lines/1 "source"x 1\n', catalog, { surfaceId: 's', revision: 0 })), ['lines.separator']);
  const unknown = parseLines(`${header}\ntext#a color="red"\n`, catalog, { surfaceId: 's', revision: 0 });
  assert.ok(unknown.ok);
  assert.deepEqual(validateView(unknown.value, catalog).diagnostics.map(item => [item.code, item.path]), [['props.unknown', '/root/props/color']]);
  const stream = createLinesParser(catalog, { surfaceId: 's', revision: 0, progressive: {} });
  assert.deepEqual(stream.push(`${header}\n`), { status: 'incomplete', diagnostics: [] });
  assert.equal(stream.push('text#a color="red"\n').partial, undefined, 'a node that does not validate is not shown');
});

test('previews obey the tighter of the host and syntax limits, and never replace a shown node by another kind', () => {
  const deep = '<stack id="root"><stack id="one"><stack id="two"><text id="a">A</text>';
  const shownIn = (limits: object): boolean => createProgressiveMarkupParser({ ...context, catalog, progressive: { minCodeUnits: 0 }, ...limits }).push(deep).partial?.view.root.children?.[0]?.children !== undefined;
  assert.equal(shownIn({}), true);
  assert.equal(shownIn({ validationLimits: { maxComponentDepth: 2 } }), false);
  assert.equal(shownIn({ validationLimits: { maxComponentDepth: 2 }, limits: { maxComponentDepth: 8 } }), false);
  assert.equal(shownIn({ validationLimits: { maxComponentDepth: 8 }, limits: { maxComponentDepth: 8 } }), true);
  const growing = createProgressiveMarkupParser({ ...context, catalog, progressive: { minCodeUnits: 0 }, validationLimits: { maxNodes: 30 } });
  let previews = 0;
  growing.push('<stack id="root">');
  for (let index = 0; index < 20; index++) if (growing.push(`<text id="t${index}">${'T'.repeat(50)}</text>`).partial) previews++;
  assert.ok(previews > 0 && previews < 10, `${previews} previews inside the value budget`);
  const untuned = createProgressiveMarkupParser({ ...context, catalog });
  assert.equal(untuned.push('<stack id="root"><text id="a">A</text>').partial, undefined, 'the default interval waits for more');
  assert.ok(untuned.push(`<text id="b">${'B'.repeat(200)}</text>`).partial);
  const quoted = createProgressiveMarkupParser({ ...context, catalog, progressive: { minCodeUnits: 0 } });
  const partial = quoted.push('<stack id="root"><text id="a" tone={"a \\" > b"}>A</text>').partial;
  assert.equal(partial?.view.root.children?.[0]?.props?.['tone'], 'a " > b');
  assert.equal(quoted.push('</wrong><text id="b">B</text>').partial, undefined, 'a wrong end tag stops previews');
  assert.equal(quoted.finish().status, 'error');
});

test('an island preview uses the default interval and disappears once the island cannot be read', () => {
  const options = { ...context, limits: { maxLength: 400 }, progressive: { catalog } };
  const parser = createIslandParser(options);
  const open = parser.push(`~~~lyra\n<stack id="root"><text id="a">${'A'.repeat(200)}</text>\n`);
  const part = open.parts.at(-1);
  assert.ok(part?.kind === 'island' && part.partial);
  const failed = parser.push('B'.repeat(400));
  assert.deepEqual(codes(failed), ['source-length-limit']);
  const kept = failed.parts.at(-1);
  assert.ok(kept?.kind === 'island');
  assert.deepEqual([kept.partial, kept.source], [undefined, part.source]);
  assert.deepEqual(parser.push('more'), failed, 'a refused stream keeps its answer');
});
