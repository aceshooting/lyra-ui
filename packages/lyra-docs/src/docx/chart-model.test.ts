import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDocxChart } from './chart-model.js';
import { chartPlacements } from './eigenpal-charts.js';
import { chartFixture, chartXml, representativeFixture } from '../../test/corpus.js';
const store = await import('@docx-editor.dev/core/store');

test('column and line charts read their cached categories, series and title', () => {
  assert.deepEqual(parseDocxChart(chartXml('column')), {
    type: 'bar', stacked: false, title: 'Quarterly column', labels: ['North', 'South', 'East'],
    series: [{ label: 'Sales', data: [12, 7, 9] }, { label: 'Costs', data: [8, 5, 4] }],
  });
  const line = parseDocxChart(chartXml('line'));
  assert.equal(line?.type, 'line');
  assert.deepEqual(line?.series, [{ label: 'Trend', data: [1, 4, 2] }]);
  assert.equal(Object.isFrozen(line), true);
});

test('stacked bars, sparse points and missing labels keep their positions', () => {
  const xml = chartXml('column').replace('<c:grouping val="clustered"/>', '<c:grouping val="stacked"/>')
    .replace('<c:pt idx="1"><c:v>7</c:v></c:pt>', '').replaceAll('<c:pt idx="2"><c:v>East</c:v></c:pt>', '');
  const model = parseDocxChart(xml)!;
  assert.equal(model.stacked, true);
  assert.deepEqual(model.labels, ['North', 'South', '3']);
  assert.deepEqual(model.series[0]!.data, [12, null, 9]);
});

test('unsupported kinds, malformed XML, DTDs and empty data are not painted', () => {
  assert.equal(parseDocxChart(chartXml('pie')), null);
  assert.equal(parseDocxChart('<c:chartSpace'), null);
  assert.equal(parseDocxChart('<!DOCTYPE x [<!ENTITY a "b">]>' + chartXml('column')), null);
  assert.equal(parseDocxChart('<x xmlns="urn:other"/>'), null);
  assert.equal(parseDocxChart(chartXml('column').replace(/<c:v>\d+<\/c:v>/g, '<c:v>n/a</c:v>')), null);
  assert.equal(parseDocxChart('<?xml version="1.0"?><?evil?>' + chartXml('column')), null);
});

test('series, points and text are bounded', () => {
  // `chartXml` has two series. A chart over a limit keeps the placeholder instead of losing data.
  const many = (times: number) => chartXml('column').replace(/<c:ser>[\s\S]*<\/c:ser>/, match => match.repeat(times));
  assert.equal(parseDocxChart(many(32))!.series.length, 64);
  assert.equal(parseDocxChart(many(33)), null);
  const long = chartXml('column').replace('Quarterly column', 'x'.repeat(1000));
  assert.equal(parseDocxChart(long)!.title.length, 256);
  // The bound never divides a surrogate pair, and text delivered in many chunks stays bounded.
  const astral = chartXml('column').replace('Quarterly column', `${'x'.repeat(255)}\u{1F600}`);
  assert.equal(parseDocxChart(astral)!.title, 'x'.repeat(255));
  const entities = chartXml('column').replace('Quarterly column', '&amp;'.repeat(5000));
  assert.equal(parseDocxChart(entities)!.title, '&'.repeat(256));
  const far = chartXml('column').replace('<c:pt idx="2"><c:v>9</c:v></c:pt>', '<c:pt idx="2"><c:v>9</c:v></c:pt><c:pt idx="99999"><c:v>1</c:v></c:pt>');
  assert.equal(parseDocxChart(far), null);
});

test('a chart that could be painted only in part keeps the placeholder', () => {
  const column = chartXml('column'), group = (kind: string) => /<c:(lineChart|barChart)>[\s\S]*<\/c:\1>/.exec(chartXml(kind as 'line'))![0];
  const [bar, line] = [group('column'), group('line')];
  for (const extra of [line, bar, line.replaceAll('lineChart', 'scatterChart')]) {
    assert.equal(parseDocxChart(column.replace(bar, bar + extra)), null);
    assert.equal(parseDocxChart(column.replace(bar, extra + bar)), null);
  }
  for (const idx of ['2000', '1000000000', '9'.repeat(400)]) for (const value of ['<c:v>1</c:v>', ''])
    assert.equal(parseDocxChart(column.replace('<c:pt idx="2"><c:v>9</c:v></c:pt>', `<c:pt idx="2"><c:v>9</c:v></c:pt><c:pt idx="${idx}">${value}</c:pt>`)), null, idx);
});

test('chart placements skip chart-free documents, parse each chart part once and isolate a broken part', () => {
  const read = (bytes: Uint8Array) => { const result = store.readOoxmlPackage(bytes); assert(result.ok); return result.package; };
  const plain = read(representativeFixture()), main = plain.parts.get(plain.mainDocumentPart)!;
  let walked = false;
  const guarded = { ...main, get root() { walked = true; return main.root; } };
  assert.deepEqual(chartPlacements({ ...plain, parts: new Map([...plain.parts, [main.name, guarded]]) }), []);
  assert.equal(walked, false);
  const charts = read(chartFixture()), partBytes = new Map(charts.partBytes);
  partBytes.set('/word/charts/chart2.xml', Uint8Array.of(0xff, 0xfe));
  const first = chartPlacements({ ...charts, partBytes }), second = chartPlacements({ ...charts, partBytes });
  assert.equal(first.length, 1);
  assert.equal(second[0]?.model, first[0]!.model);
  assert.equal(second[0], first[0]);
});

test('chart placements preserve placement wrapper identity and skip untouched frozen paragraphs across prose edits', () => {
  const result = store.readOoxmlPackage(chartFixture());
  assert(result.ok);
  const pkg = result.package;
  const main = pkg.parts.get(pkg.mainDocumentPart)!;
  const body = main.root.children.find(c => c.kind !== 'textValue' && c.localName === 'body')!;
  assert(body.kind !== 'textValue');
  let childReads = 0;
  const trackedParagraph = Object.freeze({
    kind: 'generic' as const,
    id: 'p-tracked',
    namespaceUri: body.namespaceUri,
    localName: 'p',
    attributes: Object.freeze([]),
    namespaceBindings: Object.freeze([]),
    get children() { childReads += 1; return Object.freeze([]); },
  });
  const makePkg = (suffix: string) => {
    const editedParagraph = Object.freeze({
      kind: 'generic' as const,
      id: `p-edit-${suffix}`,
      namespaceUri: body.namespaceUri,
      localName: 'p',
      attributes: Object.freeze([]),
      namespaceBindings: Object.freeze([]),
      children: Object.freeze([]),
    });
    const nextBody = Object.freeze({ ...body, children: Object.freeze([...body.children, trackedParagraph, editedParagraph]) });
    const nextMain = { ...main, root: Object.freeze({ ...main.root, children: Object.freeze(main.root.children.map(c => c === body ? nextBody : c)) }) } as typeof main;
    return { ...pkg, parts: new Map(pkg.parts).set(pkg.mainDocumentPart, nextMain) };
  };
  const first = chartPlacements(makePkg('0'));
  childReads = 0;
  for (let k = 1; k <= 10; k += 1) {
    const next = chartPlacements(makePkg(String(k)));
    assert.equal(next.length, first.length);
    assert.equal(next[0], first[0]);
  }
  assert.equal(childReads, 0, 'untouched frozen paragraphs must not be descended into on subsequent prose edits');
});

test('blank or non-integer indexes, outer category levels, CDATA and cell-linked titles keep their meaning', () => {
  const column = chartXml('column');
  for (const idx of ['', ' ', '1e1', '-0', '0x1']) {
    const xml = column.replace('<c:pt idx="2"><c:v>9</c:v></c:pt>', `<c:pt idx="2"><c:v>9</c:v></c:pt><c:pt idx="${idx}"><c:v>99</c:v></c:pt>`);
    assert.deepEqual(parseDocxChart(xml)!.series[0]!.data, [12, 7, 9], idx);
  }
  const multi = '<c:cat><c:multiLvlStrRef><c:f>Sheet1!$A$2:$B$4</c:f><c:multiLvlStrCache><c:ptCount val="3"/>' +
    '<c:lvl><c:pt idx="0"><c:v>Jan</c:v></c:pt><c:pt idx="1"><c:v>Feb</c:v></c:pt><c:pt idx="2"><c:v>Mar</c:v></c:pt></c:lvl>' +
    '<c:lvl><c:pt idx="0"><c:v>Q1</c:v></c:pt></c:lvl></c:multiLvlStrCache></c:multiLvlStrRef></c:cat>';
  const grouped = column.replace(/<c:cat>[\s\S]*?<\/c:cat>/g, multi);
  assert.deepEqual(parseDocxChart(grouped)!.labels, ['Jan', 'Feb', 'Mar']);
  const cdata = column.replace('<c:v>North</c:v>', '<c:v><![CDATA[North & <West>]]></c:v>');
  assert.equal(parseDocxChart(cdata)!.labels[0], 'North & <West>');
  const linked = column.replace(/<c:title>[\s\S]*?<\/c:title>/, '<c:title><c:tx><c:strRef><c:f>Sheet1!$A$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Linked title</c:v></c:pt></c:strCache></c:strRef></c:tx></c:title>');
  assert.equal(parseDocxChart(linked)!.title, 'Linked title');
});

test('chart placements skip markup-compatibility fallbacks and list each drawing once', () => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  let next = 0;
  const node = (namespaceUri: string, localName: string, children: unknown[] = [], attributes: unknown[] = []) =>
    ({ kind: 'generic', id: `n${next++}`, namespaceUri, localName, attributes, namespaceBindings: [], children });
  const chart = () => node(C, 'chart', [], [{ namespaceUri: R, localName: 'id', value: 'rIdChart' }]);
  const chosen = node(W, 'drawing', [chart()]), fallback = node(W, 'drawing', [chart()]), doubled = node(W, 'drawing', [chart(), chart()]);
  const root = node(W, 'document', [node(W, 'body', [node(W, 'p', [node(W, 'r', [
    node(MC, 'AlternateContent', [node(MC, 'Choice', [chosen]), node(MC, 'Fallback', [fallback])]), doubled])])])]);
  const name = '/word/document.xml';
  const pkg = { mainDocumentPart: name, parts: new Map([[name, { name, root }]]),
    relationships: new Map([[name, [{ id: 'rIdChart', type: `${R}/chart`, rawTarget: 'charts/chart1.xml' }]]]),
    partBytes: new Map([['/word/charts/chart1.xml', new TextEncoder().encode(chartXml('column'))]]) };
  const placements = chartPlacements(pkg as unknown as Parameters<typeof chartPlacements>[0]);
  assert.deepEqual(placements.map(entry => entry.drawingId), [chosen.id, doubled.id]);
});
