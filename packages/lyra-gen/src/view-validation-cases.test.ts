/** One defect per view: the code that names it, and the same answer from a warm validation cache as from a fresh pass. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateCanonicalView, validatePatchedView, ViewValidationCache } from './isolation.js';
import type { LyraGenCatalog, LyraGenView } from './types.js';
import { isolationCatalog } from '../test/fixtures/isolation/catalog.js';

const catalog: LyraGenCatalog = { ...isolationCatalog, components: { ...isolationCatalog.components,
  link: { tag: 'a', properties: { href: { type: 'string' }, label: { type: 'string' } }, text: true },
  few: { tag: 'div', properties: {}, children: true, minChildren: 1, childLimits: { text: { min: 2, max: 2 } } },
  leaf: { tag: 'span', properties: {} },
  odd: { tag: 'span', properties: { size: { type: 'number' } }, validateProperties: () => 'wrong' as never },
  odder: { tag: 'span', properties: { size: { type: 'number' } }, validateProperties: () => ['bare', { path: 'no slash', message: ' ' }, { path: '/size', message: 'Too big.' }] as never },
} };
const text = { id: 't', type: 'text', text: 'x' };
const input = { id: 'i', type: 'input', props: { label: 'Name' }, bindings: { value: '/name' } };
const repeat = (child: unknown) => ({ id: 'many', type: 'row', repeat: { items: '/rows', key: '/id' }, children: [child] });
const query = (dataQuery: unknown) => ({ ...text, dataQuery });
const cases: [string, unknown, ...string[]][] = [
  ['a child that is no object', 'x', 'node.invalid'],
  ['an unknown role', { id: 'a', type: 'nope' }, 'catalog.component'],
  ['a role that is no string', { id: 'a', type: 7 }, 'catalog.component'],
  ['text on a role without text', { id: 'a', type: 'leaf', text: 'x' }, 'node.text'],
  ['text that is no string', { ...text, text: 7 }, 'node.text'],
  ['children on a leaf', { id: 'a', type: 'leaf', children: [text] }, 'children.forbidden'],
  ['children that are no list', { id: 'a', type: 'row', children: 'x' }, 'children.invalid'],
  ['children that are no list where a count applies', { id: 'a', type: 'few', children: 'x' }, 'children.invalid'],
  ['too few children of a role', { id: 'a', type: 'few', children: [{ id: 'l', type: 'leaf' }] }, 'children.role-min'],
  ['an identity used twice', { id: 'a', type: 'row', children: [text, text] }, 'identity.duplicate'],
  ['a binding that is no pointer', { ...input, bindings: { value: 7 } }, 'binding.unknown'],
  ['a binding on a role without bindings', { ...text, bindings: { tone: '/a' } }, 'binding.unknown'],
  ['two bindings that overlap', { id: 'a', type: 'row', children: [input, { ...input, id: 'j', bindings: { value: '/name/first' } }] }, 'identity.binding'],
  ['a live read that is no pointer', { ...text, liveReads: { tone: 7 } }, 'live.unknown'],
  ['a live read of an unknown property', { ...text, liveReads: { size: '/a' } }, 'live.unknown'],
  ['a live read of a URL', { id: 'a', type: 'link', liveReads: { href: '/a' } }, 'content.url-binding'],
  ['a query that is no object', query(7), 'query.invalid'],
  ['a query nobody declared', query({ name: 'orders' }), 'query.unknown'],
  ['a query parameter nobody declared', query({ name: 'metrics', params: { size: 1 } }), 'query.param'],
  ['a parameter given twice', query({ name: 'metrics', params: { scope: 'a' }, paramReads: { scope: '/name' } }), 'query.param'],
  ['a parameter read nobody declared', query({ name: 'metrics', paramReads: { size: '/name' } }), 'query.param'],
  ['a parameter read of everything', query({ name: 'metrics', paramReads: { scope: '' } }), 'query.pointer'],
  ['an item read outside a repeat', { ...text, itemReads: { tone: '/a' } }, 'item.outside'],
  ['an item read of an unknown property', repeat({ ...text, itemReads: { size: '/a' } }), 'item.unknown'],
  ['an item read that is no pointer', repeat({ ...text, itemReads: { tone: 7 } }), 'item.unknown'],
  ['an item read of a URL', repeat({ id: 'a', type: 'link', itemReads: { href: '/a' } }), 'content.url-binding'],
  ['computes that are no object', { ...text, computes: [] }, 'compute.invalid'],
  ['a compute that is no call', { ...text, computes: { tone: 7 } }],
  ['an action nobody declared', { id: 'a', type: 'button', text: 'x', action: { name: 'drop' } }, 'action.unknown'],
  ['an action on a role without events', { ...text, action: { name: 'save' } }, 'action.unknown'],
  ['an action payload against its schema', { id: 'a', type: 'button', text: 'x', action: { name: 'save', payload: null } }],
  ['a hidden control', { ...input, a11y: { hidden: true } }, 'a11y.interactive'],
  ['a hidden button', { id: 'a', type: 'button', text: 'x', a11y: { hidden: true } }, 'a11y.interactive'],
  ['a label on a role without one', { ...text, a11y: { label: 'x' } }, 'a11y.invalid'],
  ['a control without a name', { ...input, props: {} }, 'a11y.name'],
  ['a check that answers no list', { id: 'a', type: 'odd', props: { size: 1 } }, 'props.invalid'],
  ['a check that answers no objects', { id: 'a', type: 'odder', props: { size: 1 } }, 'props.invalid'],
];
const viewOf = (child: unknown, id = 'root'): LyraGenView => ({ version: '1', catalog: { id: 'iso', version: '1' }, surfaceId: 's', revision: 1, root: { id, type: 'row', children: [child, { id: 'last', type: 'text', text: 'kept' }] } }) as LyraGenView;
const plain = (value: unknown): string => JSON.stringify(value);

for (const recovery of ['strict', 'isolate'] as const) {
  test(`every defect is named by its code, with or without a cache (${recovery})`, () => {
    const cache = new ViewValidationCache();
    const missed: string[] = [];
    for (const [name, child, ...expected] of cases) {
      const view = viewOf(child);
      const fresh = validateCanonicalView(view, catalog, { recovery });
      const found = new Set([...fresh.diagnostics, ...(fresh.ok ? (fresh as { isolated?: { diagnostics?: { code: string }[] }[] }).isolated ?? [] : []).flatMap(entry => entry.diagnostics ?? [])].map(item => item.code));
      if (recovery === 'strict') {
        assert.equal(fresh.ok, false, name);
        for (const code of expected) if (!found.has(code)) missed.push(`${name}: ${[...found].join()}`);
      }
      for (let pass = 0; pass < 2; pass += 1) assert.equal(plain(validateCanonicalView(view, catalog, { recovery }, view, cache)), plain(fresh), `${name}, pass ${pass}`);
    }
    assert.deepEqual(missed, []);
  });
}

test('a view already proven valid is proven again only for another catalog or other limits', () => {
  const view = viewOf(text);
  const fresh = validatePatchedView(view, view, catalog, {});
  assert.ok(fresh.ok);
  assert.deepEqual((validateCanonicalView(fresh.value, catalog) as typeof fresh).value, fresh.value);
  for (const maxNodes of [40, 40, 3]) assert.equal(validatePatchedView(view, view, catalog, { limits: { maxNodes } }).ok, maxNodes === 40);
  assert.equal(validateCanonicalView(fresh.value, { ...catalog, version: '2' }).ok, false);
});

test('a warm cache keeps the warnings, templates and reads of the nodes it does not visit again', () => {
  const cache = new ViewValidationCache();
  const form = { id: 'f', type: 'form', children: [
    input,
    { id: 'hidden', type: 'row', a11y: { hidden: true }, children: [{ ...input, id: 'inner', bindings: { value: '/inner' } }] },
    { id: 'many', type: 'row', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'item', type: 'text', itemReads: { tone: '/tone' } }] },
    query({ name: 'metrics', paramReads: { scope: '/name' } }),
  ] };
  for (const id of ['root', 'root', 'other']) {
    const view = viewOf(form, id);
    assert.equal(plain(validateCanonicalView(view, catalog, {}, view, cache)), plain(validateCanonicalView(view, catalog, {})), id);
  }
});
