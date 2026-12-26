import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  extractLitTemplateTags,
  parseOpeningTags,
  parseTagBindings,
} from './lit-template-tags.mjs';

test('parseTagBindings separates attributes, booleans, properties, and optional event bindings', () => {
  const withoutEvents = parseTagBindings('part="row" ?disabled=${a} .value=${b} @lr-change=${c} #priv=${d}');
  assert.deepEqual(
    withoutEvents.map(({ kind, name, exprIndex }) => ({ kind, name, exprIndex })),
    [
      { kind: 'attribute', name: 'part', exprIndex: -1 },
      { kind: 'boolean', name: 'disabled', exprIndex: -1 },
      { kind: 'property', name: 'value', exprIndex: -1 },
    ],
  );

  const withEvents = parseTagBindings(
    'data-x="1" ?open=__LYRA_EXPR_0__ .items=__LYRA_EXPR_1__ @lr-select=__LYRA_EXPR_2__',
    { includeEvents: true, booleanAsAttribute: true },
  );
  assert.deepEqual(
    withEvents.map(({ kind, name, exprIndex }) => ({ kind, name, exprIndex })),
    [
      { kind: 'attribute', name: 'data-x', exprIndex: -1 },
      { kind: 'attribute', name: 'open', exprIndex: 0 },
      { kind: 'property', name: 'items', exprIndex: 1 },
      { kind: 'event', name: 'lr-select', exprIndex: 2 },
    ],
  );
});

test('extractLitTemplateTags ignores HTML comments and plain templates, and resolves dynamic staticHtml tags', () => {
  const source = [
    "import { html } from 'lit';",
    "const notLit = `<lr-ignored></lr-ignored>`;",
    'export function view(tagName: unknown, val: string, onSelect: () => void) {',
    '  return staticHtml`',
    '    <!-- <lr-commented></lr-commented> -->',
    '    <lr-button variant="brand" @lr-click=${onSelect}></lr-button>',
    '    <${tagName} .value=${val}></${tagName}>',
    '  `;',
    '}',
  ].join('\n');

  const result = extractLitTemplateTags(source, 'demo.ts', {
    filter: (name) => name.startsWith('lr-'),
    includeEvents: true,
    resolveDynamicTag: (expr) => (expr?.type === 'Identifier' && expr.name === 'tagName' ? 'lr-menu' : null),
  });

  assert.equal(result.templates, 1);
  assert.deepEqual(
    result.tags.map((entry) => ({ tag: entry.tag, line: entry.line, bindings: entry.bindings.map((b) => b.display) })),
    [
      { tag: 'lr-button', line: 6, bindings: ['variant', '@lr-click'] },
      { tag: 'lr-menu', line: 7, bindings: ['.value'] },
    ],
  );
});

test('parseOpeningTags handles degenerate HTML comments cleanly', () => {
  const tags = parseOpeningTags('<!--><lr-a></lr-a><!---><lr-b></lr-b>', 10, {
    filter: (name) => name.startsWith('lr-'),
  });
  assert.deepEqual(tags.map((entry) => entry.tag), ['lr-a', 'lr-b']);
});
