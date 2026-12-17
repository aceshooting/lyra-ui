import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildMigrationContract,
  createMigrationRuntimeInventory,
  migrateText,
  readExportDeprecations,
  readRenameLedger,
} from './migrate-wa.mjs';
import {
  APPROXIMATE_CLASS_MAP,
  EXACT_CLASS_MAP,
  LYRA_TRANSLATION_LOCALES,
  REVIEW_CLASS_MAP,
  UTILITY_SYMBOL_ROUTES,
  lookupUpstreamClass,
  scanClassTokens,
} from './migration-upstream-assets.mjs';
import {
  checkedCompatibilityContext,
  checkedInventory,
  contract,
  scriptDir,
} from './migrate-wa-test-fixtures.mjs';

const classTokens = (text) => scanClassTokens(text).map((entry) => entry.token);
const migrateClasses = (input) => migrateText(input, contract, { file: 'classes.html' });

test('class tables never claim a name twice and every exact target is a real Lyra class', () => {
  const css = fs.readFileSync(path.join(path.dirname(scriptDir), 'src', 'styles', 'utilities.css'), 'utf8');
  const theme = fs.readFileSync(path.join(path.dirname(scriptDir), 'src', 'theme.css'), 'utf8');
  for (const table of [APPROXIMATE_CLASS_MAP, REVIEW_CLASS_MAP]) {
    for (const name of Object.keys(table)) assert.equal(Object.hasOwn(EXACT_CLASS_MAP, name), false, name);
  }
  for (const name of Object.keys(APPROXIMATE_CLASS_MAP)) assert.equal(Object.hasOwn(REVIEW_CLASS_MAP, name), false, name);
  for (const target of new Set([...Object.values(EXACT_CLASS_MAP), ...Object.values(APPROXIMATE_CLASS_MAP)])) {
    assert.ok(css.includes(`.${target}`) || theme.includes(`.${target}`), `${target} is not defined by a Lyra stylesheet`);
  }
});

test('layout, gap, alignment and distribution classes rewrite as whole tokens', () => {
  const input =
    '<div class="wa-stack wa-gap-m"><div class="wa-split:column wa-align-items-center"></div>' +
    '<div class="wa-flank:end wa-gap-3xs"></div><p class="wa-frame:landscape wa-justify-content-space-between"></p>' +
    '<div class="wa-grid wa-span-grid"></div></div>\n';
  const result = migrateClasses(input);
  assert.equal(
    result.content,
    '<div class="lr-stack lr-gap-l"><div class="lr-split-column lr-items-center"></div>' +
      '<div class="lr-flank-end lr-gap-2xs"></div><p class="lr-frame-landscape lr-justify-between"></p>' +
      '<div class="lr-grid-auto lr-span-grid"></div></div>\n',
  );
  assert.equal(result.warnings.length, 0);
  assert.ok(result.changes.every((entry) => entry.action === 'rewrite-class' && entry.origin === 'webawesome'));
});

test('text, helper, variant, size and theme-mode classes rewrite; shoelace theme classes rewrite', () => {
  const result = migrateClasses(
    '<body class="wa-dark wa-cloak"><h1 class="wa-text-center wa-font-weight-bold wa-text-truncate wa-visually-hidden"></h1>' +
      '<i class="wa-success wa-size-l wa-border-radius-pill wa-color-text-quiet"></i><html class="sl-theme-dark"></html></body>\n',
  );
  assert.equal(
    result.content,
    '<body class="lr-dark lr-cloak"><h1 class="lr-text-center lr-font-bold lr-truncate lr-visually-hidden"></h1>' +
      '<i class="lr-success lr-size-l lr-radius-pill lr-text-quiet"></i><html class="lr-dark"></html></body>\n',
  );
  assert.deepEqual(
    new Set(result.changes.map((entry) => entry.origin)),
    new Set(['webawesome', 'shoelace']),
  );
});

test('type-scale classes rewrite to the nearest class and warn; heading classes and gaps with no step only warn', () => {
  const result = migrateClasses('<p class="wa-font-size-s wa-heading-l wa-gap-2xl wa-body-3xs"></p>\n');
  assert.equal(result.content, '<p class="lr-text-sm wa-heading-l wa-gap-2xl wa-body-3xs"></p>\n');
  assert.deepEqual(
    result.warnings.map((entry) => [entry.upstreamMember, entry.warningCode]).sort(),
    [
      ['wa-body-3xs', 'UPSTREAM_CLASS_REVIEW'],
      ['wa-font-size-s', 'UPSTREAM_CLASS_APPROXIMATE_REVIEW'],
      ['wa-gap-2xl', 'UPSTREAM_CLASS_REVIEW'],
      ['wa-heading-l', 'UPSTREAM_CLASS_REVIEW'],
    ],
  );
});

test('native.css button opt-ins rewrite to the utilities.css lr-button look', () => {
  const result = migrateClasses(
    '<a class="wa-button wa-brand wa-outlined wa-size-s" href="/go"></a><button class="wa-button wa-accent wa-pill"></button>' +
      '<button class="wa-button wa-filled wa-plain"></button><input class="wa-valid">\n',
  );
  assert.equal(
    result.content,
    '<a class="lr-button lr-brand lr-outlined lr-size-s" href="/go"></a><button class="lr-button lr-accent lr-radius-pill"></button>' +
      '<button class="lr-button lr-filled lr-plain"></button><input class="wa-valid">\n',
  );
  assert.deepEqual(result.warnings.map((entry) => [entry.upstreamMember, entry.warningCode]), [['wa-valid', 'UPSTREAM_CLASS_REVIEW']]);
  assert.deepEqual(lookupUpstreamClass('wa-button'), { kind: 'exact', target: 'lr-button' });
});

test('palette pairs and native.css opt-ins are reported, never rewritten; unlisted names are left alone', () => {
  const input = '<div class="wa-brand-blue wa-invert wa-theme-default sl-mystery wa-mystery"></div>\n';
  const result = migrateClasses(input);
  assert.equal(result.content, input);
  assert.equal(result.warnings.length, 3);
  assert.ok(result.warnings.every((entry) => entry.warningCode === 'UPSTREAM_CLASS_REVIEW'));
  assert.equal(lookupUpstreamClass('my-wa-stack'), null);
  assert.equal(lookupUpstreamClass('stack'), null);
});

test('simple flex, text and table-row utilities rewrite exactly', () => {
  const result = migrateClasses(
    '<table class="wa-zebra-rows wa-hover-rows wa-tabular-nums"></table><p class="wa-text-justify wa-font-weight-light wa-align-self-baseline wa-justify-content-space-evenly wa-flex-wrap-reverse"></p>\n',
  );
  assert.equal(
    result.content,
    '<table class="lr-zebra-rows lr-hover-rows lr-tabular-nums"></table><p class="lr-text-justify lr-font-light lr-self-baseline lr-justify-evenly lr-wrap-reverse"></p>\n',
  );
  assert.equal(result.warnings.length, 0);
});

test('only whole class tokens in class positions are touched', () => {
  const input = [
    '<div class="wa-stackable my-wa-stack wa-stack-extra data-wa-stack"></div>',
    '<div data-class="wa-stack" title="wa-stack" aria-label="wa-cluster"></div>',
    "const label = 'wa-stack and wa-cluster';",
    "document.querySelector('.wa-stack');",
    '<!-- <div class="wa-stack"></div> -->',
    '<div class="a wa-stack${x} ${y}wa-cluster ${z ? \'wa-flank\' : \'\'}"></div>',
    '<div class="wa-stack"></div>',
    '',
  ].join('\n');
  const result = migrateClasses(input);
  const lines = result.content.split('\n');
  assert.equal(lines[0], '<div class="wa-stackable my-wa-stack wa-stack-extra data-wa-stack"></div>');
  assert.deepEqual(lines.slice(1, 5), input.split('\n').slice(1, 5));
  assert.equal(lines[5], input.split('\n')[5]);
  assert.equal(lines[6], '<div class="lr-stack"></div>');
  assert.equal(result.warnings.length, 0);
});

test('class positions: className, JSX expressions, bindings, classList, classMap and assignments', () => {
  assert.deepEqual(classTokens('<div className="wa-stack a"></div>'), ['wa-stack', 'a']);
  assert.deepEqual(classTokens("<div className={'wa-stack ' + (x ? \"wa-cluster\" : 'b')}></div>"), ['wa-stack', 'wa-cluster', 'b']);
  assert.deepEqual(classTokens(`<div :class="{ 'wa-stack': on, [dyn]: 1 }"></div>`), ['wa-stack']);
  assert.deepEqual(classTokens(`<div [ngClass]="{'wa-flank': on}"></div>`), ['wa-flank']);
  assert.deepEqual(classTokens(`<div :class="wa-stack"></div>`), []);
  assert.deepEqual(classTokens(`el.classList.add('wa-stack', "wa-gap-s", name); el.classList.toggle('wa-dark', force);`), ['wa-stack', 'wa-gap-s', 'wa-dark']);
  assert.deepEqual(classTokens(`el.classList.add(pick('wa-stack'));`), []);
  assert.deepEqual(classTokens("el.className = 'wa-cluster x'; el.className += ' wa-split';"), ['wa-cluster', 'x', 'wa-split']);
  assert.deepEqual(classTokens(`el.setAttribute('class', 'wa-stack'); el.setAttribute('id', 'wa-stack');`), ['wa-stack']);
  assert.deepEqual(classTokens("html`<div class=${classMap({ 'wa-stack': true, 'wa-gap-m': big })}></div>`"), ['wa-stack', 'wa-gap-m']);
  const migrated = migrateText(
    "el.classList.replace('wa-dark', 'wa-light'); el.className = 'wa-cluster';\n",
    contract,
    { file: 'classes.ts' },
  );
  assert.equal(migrated.content, "el.classList.replace('lr-dark', 'lr-light'); el.className = 'lr-cluster';\n");
});

test('class rewriting is independent of text direction and attribute quoting', () => {
  const rtl = migrateClasses('<div dir="rtl" class=\'wa-split wa-justify-content-start\'>مرحبا</div>\n');
  assert.equal(rtl.content, '<div dir="rtl" class=\'lr-split lr-justify-start\'>مرحبا</div>\n');
});

const migrateAsset = (input, options = {}) =>
  migrateText(input, contract, { file: 'assets.ts', ...options });

test('theme, native and utility stylesheet imports map to Lyra stylesheets', () => {
  const result = migrateAsset(
    [
      "import '@awesome.me/webawesome/dist/styles/webawesome.css';",
      "import '@awesome.me/webawesome/dist/styles/utilities.css';",
      "import '@awesome.me/webawesome/dist/styles/themes/default.css';",
      "import '@shoelace-style/shoelace/dist/themes/light.css';",
      '',
    ].join('\n'),
  );
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-ui/theme.css';",
      "import '@aceshooting/lyra-ui/native.css';",
      "import '@aceshooting/lyra-ui/utilities.css';",
      "import '@aceshooting/lyra-ui/utilities.css';",
      "import '@aceshooting/lyra-ui/theme.css';",
      "import '@aceshooting/lyra-ui/theme.css';",
      '',
    ].join('\n'),
  );
  assert.deepEqual(result.warnings.map((entry) => entry.warningCode), ['UPSTREAM_ASSET_REVIEW']);
  assert.match(result.warnings[0].message, /lr-native/);
});

test('CSS @import forms of the stylesheets are rewritten, with the same insertions', () => {
  const result = migrateText(
    "@import url('@awesome.me/webawesome/dist/styles/webawesome.css');\n@import '@awesome.me/webawesome/dist/styles/native.css';\n",
    contract,
    { file: 'app.css' },
  );
  assert.equal(
    result.content,
    "@import url('@aceshooting/lyra-ui/theme.css');\n@import url('@aceshooting/lyra-ui/native.css');\n@import url('@aceshooting/lyra-ui/utilities.css');\n@import '@aceshooting/lyra-ui/native.css';\n",
  );
});

test('stylesheets and utilities with no Lyra counterpart are reported and left in place', () => {
  const input = [
    "import '@awesome.me/webawesome/dist/styles/themes/awesome.css';",
    "import '@awesome.me/webawesome/dist/styles/color/palettes/bright.css';",
    "import '@awesome.me/webawesome/dist/styles/layers.css';",
    "import '@shoelace-style/shoelace/dist/themes/dark.css';",
    "import { setBasePath } from '@shoelace-style/shoelace/dist/utilities/base-path.js';",
    '',
  ].join('\n');
  const result = migrateAsset(input);
  assert.equal(result.content.split('\n').slice(0, 3).join('\n'), input.split('\n').slice(0, 3).join('\n'));
  assert.equal(result.content.split('\n')[3], "import '@aceshooting/lyra-ui/theme.css';");
  assert.equal(result.content.split('\n')[4], input.split('\n')[4]);
  assert.deepEqual(
    result.warnings.map((entry) => entry.warningCode),
    ['UPSTREAM_ASSET_REVIEW', 'UPSTREAM_ASSET_REVIEW', 'UPSTREAM_ASSET_REVIEW', 'UPSTREAM_ASSET_REVIEW', 'UPSTREAM_ASSET_REVIEW'],
  );
  assert.match(result.warnings[4].message, /setBasePath/);
});

test('loader and all-components entries follow the root registration rules', () => {
  const loader = "import '@awesome.me/webawesome/dist/webawesome.loader.js';\nimport '@shoelace-style/shoelace/dist/shoelace-autoloader.js';\n";
  assert.equal(
    migrateAsset(loader, { rewriteBarePackages: new Set(['webawesome', 'shoelace']) }).content,
    "import '@aceshooting/lyra-ui/autoloader-cdn.js';\nimport '@aceshooting/lyra-ui/autoloader-cdn.js';\n",
  );
  const blocked = migrateAsset(loader);
  assert.equal(blocked.content, loader);
  assert.deepEqual(blocked.warnings.map((entry) => entry.warningCode), ['PACKAGE_IMPORT_BLOCKED', 'PACKAGE_IMPORT_BLOCKED']);

  const everything = "import '@awesome.me/webawesome/dist/webawesome.js';\n";
  const kept = migrateAsset(everything);
  assert.equal(kept.content, everything);
  assert.deepEqual(kept.warnings.map((entry) => entry.warningCode), ['PACKAGE_IMPORT_BLOCKED']);
});

test('a binding import of an upstream stylesheet or an unrelated package is not rewritten', () => {
  const input = [
    "import sheet from '@awesome.me/webawesome/dist/styles/webawesome.css' with { type: 'css' };",
    "import '@other/pkg/dist/styles/webawesome.css';",
    "const note = '@awesome.me/webawesome/dist/styles/webawesome.css';",
    '',
  ].join('\n');
  const result = migrateAsset(input);
  assert.equal(result.content, input);
  assert.deepEqual(result.warnings.map((entry) => entry.warningCode), ['IMPORT_BINDING_REVIEW_REQUIRED']);
});

test('translation side-effect imports route to the shipped Lyra catalog, drop English, and report the rest', () => {
  const input = [
    "import '@shoelace-style/shoelace/dist/translations/de-ch.js';",
    "import '@awesome.me/webawesome/dist/translations/zh-tw.js';",
    "  import '@shoelace-style/shoelace/dist/translations/en.js';",
    "import \"@awesome.me/webawesome/dist/translations/pt.js\";",
    "import '@awesome.me/webawesome/dist/translations/xx.js';",
    "import translation from '@shoelace-style/shoelace/dist/translations/fr.js';",
    "const keep = 1;",
    '',
  ].join('\n');
  const result = migrateAsset(input);
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-translations/de-CH.js';",
      "import '@aceshooting/lyra-translations/zh-TW.js';",
      'import "@aceshooting/lyra-translations/pt-BR.js";',
      "import '@awesome.me/webawesome/dist/translations/xx.js';",
      "import translation from '@shoelace-style/shoelace/dist/translations/fr.js';",
      'const keep = 1;',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    result.changes.map((entry) => [entry.line, entry.action, entry.target]),
    [
      [1, 'rewrite-import', '@aceshooting/lyra-translations/de-CH.js'],
      [2, 'rewrite-import', '@aceshooting/lyra-translations/zh-TW.js'],
      [3, 'remove-import', null],
      [4, 'rewrite-import', '@aceshooting/lyra-translations/pt-BR.js'],
    ],
  );
  assert.match(result.changes[2].message, /English is built into Lyra UI/);
  assert.deepEqual(
    result.warnings.map((entry) => [entry.line, entry.warningCode]),
    [
      [1, 'OPTIONAL_PEER_REQUIRED'],
      [4, 'TRANSLATION_LOCALE_REVIEW'],
      [5, 'UPSTREAM_ASSET_REVIEW'],
      [6, 'IMPORT_BINDING_REVIEW_REQUIRED'],
    ],
  );
  assert.equal(result.warnings[0].target, '@aceshooting/lyra-translations');
  assert.match(result.warnings[1].message, /pt-PT/);
  assert.match(result.warnings[2].message, /no "xx" catalog/);

  // An English import that shares its line keeps the rest of that line.
  const shared = migrateAsset("import '@awesome.me/webawesome/dist/translations/en.js'; const after = 1;\n");
  assert.equal(shared.content, ' const after = 1;\n');
  // Idempotent: a second pass has nothing left to do.
  assert.equal(migrateAsset(result.content).changes.length, 0);
});

test('every translation route names a catalog @aceshooting/lyra-translations actually ships', () => {
  const directory = path.join(scriptDir, '..', 'src', 'translations');
  const shipped = fs.readdirSync(directory)
    .filter((name) => name.endsWith('.ts') && !name.includes('.test.'))
    .map((name) => name.slice(0, -'.ts'.length))
    .sort();
  assert.deepEqual([...LYRA_TRANSLATION_LOCALES].sort(), shipped);
  assert.ok(!shipped.includes('en'), 'English is built in and must stay a drop, not a route');
});

test('named utility imports are rewritten per symbol to granular Lyra subpaths', () => {
  const input = [
    "import { serialize } from '@shoelace-style/shoelace/dist/utilities/form.js';",
    "import { registerIconLibrary as register, unregisterIconLibrary, setDefaultIconFamily, getDefaultIconVariant } from '@awesome.me/webawesome/dist/utilities/icon-library.js'",
    "import { allDefined, getAnimationNames, getEasingNames } from '@awesome.me/webawesome/dist/utilities/defined.js';",
    "import { setDefaultAnimation, setAnimation, getAnimation } from '@shoelace-style/shoelace/dist/utilities/animation-registry.js';",
    "import { serialize as toObject, mystery } from '@shoelace-style/shoelace/dist/utilities/form.js';",
    "import type { IconLibrary } from '@shoelace-style/shoelace/dist/utilities/icon-library.js';",
    "export { serialize } from '@shoelace-style/shoelace/dist/utilities/form.js';",
    '',
  ].join('\n');
  const result = migrateAsset(input);
  const lines = result.content.split('\n');
  assert.deepEqual(lines.slice(0, 6), [
    "import { serialize } from '@aceshooting/lyra-ui/utilities/form.js';",
    "import { registerIconLibrary as register, unregisterIconLibrary, setDefaultIconFamily, getDefaultIconVariant } from '@aceshooting/lyra-ui/components/utility/icon/icon-library.js'",
    "import { allDefined } from '@aceshooting/lyra-ui/utilities/defined.js';",
    "import { getAnimationNames, getEasingNames } from '@aceshooting/lyra-ui/components/media/animation/animation.class.js';",
    "import { setDefaultAnimation, setAnimation, getAnimation } from '@aceshooting/lyra-ui/utilities/animation-registry.js';",
    "import { serialize as toObject, mystery } from '@shoelace-style/shoelace/dist/utilities/form.js';",
  ]);
  assert.deepEqual(lines.slice(6), input.split('\n').slice(5), 'type-only imports and re-exports stay manual');

  const reviews = result.warnings.filter((entry) => entry.warningCode === 'IMPORT_BINDING_REVIEW_REQUIRED');
  assert.equal(reviews.length, 3);
  assert.match(reviews[0].message, /mystery/);
  assert.doesNotMatch(reviews[0].message, /No Lyra counterpart is recorded for serialize/);
  assert.deepEqual(
    result.warnings.filter((entry) => entry.warningCode === 'UTILITY_BEHAVIOR_REVIEW').map((entry) => entry.upstreamMember),
    ['setDefaultAnimation', 'setAnimation', 'getAnimation'],
  );
  assert.equal(result.changes.filter((entry) => entry.action === 'rewrite-import').length, 11);
  assert.equal(migrateAsset(result.content).changes.length, 0, 'a second pass changes nothing');
});

test('every utility route targets an exported subpath whose module exports that name', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(scriptDir, '..', 'package.json'), 'utf8'));
  for (const [name, { target }] of Object.entries(UTILITY_SYMBOL_ROUTES)) {
    const subpath = `./${target.slice('@aceshooting/lyra-ui/'.length)}`;
    const exported = packageJson.exports[subpath];
    assert.ok(exported, `${subpath} must be a package export`);
    assert.ok(!subpath.startsWith('./internal/'), `${subpath} must not reach into internal/`);
    const source = fs.readFileSync(
      path.join(scriptDir, '..', subpath.replace(/^\.\//, 'src/').replace(/\.js$/, '.ts')),
      'utf8',
    );
    assert.match(
      source,
      new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\b|export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`),
      `${subpath} must export ${name}`,
    );
  }
});

test('mapped tags in css templates, ::slotted() and element-scoped selector strings are rewritten in place', () => {
  const source = [
    "import { LitElement, css } from 'lit';",
    'export class A extends LitElement {',
    '  static styles = css`',
    '    wa-widget { padding: 1px; }',
    '    ::slotted(wa-widget) { display: block; }',
    '    .wa-widget, #wa-widget { margin: 0; }',
    '    /* wa-widget in a comment */',
    '    wa-include { color: red; }',
    '  `;',
    "  a() { return this.querySelectorAll('wa-widget'); }",
    "  b(el) { return el?.closest('section > wa-widget.card'); }",
    "  c() { return this.shadowRoot?.querySelector('wa-include'); }",
    "  d(node) { return node.matches('wa-mystery'); }",
    '}',
  ].join('\n');
  const result = migrateText(source, contract, { file: 'a.ts' });
  assert.equal(
    result.content,
    source
      .replace('    wa-widget { padding', '    lr-widget { padding')
      .replace('::slotted(wa-widget)', '::slotted(lr-widget)')
      .replace("querySelectorAll('wa-widget')", "querySelectorAll('lr-widget')")
      .replace("'section > wa-widget.card'", "'section > lr-widget.card'"),
  );
  const leftBehind = ['CSS_IN_JS_SELECTOR_REVIEW', 'SLOTTED_SELECTOR_REVIEW', 'SELECTOR_STRING_REVIEW'];
  assert.deepEqual(
    result.warnings.filter((entry) => entry.upstreamTag === 'wa-widget').map((entry) => entry.warningCode),
    [],
    'a rewritten tag is never also reported as left behind',
  );
  // A manual mapping reports its own classification once, not a second generic warning.
  for (const line of [8, 12]) {
    const onLine = result.warnings.filter((entry) => entry.line === line);
    assert.equal(onLine.length, 1, `line ${line} has exactly one warning`);
    assert.equal(onLine[0].upstreamTag, 'wa-include');
    assert.ok(!leftBehind.includes(onLine[0].warningCode));
  }
  assert.ok(!result.warnings.some((entry) => entry.line === 7), 'comment text is not a selector');
  // An unknown tag has nothing to rename to; this-rooted queries keep their sweep warning.
  assert.equal(result.warnings.filter((entry) => entry.line === 13).length, 0);
  assert.equal(migrateText(result.content, contract, { file: 'a.ts' }).changes.length, 0);
});

test('Shoelace validation attribute selectors become the Lyra custom states the target documents', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const states = (tag) => new Set(
    (checkedInventory.components.find((component) => component.tag === tag)?.surface.cssStates ?? []).map((state) => state.name),
  );
  assert.ok(states('lr-select').has('user-invalid'), 'lr-select documents its validity states');
  const undocumented = checkedInventory.mappings.find((mapping) =>
    mapping.upstream === 'shoelace' && ['exact', 'rewritten'].includes(mapping.classification) &&
    mapping.upstreamTag !== 'sl-select' && !states(mapping.targetTag).has('user-invalid'));
  assert.ok(undocumented, 'fixture needs a Shoelace target without a documented user-invalid state');

  const css = [
    'sl-select[data-user-invalid]::part(combobox) { border-color: red; }',
    'sl-select:not([data-valid]), sl-select[data-required][data-user-valid] { outline: 0; }',
    'sl-select [data-invalid] { color: red; }',
    `${undocumented.upstreamTag}[data-user-invalid] { color: red; }`,
    'wa-select[data-user-invalid] { color: red; }',
    '',
  ].join('\n');
  const result = migrateText(css, checkedContract, { file: 'app.css' });
  const lines = result.content.split('\n');
  assert.equal(lines[0], 'lr-select:state(user-invalid)::part(combobox) { border-color: red; }');
  assert.equal(lines[1], 'lr-select:not(:state(valid)), lr-select:state(required):state(user-valid) { outline: 0; }');
  assert.equal(lines[2], 'lr-select [data-invalid] { color: red; }', 'a descendant attribute is not the control state');
  assert.equal(lines[3], `${undocumented.targetTag}[data-user-invalid] { color: red; }`);
  assert.match(lines[4], /\[data-user-invalid\]/, 'Web Awesome selectors keep their attribute');
  const review = result.warnings.find((entry) => entry.warningCode === 'VALIDATION_STATE_REVIEW');
  assert.equal(review?.line, 4);
  assert.equal(review?.upstreamMember, 'data-user-invalid');
  assert.equal(result.changes.filter((entry) => entry.action === 'rewrite-validation-state').length, 4);

  const script = "const el = host.querySelector('form sl-select[data-user-invalid]');\n";
  assert.equal(
    migrateText(script, checkedContract, { file: 'a.ts' }).content,
    "const el = host.querySelector('form lr-select:state(user-invalid)');\n",
  );
});

test('the packaged runtime keeps the validity states the selector rewrite needs', () => {
  const runtimeInventory = createMigrationRuntimeInventory(checkedInventory, {
    renameLedger: readRenameLedger(),
    exportDeprecations: readExportDeprecations(),
    compatibilityContext: checkedCompatibilityContext,
  });
  const select = runtimeInventory.components.find((component) => component.tag === 'lr-select');
  assert.deepEqual(
    select.surface.cssStates.map((state) => state.name).sort(),
    ['invalid', 'optional', 'required', 'user-invalid', 'user-valid', 'valid'],
  );
  const runtimeContract = buildMigrationContract(runtimeInventory);
  assert.equal(
    migrateText('sl-select[data-user-invalid] { color: red; }\n', runtimeContract, { file: 'app.css' }).content,
    'lr-select:state(user-invalid) { color: red; }\n',
  );
});

test('Shoelace text-field validation attribute selectors rewrite to the states the shared form base publishes', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const css = [
    'sl-input[data-user-invalid] { border-color: red; }',
    'sl-textarea[data-required]:not([data-valid]) { outline: 0; }',
    '',
  ].join('\n');
  const result = migrateText(css, checkedContract, { file: 'app.css' });
  const lines = result.content.split('\n');
  assert.equal(lines[0], 'lr-input:state(user-invalid) { border-color: red; }');
  assert.equal(lines[1], 'lr-textarea:state(required):not(:state(valid)) { outline: 0; }');
  assert.ok(!result.warnings.some((entry) => entry.warningCode === 'VALIDATION_STATE_REVIEW'));
});

test('a bare CSS @import stays a CSS statement, keeps its conditions and never registers elements', () => {
  const css = (input) => migrateText(input, contract, { file: 'app.css', rewriteBarePackages: new Set(['webawesome']) });
  assert.equal(
    css("@import '@awesome.me/webawesome/dist/styles/webawesome.css' layer(base) screen;\n").content,
    "@import '@aceshooting/lyra-ui/theme.css' layer(base) screen;\n" +
      "@import '@aceshooting/lyra-ui/native.css' layer(base) screen;\n" +
      "@import '@aceshooting/lyra-ui/utilities.css' layer(base) screen;\n",
  );
  assert.equal(
    css('@import url("@awesome.me/webawesome/dist/styles/webawesome.css") print;\n').content,
    '@import url("@aceshooting/lyra-ui/theme.css") print;\n' +
      '@import url("@aceshooting/lyra-ui/native.css") print;\n' +
      '@import url("@aceshooting/lyra-ui/utilities.css") print;\n',
  );
  // The conditions lose surrounding space and one semicolon, whatever space they contain, and a long
  // run of spaces costs no more than its length.
  for (const [tail, conditions] of [[' screen ;', ' screen '], ['   ;', '   '], ['', ''], [' screen', ' screen']]) {
    assert.equal(
      css(`@import '@awesome.me/webawesome/dist/styles/webawesome.css'${tail}`).content,
      `@import '@aceshooting/lyra-ui/theme.css'${tail}\n@import '@aceshooting/lyra-ui/native.css'${conditions};\n@import '@aceshooting/lyra-ui/utilities.css'${conditions};`,
      JSON.stringify(tail),
    );
  }
  const gap = ' '.repeat(200_000);
  const started = performance.now();
  const spaced = css(`@import '@awesome.me/webawesome/dist/styles/webawesome.css' layer(base)${gap}screen;\n`).content;
  assert.ok(performance.now() - started < 5_000, 'a long run of spaces stays linear');
  assert.ok(spaced.endsWith(`@import '@aceshooting/lyra-ui/utilities.css' layer(base)${gap}screen;\n`));
  const root = css("@import '@awesome.me/webawesome';\n");
  assert.equal(root.content, "@import '@awesome.me/webawesome';\n");
  assert.equal(root.warnings.length, 1);
});
