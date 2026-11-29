import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { create, ts } from '@custom-elements-manifest/analyzer';
import { publicStorybookManifest } from '../../../.storybook/storybook-manifest.js';
import { createManifestInheritanceFixture } from './fixtures/manifest-inheritance.mjs';
import { compactManifest, expandManifestInheritance } from './manifest-compact.mjs';

const fixture = createManifestInheritanceFixture();

const compact = compactManifest(fixture);
const base = compact.modules[0].declarations[0];
const child = compact.modules[1].declarations[0];
const mixed = compact.modules[2].declarations[0];
assert.deepEqual(base.members.map(({ name }) => name), ['locale', 'setRangeText', 'setRangeText']);
assert.equal(
  compact.modules.some((module) => module.declarations.some((declaration) =>
    declaration.members?.some((member) => member.name === 'defaultStrings'))),
  false,
  'generated protected component-default catalogs must not enter the published CEM surface',
);
assert.deepEqual(child.members.map(({ name }) => name), ['value', 'setRangeText']);
assert.deepEqual(child.attributes.map(({ name }) => name), ['value']);
assert.deepEqual(child.slots.map(({ name }) => name), ['', 'label']);
assert.equal(child.slots.find(({ name }) => name === 'label').description, 'The child-specific label.');
assert.deepEqual(child.cssProperties.map(({ name }) => name), ['--lr-fixture-base-color', '--lr-fixture-child-color']);
assert.equal(child.cssProperties[0].default, 'blue');
// Unlike members/attributes/events/slots/cssProperties, cssParts are never pruned back off a
// resolvable subclass: `::part()` consumers (docs generators, editor tooling, ::part() lint
// checks) look a tag's parts up per element and do not walk the JS superclass chain the way a
// TypeScript consumer naturally does for the JS-facing surfaces. This mirrors how `cssStates` --
// never listed in `INHERITABLE_ARRAYS` at all -- already survives compaction unpruned.
assert.deepEqual(child.cssParts.map(({ name }) => name), ['base', 'control']);
assert.deepEqual(mixed.members.map(({ name }) => name), ['mixedValue']);
assert.deepEqual(compactManifest(compact), compact, 'compaction must be idempotent');

const expanded = expandManifestInheritance(compact);
assert.deepEqual(
  expanded.modules[1].declarations[0].members.map(({ name }) => name),
  ['locale', 'setRangeText', 'setRangeText', 'value'],
);
assert.equal(
  expanded.modules[1].declarations[0].members.filter(({ name }) => name === 'setRangeText').length,
  2,
  'an own overload replaces only its matching inherited signature without collapsing siblings',
);
assert.deepEqual(expanded.modules[1].declarations[0].attributes.map(({ name }) => name), ['locale', 'value']);
assert.deepEqual(
  expanded.modules[1].declarations[0].events.map(({ name }) => name),
  ['lr-change', 'lr-ready'],
);
assert.deepEqual(
  expanded.modules[1].declarations[0].slots.map(({ name }) => name),
  ['', 'label'],
);
assert.equal(
  expanded.modules[1].declarations[0].slots.find(({ name }) => name === 'label').description,
  'The child-specific label.',
);
assert.deepEqual(
  expanded.modules[1].declarations[0].cssParts.map(({ name }) => name),
  ['base', 'control'],
);
assert.deepEqual(
  expanded.modules[1].declarations[0].cssProperties.map(({ name }) => name),
  ['--lr-fixture-base-color', '--lr-fixture-child-color'],
);
assert.equal(expanded.modules[1].declarations[0].cssProperties[0].default, 'blue');
assert.deepEqual(expanded.modules[2].declarations[0].members.map(({ name }) => name), ['mixedValue']);

const storybook = publicStorybookManifest(compact);
const storybookChild = storybook.modules[1].declarations[0];
assert.deepEqual(
  storybookChild.members.map(({ name }) => name),
  ['locale', 'setRangeText', 'setRangeText', 'value'],
  'Storybook autodocs must receive inherited public members and every method overload',
);
assert.deepEqual(storybookChild.events.map(({ name }) => name), ['lr-change', 'lr-ready']);
assert.deepEqual(storybookChild.slots.map(({ name }) => name), ['', 'label']);
assert.deepEqual(storybookChild.cssParts.map(({ name }) => name), ['base', 'control']);
assert.deepEqual(
  storybookChild.cssProperties.map(({ name }) => name),
  ['--lr-fixture-base-color', '--lr-fixture-child-color'],
);

// A subclass that re-types an inherited member is an override, not a redundant inherited copy.
// Before `type` joined SUBCLASS_ANNOTATION_KEYS this entry was pruned, so the published manifest
// reported the BASE type text plus a false `inheritedFrom` -- and that text is what the generated
// reference, the editor data and the React/Vue/Svelte declarations all read.
{
  const retyped = {
    schemaVersion: '2.1.0',
    modules: [
      {
        kind: 'javascript-module',
        path: 'base.js',
        declarations: [
          {
            kind: 'class',
            name: 'FixtureBase',
            members: [
              {
                kind: 'field',
                name: 'languages',
                privacy: 'public',
                type: { text: 'Readonly<Record<string, unknown>> | undefined' },
              },
            ],
          },
        ],
      },
      {
        kind: 'javascript-module',
        path: 'child.js',
        declarations: [
          {
            kind: 'class',
            name: 'FixtureChild',
            superclass: { name: 'FixtureBase', module: 'base.js' },
            members: [
              {
                kind: 'field',
                name: 'languages',
                privacy: 'public',
                // `type` is the ONLY field that differs from the base entry. Every other
                // annotation is identical on purpose: if this fixture also varied `default` or
                // `description`, the override would survive through one of the pre-existing keys
                // and the assertion below would pass even with `type` absent from
                // SUBCLASS_ANNOTATION_KEYS -- proving nothing.
                type: { text: 'Readonly<Record<string, unknown>>' },
                inheritedFrom: { name: 'FixtureBase', module: 'base.js' },
              },
            ],
          },
        ],
      },
    ],
  };

  const compactRetyped = compactManifest(retyped);
  const childMember = compactRetyped.modules[1].declarations[0].members?.find(
    ({ name }) => name === 'languages',
  );
  assert.ok(
    childMember,
    'a subclass that narrows an inherited member type must survive compaction, not be pruned as an inherited copy',
  );
  assert.equal(
    childMember.type.text,
    'Readonly<Record<string, unknown>>',
    'the retained override must carry the subclass type, not the base type',
  );

  const expandedRetyped = expandManifestInheritance(compactRetyped);
  assert.equal(
    expandedRetyped.modules[1].declarations[0].members.find(({ name }) => name === 'languages').type
      .text,
    'Readonly<Record<string, unknown>>',
    'expansion must let the subclass type win over the inherited one',
  );
}



const deprecatedRecord = {
  kind: 'property', name: 'legacy', since: '21.0.0', removalNotBefore: '23.0.0',
  replacement: { kind: 'property', name: 'current' }, rationale: 'Use the canonical name.',
};
const deprecatedFixture = { modules: [{ path: 'fixture.ts', declarations: [{
  name: 'Fixture', deprecations: [deprecatedRecord],
  members: [{ kind: 'field', name: 'legacy', deprecated: true, type: { text: 'string' }, deprecation: deprecatedRecord }],
  attributes: [{ name: 'legacy', deprecated: true, fieldName: 'legacy', deprecation: deprecatedRecord }],
}]}] };
const compactDeprecated = compactManifest(deprecatedFixture);
const compactDeclaration = compactDeprecated.modules[0].declarations[0];
assert.deepEqual(compactDeclaration.deprecations, [deprecatedRecord]);
assert.equal(compactDeclaration.members[0].deprecation, undefined);
assert.equal(compactDeclaration.members[0].deprecationRef, 'property:legacy');
assert.deepEqual(expandManifestInheritance(compactDeprecated), deprecatedFixture);
assert.deepEqual(compactManifest(compactDeprecated), compactDeprecated);
compactDeclaration.members[0].deprecationRef = 'property:missing';
assert.throws(() => expandManifestInheritance(compactDeprecated), /dangling deprecation reference/);

// A subclass may override rendered parts without overriding its JavaScript inheritance.
// Complete per-tag lists must not regain the base-only parts during flattening.
{
  const marked = createManifestInheritanceFixture();
  const sourceChild = marked.modules[1].declarations[0];
  sourceChild.lyraCssPartsComplete = true;
  sourceChild.cssParts = [{ name: 'control', description: 'The child control.' }];
  const original = structuredClone(marked);
  const packed = compactManifest(marked);
  const effective = expandManifestInheritance(packed);
  const effectiveChild = effective.modules[1].declarations[0];
  assert.deepEqual(effectiveChild.cssParts, sourceChild.cssParts);
  assert.deepEqual(effective.modules[0].declarations[0].cssParts, [{ name: 'base', description: 'The inherited base.' }]);
  assert.deepEqual(effectiveChild.superclass, sourceChild.superclass);
  assert.ok(effectiveChild.members.some(({ name }) => name === 'locale'));
  assert.ok(effectiveChild.events.some(({ name }) => name === 'lr-ready'));
  assert.ok(effectiveChild.attributes.some(({ name }) => name === 'locale'));
  assert.ok(effectiveChild.slots.some(({ name }) => name === 'label'));
  assert.ok(effectiveChild.cssProperties.some(({ name }) => name === '--lr-fixture-base-color'));
  assert.deepEqual(compactManifest(packed), packed);
  assert.deepEqual(expandManifestInheritance(effective), effective);
  assert.deepEqual(publicStorybookManifest(packed).modules[1].declarations[0].cssParts, sourceChild.cssParts);
  assert.deepEqual(marked, original, 'readers do not mutate their source manifest');

  sourceChild.cssParts = [];
  const emptyPacked = compactManifest(marked);
  assert.deepEqual(emptyPacked.modules[1].declarations[0].cssParts, []);
  assert.deepEqual(expandManifestInheritance(emptyPacked).modules[1].declarations[0].cssParts, []);

  delete sourceChild.lyraCssPartsComplete;
  sourceChild.cssParts = [{ name: 'control' }];
  assert.deepEqual(
    expandManifestInheritance(compactManifest(marked)).modules[1].declarations[0].cssParts.map(({ name }) => name),
    ['base', 'control'],
    'unmarked historical sparse manifests retain inheritance',
  );
}

for (const invalid of [
  { lyraCssPartsComplete: false, cssParts: [] },
  { lyraCssPartsComplete: 'true', cssParts: [] },
  { lyraCssPartsComplete: null, cssParts: [] },
  { lyraCssPartsComplete: undefined, cssParts: [] },
  { lyraCssPartsComplete: true },
  { lyraCssPartsComplete: true, cssParts: null },
  { lyraCssPartsComplete: true, cssParts: {} },
]) {
  const manifest = { modules: [{ path: 'invalid.ts', declarations: [{ name: 'InvalidParts', ...invalid }] }] };
  for (const read of [compactManifest, expandManifestInheritance]) {
    assert.throws(() => read(manifest), /InvalidParts: lyraCssPartsComplete requires true and an own cssParts array/);
  }
}

// The analyzer's inheritance pass selects one representative overload per listener method.
// Native inference on the base class needs an earlier TypeScript overload, while the element
// manifest still documents the component-specific event callback.
{
  const basePath = 'src/internal/lyra-element.ts';
  const elementSource = readFileSync(new URL('../' + basePath, import.meta.url), 'utf8');
  const listenerManifest = expandManifestInheritance(compactManifest(create({
    modules: [
      ts.createSourceFile(basePath, elementSource, ts.ScriptTarget.Latest, true),
      ts.createSourceFile('src/listener-fixture.ts', `
        import { LyraElement } from './internal/lyra-element.js';
        class ListenerFixture extends LyraElement {}
        customElements.define('lr-listener-fixture', ListenerFixture);
      `, ts.ScriptTarget.Latest, true),
    ],
  })));
  const fixture = listenerManifest.modules.flatMap(({ declarations }) => declarations ?? [])
    .find(({ name }) => name === 'ListenerFixture');
  for (const method of ['addEventListener', 'removeEventListener']) {
    const listener = fixture.members.find(({ name }) => name === method);
    assert.deepEqual(listener.parameters.slice(0, 2).map(({ type }) => type.text),
      ['K', '(this: this, event: Events[K]) => unknown']);
  }
}

console.log('manifest compaction and inheritance expansion tests passed.');
