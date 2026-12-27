import assert from 'node:assert/strict';
import { test } from 'node:test';
import { render } from '@lit-labs/ssr';
import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
import * as fc from 'fast-check';
import { initialCatalog } from './catalog.js';
import { createSnapshot, createSurfaceState } from './runtime.js';
import { renderGenSnapshot } from './ssr.js';
import type { LyraGenSnapshot } from './runtime.js';
import type { JsonObject, LyraGenNode, LyraGenView } from './types.js';

test('static snapshot serialization round-trips arbitrary text without HTML or script delimiters', async () => {
  await fc.assert(fc.property(fc.string({ maxLength: 2000 }), text => {
    const snapshot = createSnapshot({ version: '1', surfaceId: 'serialization', revision: 0, catalog: { id: initialCatalog.id, version: initialCatalog.version }, root: { id: 'text', type: 'text', text } });
    const result = renderGenSnapshot(snapshot, initialCatalog);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.doesNotMatch(result.value.serialized, /[<>&\u2028\u2029]/u);
    const envelope = JSON.parse(result.value.serialized) as { snapshot: LyraGenSnapshot };
    assert.equal(envelope.snapshot.view.root.text, text);
    assert.deepEqual(envelope.snapshot.state, snapshot.state);
  }), { seed: 41202, numRuns: 200 });
});

const shown = (root: LyraGenNode): LyraGenView => ({ version: '1', surfaceId: 'static', revision: 0, catalog: { id: initialCatalog.id, version: initialCatalog.version }, root });
const rendered = (children: readonly LyraGenNode[], options: Parameters<typeof renderGenSnapshot>[2] = {}, values?: JsonObject) => {
  const view = shown({ id: 'root', type: 'stack', children });
  return renderGenSnapshot(createSnapshot(view, createSurfaceState(view, values)), initialCatalog, options);
};

test('a static snapshot shows state another node reads, supporting text and names of every control', async () => {
  const result = rendered([
    { id: 'name', type: 'input', props: { label: 'Name', value: 'Ada', hint: 'Full name', errorText: 'Too short', required: true }, bindings: { value: '/name' } },
    { id: 'copy', type: 'input', props: { label: 'Copy' }, reads: { value: '/name' } },
    { id: 'long', type: 'textarea', props: { label: 'Long', value: 'Text', hint: 'Any length', required: true } }, { id: 'plain', type: 'textarea', props: { label: 'Plain' } }, { id: 'spoken', type: 'input', a11y: { label: 'Spoken name' } },
    { id: 'on', type: 'switch', text: 'On', props: { checked: true, hint: 'Now' } }, { id: 'off', type: 'checkbox', text: 'Off', props: { required: true, value: 'yes', hint: 'Needed' } },
    { id: 'pick', type: 'select', props: { label: 'Pick', placeholder: 'Choose', hint: 'One' }, children: [{ id: 'one', type: 'option', props: { value: '1' }, text: 'One' }] },
    { id: 'form', type: 'form', props: { ariaLabel: 'Contact' }, children: [{ id: 'send', type: 'button', text: 'Send' }] },
    { id: 'table', type: 'table', props: { caption: 'T', columns: [{ key: 'c0', label: 'A', format: { kind: 'number', style: 'percent' } }, { key: 'c1', label: 'B' }], rows: [{ c0: 0.5, c1: 1 }] } },
  ], { locale: 'en' });
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  const html = await collectResult(render(result.value.template));
  for (const id of ['name', 'copy']) assert.match(html, new RegExp(`data-gen-id="${id}"[^]*?value="Ada"`, 'u'));
  for (const text of ['Full name', 'Too short', 'Any length', 'Needed', 'Choose', '50%', 'aria-label="Spoken name"', 'value="yes"']) assert.ok(html.includes(text), text);
});

test('a static snapshot refuses named slots, bad locales, unknown column formats and too much text', () => {
  const codes = (result: ReturnType<typeof rendered>): string[] => result.diagnostics.map(item => item.code);
  const text: LyraGenNode = { id: 'a', type: 'text', text: 'A' };
  assert.equal(rendered([{ ...text, slot: 'end' }]).ok, false);
  for (const locale of ['', 'not a locale', 'x'.repeat(65)]) assert.deepEqual(codes(rendered([text], { locale })), ['ssr.context'], locale);
  assert.equal(rendered([{ id: 't', type: 'table', props: { caption: 'T', columns: [{ key: 'c0', label: 'A', format: { kind: 'number', style: 'currency' } }], rows: [] } }], { locale: 'en' }).ok, false);
  assert.equal(rendered([{ ...text, text: '<'.repeat(200) }], { limits: { maxBytes: 900 } }).ok, false);
});

test('a control whose name is read from empty state carries no empty label', async () => {
  const reads = { label: '/title' };
  const result = rendered([
    { id: 'source', type: 'input', props: { label: 'Title', value: '' }, bindings: { value: '/title' } },
    { id: 'field', type: 'input', props: { label: 'Field' }, reads }, { id: 'area', type: 'textarea', props: { label: 'Area' }, reads },
    { id: 'pick', type: 'select', props: { label: 'Pick' }, reads, children: [{ id: 'one', type: 'option', props: { value: '1' }, text: 'One' }] },
    { id: 'form', type: 'form', props: { ariaLabel: 'Form' }, reads: { ariaLabel: '/title' }, children: [{ id: 'go', type: 'button', text: 'Go' }] },
  ]);
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  const html = await collectResult(render(result.value.template));
  assert.doesNotMatch(html, /aria-label(?:=""|[\s>])/u);
  assert.match(html, /aria-label="Title"/u);
});
