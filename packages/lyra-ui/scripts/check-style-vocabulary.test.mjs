// Self-test for check-style-vocabulary.mjs. A gate that parses source can start matching nothing and
// pass vacuously, which is worse than failing -- so the parser is exercised directly against the
// shapes it is supposed to catch and the shapes it must leave alone.
// Run: node scripts/check-style-vocabulary.test.mjs

import assert from 'node:assert/strict';
import { test as check } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED,
  ALLOWED_INLINE,
  buildSharedVocabulary,
  buildSharedVocabularyByName,
  fileFindings,
  focusRingFindings,
  importsSharedUnion,
  key,
  offVocabularyAliasFindings,
  readInlineStringUnions,
  readStringUnions,
  sharedVocabularyPropertyFindings,
  sourceFiles,
  stripComments,
  tokenNameFindings,
} from './check-style-vocabulary.mjs';

check('scans the shared base classes of a component', () => {
  const files = sourceFiles(fileURLToPath(new URL('../src/components/forms/input', import.meta.url)));
  for (const name of ['input-shared.ts', 'input.class.ts']) assert.ok(files.some((file) => file.endsWith(name)), name);
  assert.ok(!files.some((file) => file.endsWith('.test.ts')));
});

check('reads a single-line string union', () => {
  const unions = readStringUnions(`export type ButtonVariant = 'neutral' | 'brand' | 'danger';`);
  assert.deepEqual(unions.get('ButtonVariant'), ['neutral', 'brand', 'danger']);
});

check('reads several unions from one file', () => {
  const unions = readStringUnions(
    `export type A = 'x' | 'y';\nexport type B = 'p' | 'q' | 'r';\n`,
  );
  assert.equal(unions.size, 2);
  assert.deepEqual(unions.get('B'), ['p', 'q', 'r']);
});

check('ignores a non-exported type', () => {
  assert.equal(readStringUnions(`type Local = 'a' | 'b';`).size, 0);
});

check('ignores a single-member alias, which is not a union', () => {
  assert.equal(readStringUnions(`export type Only = 'a';`).size, 0);
});

check('ignores a union of non-string members', () => {
  assert.equal(readStringUnions(`export type N = 1 | 2 | 3;`).size, 0);
  assert.equal(readStringUnions(`export type T = Foo | Bar;`).size, 0);
});

check('key is order-insensitive, so a reordered copy still collides', () => {
  assert.equal(key(['neutral', 'brand', 'danger']), key(['danger', 'brand', 'neutral']));
});

check('key distinguishes a genuine subset from the full union', () => {
  assert.notEqual(key(['neutral', 'brand', 'danger']), key(['neutral', 'danger']));
});

check('a renamed copy of the same members still collides', () => {
  const shared = readStringUnions(`export type LyraVariant = 'neutral' | 'brand' | 'danger';`);
  const local = readStringUnions(`export type BadgeTone = 'brand' | 'danger' | 'neutral';`);
  assert.equal(key(shared.get('LyraVariant')), key(local.get('BadgeTone')));
});

check('combines styling and shared-value vocabulary owners without losing their module', () => {
  const owners = buildSharedVocabulary([
    {
      modulePath: 'internal/variants.ts',
      source: `export type LyraVariant = 'neutral' | 'brand';`,
    },
    {
      modulePath: 'internal/shared-unions.ts',
      source: `export type LyraOrientation = 'horizontal' | 'vertical';`,
    },
  ]);

  assert.deepEqual(owners.get(key(['brand', 'neutral'])), {
    name: 'LyraVariant',
    modulePath: 'internal/variants.ts',
  });
  assert.deepEqual(owners.get(key(['vertical', 'horizontal'])), {
    name: 'LyraOrientation',
    modulePath: 'internal/shared-unions.ts',
  });
});

// The inline rule: the shapes a size ladder takes once a component author knows `export type` is
// checked. Every fixture below is a real shape from this repository, reduced to the one line that
// matters.
const LADDER = "export type LyraSizeStep = '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl';";
const STATUS = "export type LyraToolStatus = 'pending' | 'running' | 'denied';";
const vocabulary = () =>
  buildSharedVocabulary([
    { modulePath: 'internal/variants.ts', source: LADDER },
    { modulePath: 'internal/shared-unions.ts', source: STATUS },
  ]);

check('reads a union annotated straight onto a property, which no export type rule can see', () => {
  const unions = readInlineStringUnions(
    "@property({ reflect: true }) size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' = 'm';",
  );
  assert.equal(unions.length, 1);
  assert.deepEqual(unions[0].members, ['2xs', 'xs', 's', 'm', 'l', 'xl']);
});

check('reads a union the formatter wrapped across lines', () => {
  const unions = readInlineStringUnions("type Local =\n  | 'horizontal'\n  | 'vertical';");
  assert.equal(unions.length, 1);
  assert.deepEqual(unions[0].members, ['horizontal', 'vertical']);
});

check('ignores a comma-separated list of allowed values, which is not a union', () => {
  assert.equal(readInlineStringUnions("literalSetConverter(['s', 'm', 'l'], 'm')").length, 0);
});

check('importsSharedUnion sees a type-only named import of the canonical name', () => {
  const source = "import { normalizeSize, type LyraSizeStep } from '../../../internal/variants.js';";
  assert.equal(importsSharedUnion(source, 'LyraSizeStep'), true);
  assert.equal(importsSharedUnion(source, 'LyraVariant'), false);
});

check('importsSharedUnion ignores a same-named import from somewhere else', () => {
  const source = "import type { LyraSizeStep } from './local-copy.js';";
  assert.equal(importsSharedUnion(source, 'LyraSizeStep'), false);
});

check('reports an inline ladder written onto the property with no import', () => {
  const findings = fileFindings(
    'src/components/data/gauge/gauge.class.ts',
    "@property({ reflect: true }) size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' = 'm';",
    vocabulary(),
  );
  assert.equal(findings.length, 1);
  assert.match(findings[0], /inline union re-spells every member of `LyraSizeStep`/);
  assert.match(findings[0], /internal\/variants\.ts/);
});

check('accepts the same members when the canonical name is imported and widened', () => {
  const source = [
    "import { type LyraSizeStep } from '../../../internal/variants.js';",
    "export type ChipSize = LyraSizeStep | '3xs';",
    "const CHIP = ['3xs', '2xs', 'xs', 's', 'm', 'l', 'xl'];",
  ].join('\n');
  assert.deepEqual(fileFindings('src/components/overlays/chip/chip.class.ts', source, vocabulary()), []);
});

check('leaves the shared-value vocabulary to the alias rule, so a mirrored signature keeps its printed text', () => {
  const source = "setStatus(status: 'pending' | 'running' | 'denied'): void {}";
  assert.deepEqual(fileFindings('src/components/forms/input/input.class.ts', source, vocabulary()), []);
});

check('reports a file that both exports the copy and annotates with it exactly once', () => {
  const source = [
    "export type GaugeSize = '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl';",
    "declare const size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl';",
  ].join('\n');
  const findings = fileFindings('src/components/data/gauge/gauge.class.ts', source, vocabulary());
  assert.equal(findings.length, 1);
  assert.match(findings[0], /`GaugeSize` duplicates `LyraSizeStep`/);
});

// Comment handling. Both readers regex raw text, so prose that merely SPELLS a vocabulary out used
// to be indistinguishable from a re-declaration -- on a blocking gate, a sentence stopping a
// release. These pin the strip, including the two ways a naive strip goes wrong in the other
// direction and silently eats real code.
check('strips a line comment and a block comment', () => {
  assert.equal(stripComments("const a = 1; // note\nconst b = 2;"), 'const a = 1;  \nconst b = 2;');
  assert.equal(stripComments('const a = /* note */ 2;'), 'const a =   2;');
});

check('leaves a doubled slash inside a string alone, so it cannot open a comment', () => {
  const source = "const url = 'https://example.test/a';\nexport type X = 'a' | 'b';";
  assert.equal(stripComments(source), source);
});

check('leaves a slash-star inside a glob string alone, which would otherwise swallow the file', () => {
  const source = "const glob = '**/*.ts';\nexport type X = 'a' | 'b';";
  assert.equal(stripComments(source), source);
});

check('leaves a regular-expression literal alone, escaped slashes and all', () => {
  const source = "const re = /url\\s*\\(|\\\\/i;\nexport type X = 'a' | 'b';";
  assert.equal(stripComments(source), source);
});

check('ignores a ladder spelled out in doc-comment prose, which documents rather than declares', () => {
  const source = [
    '/**',
    " * Density tier: one of '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl'.",
    ' */',
    "@property({ reflect: true }) size?: LyraSizeStep;",
  ].join('\n');
  assert.deepEqual(fileFindings('src/components/data/gauge/gauge.class.ts', source, vocabulary()), []);
});

check('ignores a commented-out copy, which is not a live declaration', () => {
  const source = "// export type GaugeSize = '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl';";
  assert.deepEqual(fileFindings('src/components/data/gauge/gauge.class.ts', source, vocabulary()), []);
});

check('ALLOWED_INLINE suppresses the inline rule for one recorded file and canonical name', () => {
  const where = 'src/components/data/gauge/gauge.class.ts';
  const source = "declare const size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl';";
  assert.equal(fileFindings(where, source, vocabulary()).length, 1);

  ALLOWED_INLINE.set(`${where}:LyraSizeStep`, 'self-test fixture');
  try {
    assert.deepEqual(fileFindings(where, source, vocabulary()), []);
  } finally {
    ALLOWED_INLINE.delete(`${where}:LyraSizeStep`);
  }
  assert.equal(fileFindings(where, source, vocabulary()).length, 1);
});

check('one ALLOWED decision covers both rules, so the same members need no second entry', () => {
  const where = 'src/components/data/gauge/gauge.class.ts';
  const source = [
    "export type GaugeSize = '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl';",
    "declare const size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl';",
  ].join('\n');

  ALLOWED.set('GaugeSize', 'self-test fixture');
  try {
    assert.deepEqual(fileFindings(where, source, vocabulary()), []);
  } finally {
    ALLOWED.delete('GaugeSize');
  }
  assert.equal(fileFindings(where, source, vocabulary()).length, 1);
});


check('flags a hand-written focus ring and accepts the shared fragments', () => {
  const hand = "export const styles = css`\n  a:focus-visible {\n    outline: var(--lr-focus-ring-width) solid red;\n  }\n`;";
  assert.equal(focusRingFindings('src/components/x/x.styles.ts', hand).length, 1);
  const offset = "css`a:focus-visible { outline-offset: calc(-1 * var(--lr-focus-ring-offset)); }`";
  assert.equal(focusRingFindings('src/components/x/x.styles.ts', offset).length, 1);
  assert.equal(focusRingFindings('src/components/x/x.styles.ts', 'css`a:focus-visible { ${focusRing} }`').length, 0);
  assert.equal(focusRingFindings('src/components/x/x.styles.ts', 'css`:host { --_x-outline: var(--lr-focus-ring-color); }`').length, 0);
  assert.equal(focusRingFindings('src/internal/interactive-control.styles.ts', hand).length, 0);
});

check('token names use -bg, -radius and state-first order', () => {
  const doc = (name) => `/**\n * @cssprop [${name}=red] - Background.\n */`;
  for (const bad of ['--lr-x-action-background', '--lr-x-border-radius', '--lr-x-toggle-bg-hover', '--lr-x-copy-color-active', '--lr-x-row-hover-fill', '--lr-x-row-selected-fill', '--lr-icon-button-bg-hover', '--lr-x-border-active']) {
    assert.equal(tokenNameFindings('src/components/x/x.class.ts', doc(bad)).length, 1, bad);
  }
  for (const good of ['--lr-x-action-bg', '--lr-x-radius', '--lr-x-toggle-hover-bg', '--lr-x-copy-active-color', '--lr-x-row-hover-bg', '--lr-input-fill', '--lr-badge-background', '--lr-icon-button-hover-bg']) {
    assert.equal(tokenNameFindings('src/components/x/x.class.ts', doc(good)).length, 0, good);
  }
  assert.match(tokenNameFindings('src/components/x/x.class.ts', `\n\n${doc('--lr-x-bg-hover')}`)[0], /x\.class\.ts:4: /);
});

check('sharedVocabularyPropertyFindings requires reflect: true and converter on canonical style properties', () => {
  const unreflected = `
    import type { LyraSize, LyraFrame, LyraOrientation } from '../../../internal/variants.js';
    export type LocalFrame = LyraFrame;
    export class DemoElement {
      @property() size: LyraSize = 'm';
      @property({ reflect: true }) frame: LocalFrame = 'card';
      @property({ reflect: true, converter: orientationConverter }) orientation: LyraOrientation = 'horizontal';
    }
  `;
  const { findings } = sharedVocabularyPropertyFindings('src/components/x/demo.class.ts', unreflected);
  assert.equal(findings.length, 3);
  assert.ok(findings.some((f) => f.includes('DemoElement.size') && f.includes('reflect: true')));
  assert.ok(findings.some((f) => f.includes('DemoElement.size') && f.includes('converter')));
  assert.ok(findings.some((f) => f.includes('DemoElement.frame') && f.includes('converter')));

  const generic = `
    import type { LyraVariant } from '../../../internal/variants.js';
    export class LyraBadge<Events = unknown, Variant extends LyraVariant | 'text' = LyraVariant> {
      @property({ reflect: true }) variant: Variant = 'neutral' as Variant;
    }
  `;
  const genericFindings = sharedVocabularyPropertyFindings('src/components/x/badge.class.ts', generic).findings;
  assert.equal(genericFindings.length, 1);
  assert.match(genericFindings[0], /LyraBadge\.variant.*converter/);
});

check('offVocabularyAliasFindings flags component-local Variant/Appearance/Density forks and raw literal subsets', () => {
  const byName = buildSharedVocabularyByName([
    {
      modulePath: 'internal/variants.ts',
      source: [
        "export type LyraVariant = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';",
        "export type LyraAppearance = 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain';",
      ].join('\n'),
    },
    {
      modulePath: 'theme/style-options.ts',
      source: "export type LyraDensity = 'compact' | 'comfortable' | 'touch';",
    },
  ]);

  const bad = offVocabularyAliasFindings(
    'src/components/charts/sparkline/sparkline.class.ts',
    [
      "export type LyraSparklineAppearance = 'gradient' | 'line' | 'solid';",
      "export type MenuItemVariant = 'default' | 'danger';",
      "export type LyraImageEditorDensity = 'default' | 'compact';",
    ].join('\n'),
    byName,
  );
  assert.equal(bad.findings.length, 3);
  assert.match(bad.findings[0], /LyraSparklineAppearance.*off-vocabulary LyraAppearance/);
  assert.match(bad.findings[1], /MenuItemVariant.*off-vocabulary LyraVariant/);
  assert.match(bad.findings[2], /LyraImageEditorDensity.*off-vocabulary LyraDensity/);

  const rawSubset = offVocabularyAliasFindings(
    'src/components/data/grid/grid.class.ts',
    "export type DataGridAppearance = 'outlined' | 'plain';",
    byName,
  );
  assert.equal(rawSubset.findings.length, 1);
  assert.match(rawSubset.findings[0], /raw string-literal subset of `LyraAppearance`/);

  const derivedSubset = offVocabularyAliasFindings(
    'src/components/forms/toggle/toggle.class.ts',
    "import type { LyraAppearance } from '../../../internal/variants.js';\nexport type LyraToggleAppearance = Extract<LyraAppearance, 'plain' | 'outlined'>;",
    byName,
  );
  assert.deepEqual(derivedSubset.findings, []);

  const extended = offVocabularyAliasFindings(
    'src/components/overlays/badge/badge.class.ts',
    "import type { LyraVariant } from '../../../internal/variants.js';\nexport type BadgeVariant = 'neutral' | 'text';",
    byName,
  );
  assert.deepEqual(extended.findings, []);
});
