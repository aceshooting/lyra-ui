import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-json-schema-viewer.js';
import type { JsonSchemaNode, LyraJsonSchemaViewer, SchemaValidationIssue } from '../../lr-json-schema-viewer.js';

const mount = (schema: unknown, maxDepth = 20, issues: readonly SchemaValidationIssue[] = []): Promise<LyraJsonSchemaViewer> =>
  fixture<LyraJsonSchemaViewer>(html`<lr-json-schema-viewer lang="en" .schema=${schema as JsonSchemaNode}
    .maxDepth=${maxDepth} .issues=${issues}></lr-json-schema-viewer>`);
const plain = (node: Element | null | undefined): string =>
  (node?.textContent ?? '').replace(/[\u2066\u2069]/g, '').replace(/\s+/g, ' ').trim();
const paths = (el: LyraJsonSchemaViewer): string[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-path]')].map((node) => node.dataset['path']!);
const nodeAt = (el: LyraJsonSchemaViewer, path: string): Element =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-path]')].find((node) => node.dataset['path'] === path)!.parentElement!;
const own = (el: LyraJsonSchemaViewer, path: string, name: string): Element | undefined =>
  [...nodeAt(el, path).children].find((child) => child.getAttribute('part') === name);
const omitted = (el: LyraJsonSchemaViewer, path = ''): string[] =>
  plain(own(el, path, 'omitted-keywords')).replace(/^Keywords not shown: /, '').split(', ').filter(Boolean);
const rows = (el: LyraJsonSchemaViewer, path = ''): string[] =>
  [...(own(el, path, 'constraints')?.children ?? [])].map(plain);
const notice = (el: LyraJsonSchemaViewer, name: string): string => plain(el.shadowRoot!.querySelector(`[part="${name}"]`));

describe('lr-json-schema-viewer names what it does not show', () => {
  it('renders boolean sub-schemas as nodes everywhere a schema may stand', async () => {
    const el = await mount({
      properties: { any: true, none: false, ref: { $ref: '#/$defs/open' }, tuple: { items: [true, false] } },
      patternProperties: { '^x-': true }, items: false, $defs: { open: true }, definitions: { shut: false },
      allOf: [true], anyOf: [false], oneOf: [true, false],
    });
    const type = (path: string): string => plain(nodeAt(el, path).querySelector('[part="type"]'));
    for (const path of ['/properties/any', '/properties/ref', '/properties/tuple/items/0', '/patternProperties/^x-', '/$defs/open', '/allOf/0', '/oneOf/0'])
      expect(type(path), path).to.equal('Any value allowed');
    for (const path of ['/properties/none', '/properties/tuple/items/1', '/items', '/definitions/shut', '/anyOf/0', '/oneOf/1'])
      expect(type(path), path).to.equal('No value allowed');
    expect(paths(el).some((path) => path.endsWith('/not'))).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="omitted-keywords"], [part="incomplete"]') === null).to.equal(true);
    await expect(el).shadowDom.to.be.accessible();
    for (const [path, record] of [['/properties/any', {}], ['/properties/none', { not: {} }]] as const) {
      const pending = oneEvent(el, 'lr-schema-select');
      nodeAt(el, path).querySelector('button')!.click();
      expect((await pending).detail).to.deep.equal({ schemaPath: path, schema: record });
    }
    el.selectedPath = '/oneOf/1';
    await el.updateComplete;
    expect(nodeAt(el, '/oneOf/1').getAttribute('part')).to.contain('node-selected');
    const { definitions, items, not }: JsonSchemaNode = { definitions: { any: true }, items: [false], not: false };
    expect([definitions, items, not]).to.deep.equal([{ any: true }, [false], false]);
    el.schema = false;
    await el.updateComplete;
    expect(type('')).to.equal('No value allowed');
  });

  it('reserves a selected boolean node past the render budget', async () => {
    const el = await mount({
      properties: Object.fromEntries(Array.from({ length: 600 }, (_, index) => [`p${index}`, true])), anyOf: [{ items: false }],
    });
    el.selectedPath = '/anyOf/0/items';
    await el.updateComplete;
    expect(paths(el)).to.include('/anyOf/0/items');
    expect(el.shadowRoot!.querySelectorAll('[part~="node"]').length).to.equal(500);
  });

  it('names standard keywords whose value has an unexpected type', async () => {
    const malformed = {
      type: 7, title: 1, description: {}, required: 'a', deprecated: 'yes', properties: [], patternProperties: 3,
      items: 'any', allOf: {}, enum: 'x', examples: 'x', uniqueItems: 1, minimum: null, $ref: 5, $id: 1, $schema: 2,
      $comment: 3, $defs: 4,
    };
    const el = await mount(malformed);
    expect(omitted(el).sort()).to.deep.equal(Object.keys(malformed).sort());
    const mixed = await mount({ type: ['string', 4], required: ['a', 5], properties: { a: true, 'b/c': 5, gone: null }, anyOf: [1] });
    expect(omitted(mixed).sort()).to.deep.equal(['anyOf/0', 'properties/b~1c', 'properties/gone', 'required', 'type']);
  });

  it('shows identity keywords, nested titles and required names without a property', async () => {
    const el = await mount({
      title: 'Root', $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'urn:tool', $comment: 'internal only',
      required: ['a', 'ghost'], properties: { a: { title: 'Alpha' } },
    });
    expect(rows(el)).to.deep.equal([
      'required: ["ghost"]', '$id: "urn:tool"', '$schema: "https://json-schema.org/draft/2020-12/schema"', '$comment: "internal only"',
    ]);
    expect(rows(el, '/properties/a')).to.deep.equal(['title: "Alpha"']);
    el.maxDepth = 0;
    await el.updateComplete;
    expect(rows(el)).to.include('required: ["a", "ghost"]');
  });

  it('marks nodes whose children lie beyond the depth ceiling', async () => {
    const schema = { properties: { a: { properties: { b: { type: 'string' }, c: true } }, leaf: { type: 'string' } } };
    const el = await mount(schema, 1);
    expect(plain(own(el, '/properties/a', 'depth-limit'))).to.equal('Nested schemas beyond depth 1 are not shown: b, c');
    expect(el.shadowRoot!.querySelectorAll('[part="depth-limit"]').length).to.equal(1);
    await expect(el).shadowDom.to.be.accessible();
    el.maxDepth = 2;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="depth-limit"]') === null).to.equal(true);
  });

  it('states and announces that a large or unreadable schema was only partly taken over', async () => {
    const text = 'Some parts of this schema were too large or could not be read, and are not shown.';
    const el = await mount({ type: 'object' });
    expect(notice(el, 'incomplete')).to.equal('');
    el.schema = { $defs: Object.fromEntries(Array.from({ length: 50_001 }, (_, index) => [`d${index}`, {}])), default: { cut: 'off' } };
    await el.updateComplete;
    expect(notice(el, 'incomplete')).to.equal(text);
    expect(sinkTexts()).to.include(text);
    expect(omitted(el)).to.include.members(['$defs/d49999', '$defs/d50000', 'default']);
    el.schema = { default: { run: () => 1 }, get secret() { return 1; } } as unknown as JsonSchemaNode;
    await el.updateComplete;
    expect(notice(el, 'incomplete')).to.equal(text);
    expect(omitted(el)).to.deep.equal(['secret']);
    el.schema = 'text' as unknown as JsonSchemaNode;
    await el.updateComplete;
    expect([el.schema === null, notice(el, 'incomplete')]).to.deep.equal([true, text]);
    el.schema = null;
    await el.updateComplete;
    expect(notice(el, 'incomplete')).to.equal('');
    el.schema = 'text' as unknown as JsonSchemaNode;
    await el.updateComplete;
    expect(notice(el, 'incomplete'), 'an unusable schema after an empty one').to.equal(text);
  });

  it('marks every cut value with an ellipsis', async () => {
    const long = 'x'.repeat(1_001);
    const el = await mount({ const: long, pattern: 'x'.repeat(1_000), default: { a: long }, $ref: `#/${long}` });
    const row = (key: string): string => rows(el).find((entry) => entry.startsWith(`${key}: `))!;
    expect(row('const').endsWith('x"…')).to.equal(true);
    expect(row('pattern').endsWith('x"')).to.equal(true);
    expect(row('default').endsWith('x…')).to.equal(true);
    expect(row('$ref').endsWith('x…')).to.equal(true);
  });

  it('names keywords of a referenced schema that the node overrides or passes over', async () => {
    const el = await mount({
      properties: { p: { $ref: '#/$defs/link', minimum: 1 }, same: { $ref: '#/$defs/end', maximum: 9 }, self: { $ref: '#', properties: { own: true } } },
      $defs: { link: { $ref: '#/$defs/end', minimum: 5 }, end: { maximum: 9, minimum: 0, 'x-run': true } },
    });
    expect(rows(el, '/properties/p')).to.deep.equal(['minimum: 1', 'maximum: 9', '$ref: #/$defs/link']);
    expect(omitted(el, '/properties/p')).to.deep.equal(['#/$defs/link/minimum', '#/$defs/end/minimum', '#/$defs/end/x-run']);
    expect(omitted(el, '/properties/same')).to.deep.equal(['#/$defs/end/x-run']);
    expect(paths(el), 'children beside a circular reference still show').to.include('/properties/self/properties/own');
  });

  it('keeps standard keywords ahead of unknown padding and names a circular property', async () => {
    const circular: Record<string, unknown> = { ...Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`x-${index}`, 1])), enum: 'no' };
    circular['required'] = ['loop'];
    circular['properties'] = { loop: circular };
    const el = await mount(circular, 20, [{ path: '/properties/loop', message: 'Loops' }]);
    expect(omitted(el)[0]).to.equal('enum');
    const stop = plain(el.shadowRoot!.querySelector('[part="node"] [part="node"]'));
    for (const text of ['loop', 'Required', 'Circular schema reference', 'Loops']) expect(stop).to.contain(text);
  });

  it('never renders two schemas with a different meaning as the same text', async () => {
    const el = await mount({});
    const render = async (schema: unknown): Promise<string> => {
      el.schema = schema as JsonSchemaNode;
      await el.updateComplete;
      return plain(el.shadowRoot!.querySelector('[part="tree"]'));
    };
    const refers = (no: unknown, own: object = { type: 'string' }): object => ({ properties: { a: { ...own, $ref: '#/$defs/no' } }, $defs: { no } });
    const properties = (...names: string[]): object => ({ properties: Object.fromEntries(names.map((name) => [name, {}])) });
    const pairs: ReadonlyArray<readonly [unknown, unknown]> = [
      ...['anyOf', 'oneOf', 'allOf'].map((key) => [{ [key]: [] }, {}] as const),
      [{ $ref: '#/$defs/e', $defs: { e: { anyOf: [] } } }, { $ref: '#/$defs/e', $defs: { e: {} } }],
      [properties('a'), { type: 'object', ...properties('a') }],
      [{ $ref: '#/$defs/o', $defs: { o: properties('a') } }, { $ref: '#/$defs/o', $defs: { o: { type: 'object', ...properties('a') } } }],
      [refers(false), refers(true)],
      [refers(false, { minimum: 1 }), refers(true, { minimum: 1 })],
      ...['not', 'if', 'then', 'else', 'items', 'additionalProperties'].map((key) => [properties(key), { [key]: {} }] as const),
      [properties('anyOf[0]'), { anyOf: [{}] }],
      [properties('items[0]'), { items: [{}] }],
      [properties('patternProperties[x]'), { patternProperties: { x: {} } }],
      [properties('$defs/x'), { $defs: { x: {} } }],
      [properties('properties/not'), properties('not')],
      [{ not: true }, { not: false }],
      [properties('ad\u200bmin'), properties('admin')],
      [properties('"ad\\u200bmin"'), properties('ad\u200bmin')],
      [properties(' a'), properties('a')],
      [properties('a  b'), properties('a b')],
      [properties(''), {}],
      [{ type: 'string | null' }, { type: ['string', 'null'] }],
      [{ 'a, b': 1 }, { a: 1, b: 1 }],
      [{ 'properties/x': 1, properties: {} }, { properties: { x: 1 } }],
    ];
    for (const [first, second] of pairs) {
      const text = await render(first);
      expect(await render(second), JSON.stringify([first, second])).to.not.equal(text);
    }
    expect(await render(properties('a\u{e0041}'))).to.contain('"a\\udb40\\udc41"');
  });

  it('says what a reference to a boolean schema accepts beside the keywords of the node', async () => {
    const types = (el: LyraJsonSchemaViewer, path: string): string[] =>
      [...nodeAt(el, path).querySelectorAll(':scope > button [part="type"]')].map(plain);
    const el = await mount({
      properties: {
        shut: { type: 'string', $ref: '#/$defs/no' },
        open: { description: 'Free', $ref: '#/$defs/any' },
        narrowed: { minimum: 1, $ref: '#/$defs/any' },
        chained: { $ref: '#/$defs/limited' },
        not: { type: 'string' },
      },
      required: ['not'], not: false, anyOf: [], $defs: { no: false, any: true, limited: { minimum: 1, $ref: '#/$defs/any' } },
    });
    expect(types(el, '/properties/shut')).to.deep.equal(['Type: string', 'No value allowed']);
    expect(types(el, '/properties/open')).to.deep.equal(['Any value allowed']);
    expect(types(el, '/properties/narrowed'), 'a node with its own limits accepts less').to.deep.equal([]);
    expect(types(el, '/properties/chained'), 'so does a reference that passes such limits').to.deep.equal([]);
    expect(rows(el)).to.deep.equal(['not: false', 'anyOf: []']);
    const property = nodeAt(el, '/properties/not').querySelector('button')!;
    expect(plain(property)).to.equal('properties/not Type: string Required');
    el.maxDepth = 0;
    await el.updateComplete;
    expect(plain(own(el, '', 'depth-limit'))).to.contain('properties/not');
    await expect(el).shadowDom.to.be.accessible();
  });

  it('shows issues that belong to no rendered node after the tree, with their path', async () => {
    const el = await mount({ properties: { a: { properties: { deep: true } } } }, 1, [
      { path: '/properties/a', message: 'Placed' },
      { path: '/properties/a/properties/deep', message: 'Too deep', severity: 'warning' },
    ]);
    const found = [...el.shadowRoot!.querySelectorAll('[part="issue"]')].map(plain);
    expect(found).to.deep.equal(['Error: Placed', 'Warning: /properties/a/properties/deep Too deep']);
    expect(el.shadowRoot!.querySelectorAll('[part="issue-path"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="tree"]')!.textContent).to.not.contain('Too deep');
  });
});
