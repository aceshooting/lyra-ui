import assert from 'node:assert/strict';
import { generateScopedDefinitions } from './generate-scoped-definitions.mjs';
const manifest = { modules: [
  { path: 'src/components/utility/example/example.class.ts', declarations: [{ kind: 'class', name: 'LyraExample', tagName: 'lr-example', customElement: true }] },
  { path: 'src/components/utility/child/child.class.ts', declarations: [{ kind: 'class', name: 'LyraChild', tagName: 'lr-child', customElement: true }] },
] };
const graph = { entries: [{ tag: 'lr-example', registers: ['lr-example', 'lr-child'] }, { tag: 'lr-child', registers: ['lr-child'] }] };
const output = generateScopedDefinitions(manifest, graph);
assert.doesNotMatch(output, /import\(/);
assert.match(output, /'lr-example': \['lr-child'\]/);
assert.doesNotMatch(output, /'lr-child':/);
assert.doesNotMatch(output, /from '\.\.\/components\//);
assert.equal(generateScopedDefinitions({ modules: [...manifest.modules].reverse() }, { entries: [...graph.entries].reverse() }), output);
assert.throws(() => generateScopedDefinitions(manifest, { entries: [{ tag: 'lr-example', registers: ['lr-missing'] }] }), /lr-missing/);
assert.throws(() => generateScopedDefinitions({ modules: [{ path: '../escape.ts', declarations: manifest.modules[0].declarations }] }, graph), /class module/);
assert.match(generateScopedDefinitions(manifest, { entries: [{ tag: 'lr-example', registers: ['lr-example'], unregistered: ['lr-child'] }, graph.entries[1]] }), /'lr-example': \['lr-child'\]/);
console.log('scoped definitions generator tests passed');
