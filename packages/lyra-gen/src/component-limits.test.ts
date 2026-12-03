import assert from 'node:assert/strict';
import test from 'node:test';
import { isolationCatalog as catalog } from '../test/fixtures/isolation/catalog.js';
import { parseIslands } from './islands.js';
import { createJsonViewStream } from './json-stream.js';
import { LINES_HEADER, parseLines } from './lines.js';
import { parseMarkup } from './parser.js';
import { validateView } from './runtime.js';

const context = { surfaceId: 'sample', revision: 1 };
const view = { version: '1', ...context, catalog: { id: catalog.id, version: catalog.version },
  root: { id: 'root', type: 'row', children: [{ id: 'a', type: 'text', props: { tone: 'a' } }, { id: 'b', type: 'text' }] } };
const markup = '<row id="root"><text id="a"/><text id="b"/></row>';
const lines = [`${LINES_HEADER} ${catalog.id} ${catalog.version}`, 'row#root', ' text#a', ' text#b'].join('\n');

test('only rendered nodes consume the component budget and the root is at depth one', () => {
  assert.ok(validateView(view, catalog, { limits: { maxComponents: 3, maxComponentDepth: 2 } }).ok);
  assert.ok(validateView(view, catalog).ok);
});

for (const [limits, code, path] of [
  [{ maxComponents: 2 }, 'limit.components', '/root/children/1'],
  [{ maxComponentDepth: 1 }, 'limit.component-depth', '/root/children/0']
] as const) {
  test(`${code} reports the offending component across structured input routes`, () => {
    const expected = { code, path };
    const check = (result: { readonly diagnostics: readonly { readonly code: string; readonly path?: string }[] }) => {
      assert.deepEqual(result.diagnostics.map(({ code, path }) => ({ code, path })), [expected]);
    };
    for (const recovery of ['strict', 'isolate'] as const) check(validateView(view, catalog, { recovery, limits }));
    const stream = createJsonViewStream({ catalog, limits, progressive: true });
    const source = JSON.stringify(view);
    stream.push(source.slice(0, -4));
    stream.push(source.slice(-4));
    check(stream.finish());
    const options = { ...context, catalog, limits };
    check(parseMarkup(markup, options));
    check(parseLines(lines, catalog, options));
    const island = parseIslands('~~~lyra\n' + markup + '\n~~~\n', options).parts[0];
    assert.ok(island?.kind === 'island');
    check(island.result);
  });
}
