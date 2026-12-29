import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildMigrationContract, migrateFiles, migrateText } from './migrate-wa.mjs';
import {
  checkedCompatibilityContext,
  checkedInventory,
  contract,
  fixture,
  inventory,
  scriptDir,
} from './migrate-wa-test-fixtures.mjs';

const checkedUpstreamTags = JSON.parse(
  fs.readFileSync(path.join(scriptDir, 'fixtures', 'upstream-tags.json'), 'utf8'),
);
const extensions = ['html', 'js', 'ts', 'jsx', 'vue', 'svelte'];

test('declarative data-dialog and data-drawer actions survive migration untouched and unflagged', () => {
  const checkedContract = buildMigrationContract(checkedInventory, {
    compatibilityContext: checkedCompatibilityContext,
  });
  const input = [
    '<wa-button data-dialog="open edit-user">Edit</wa-button>',
    '<wa-dialog id="edit-user" label="Edit user">',
    '  <wa-button slot="footer" data-dialog="close">Cancel</wa-button>',
    '</wa-dialog>',
    '<button data-drawer="open filters">Filters</button>',
    '<wa-drawer id="filters" label="Filters">',
    '  <button data-drawer="close">Done</button>',
    '</wa-drawer>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'declarative.html' });
  for (const kept of [
    '<lr-button data-dialog="open edit-user">',
    'data-dialog="close"',
    '<button data-drawer="open filters">',
    'data-drawer="close"',
  ]) {
    assert.ok(result.content.includes(kept), `${kept} is preserved`);
  }
  assert.deepEqual(
    result.warnings
      .filter((entry) => entry.warningCode === 'WARNING_REQUIRED')
      .map((entry) => entry.upstreamTag),
    ['wa-dialog', 'wa-drawer'],
  );
  const flagged = result.warnings.filter((entry) => /data-(?:dialog|drawer)/u.test(JSON.stringify(entry)));
  assert.deepEqual(flagged, []);
});

test('a renamed framework shorthand keeps its variable, and a property binding gets the property name', () => {
  const checkedContract = buildMigrationContract(checkedInventory, { compatibilityContext: checkedCompatibilityContext });
  const migrate = (file, input) => migrateText(input, checkedContract, { file }).content;
  assert.equal(migrate('a.ts', 'const x = `first\nline` + "<wa-sparkline :appearance></wa-sparkline>";'),
    'const x = `first\nline` + "<lr-sparkline :fill-style=\'appearance\'></lr-sparkline>";');
  for (const [file, form, expected] of [
    ['a.svelte', 'bind:appearance', 'bind:fillStyle={appearance}'], ['a.svelte', 'bind:appearance={look}', 'bind:fillStyle={look}'],
    ['a.svelte', '{appearance}', 'fill-style={appearance}'], ['a.vue', ':appearance', ':fill-style="appearance"'],
    ['a.vue', 'v-bind:appearance', 'v-bind:fill-style="appearance"'], ['a.vue', ':appearance.prop', ':fillStyle.prop="appearance"'],
    ['a.vue', '.appearance', '.fillStyle="appearance"'], ['a.vue', ':appearance="look"', ':fill-style="look"'],
    ['a.ts', '.appearance=${look}', '.fillStyle=${look}'], ['a.jsx', 'appearance={look}', 'fill-style={look}'],
    ['a.vue', 'v-model:appearance="look"', 'v-model:fill-style="look"'], ['a.component.html', '[appearance]="look"', '[fillStyle]="look"'],
    ['a.component.html', '[(appearance)]="look"', '[(fillStyle)]="look"'], ['a.component.html', '[attr.appearance]="look"', '[attr.fill-style]="look"'],
    ['a.html', ':appearance.prop.camel="look"', ':fill-style.prop.camel="look"'],
  ]) {
    const inFile = (markup) => (file === 'a.ts' ? `html\`${markup}\`` : markup);
    const output = migrate(file, inFile(`<wa-sparkline ${form}></wa-sparkline>`));
    assert.equal(output, inFile(`<lr-sparkline ${expected}></lr-sparkline>`));
    assert.equal(migrate(file, output), output, `${form} a second time`);
  }
  // A shorthand or another binding sets the member, so its default is not added beside it.
  for (const [file, form] of [['a.svelte', '{variant}'], ['a.svelte', 'bind:variant'], ['a.vue', 'v-bind:variant'], ['a.vue', ':variant'], ['a.vue', ':variant.prop'],
    ['a.vue', 'v-model:variant="look"'], ['a.component.html', '[variant]="look"'], ['a.component.html', '[(variant)]="look"'], ['a.component.html', '[attr.variant]="look"']]) {
    assert.equal(migrate(file, `<sl-badge ${form}>1</sl-badge>`), `<lr-badge ${form}>1</lr-badge>`, form);
  }
});

test('Angular event bindings follow the event names of the migrated element', () => {
  const checkedContract = buildMigrationContract(checkedInventory, { compatibilityContext: checkedCompatibilityContext });
  const migrate = (input) => migrateText(input, checkedContract, { file: 'a.component.html' }).content;
  for (const [from, to, event, renamed] of [
    ['wa-details', 'lr-details', 'wa-show', 'lr-show'],
    ['sl-input', 'lr-input', 'sl-change', 'lr-change'],
    ['sl-image-comparer', 'lr-image-comparer', 'sl-change', 'change'],
  ]) {
    const listener = (name) => `(${name})="handle($event)" (click)="keep()"`;
    const content = migrate(`<${from} ${listener(event)}></${from}>`);
    assert.ok(content.includes(`<${to} `) && content.includes(listener(renamed)), content);
    assert.equal(migrate(content), content);
  }
  const manual = '<wa-dialog (wa-show)="open()"></wa-dialog>';
  assert.equal(migrate(manual), manual);
});

test('an item is renamed only with its parent', () => {
  const migrate = (input) => migrateText(input, buildMigrationContract(checkedInventory, { compatibilityContext: checkedCompatibilityContext }), { file: 'gallery.html' });
  for (const parent of ['lightbox', 'carousel', 'accordion', 'tree']) {
    const mixed = `<wa-${parent}><wa-${parent}-item>One</wa-${parent}-item></wa-${parent}>\n`;
    const result = migrate(mixed);
    assert.equal(result.content, mixed, `${parent}: both keep the old name`);
    assert.ok(result.warnings.some((entry) => entry.warningCode === 'WARNING_REQUIRED' && entry.upstreamTag === `wa-${parent}`));
    assert.ok(result.warnings.some((entry) => entry.warningCode === 'MAPPING_REVIEW_BLOCKED' && entry.upstreamTag === `wa-${parent}-item`));
  }
  const parentDone = '<lr-lightbox><wa-lightbox-item>One</wa-lightbox-item></lr-lightbox>\n';
  assert.equal(migrate(parentDone).content, parentDone.replaceAll('wa-', 'lr-'), 'the next run renames the item');
});

test('shipped Page and Video mappings retain reviewed parity classifications', () => {
  const page = checkedInventory.mappings.find((entry) => entry.upstreamTag === 'wa-page');
  assert.equal(page?.classification, 'exact');
  assert.deepEqual(page?.drift, []);

  const video = checkedInventory.mappings.find((entry) => entry.upstreamTag === 'wa-video');
  assert.equal(video?.classification, 'warning-required');
  assert.deepEqual(
    video?.drift.map(({ code, member }) => [code, member]),
    [['missing-attribute', 'playing'], ['readonly-mismatch', 'playing']],
  );

  for (const upstreamTag of ['wa-page', 'wa-video']) {
    assert.ok(!Object.hasOwn(checkedUpstreamTags.noCounterpart, upstreamTag));
  }
});

for (const extension of extensions) {
  test(`${extension} fixture applies only inventory-declared transforms`, () => {
    const input = fixture(`component.input.${extension}`);
    const expected = fixture(`component.expected.${extension}`);
    const result = migrateText(input, contract, {
      file: `component.${extension}`,
      rewriteBarePackages: new Set(['webawesome', 'shoelace']),
    });

    assert.equal(result.content, expected);
    assert.ok(result.changes.length > 0);
    assert.deepEqual(result.warnings, []);

    const rerun = migrateText(result.content, contract, {
      file: `component.${extension}`,
      rewriteBarePackages: new Set(['webawesome', 'shoelace']),
    });
    assert.equal(rerun.content, expected, 'migration must be byte-idempotent');
    assert.deepEqual(rerun.changes, []);
    assert.deepEqual(rerun.warnings, []);
  });
}

test('default insertion and value replacement preserve quoted markup, including escaped delimiters', () => {
  const cases = [
    [String.raw`const x = "<wa-widget mode=\"compact\"></wa-widget>";`,
      String.raw`const x = "<lr-widget mode=\"condensed\" placement='start'></lr-widget>";`],
    [String.raw`const x = '<wa-widget mode=\'compact\'></wa-widget>';`,
      String.raw`const x = '<lr-widget mode=\'condensed\' placement="start"></lr-widget>';`],
    ['const x = `<wa-widget mode="compact"></wa-widget>`;',
      'const x = `<lr-widget mode="condensed" placement="start"></lr-widget>`;'],
    ['const x = "<wa-widget mode=compact></wa-widget>";',
      'const x = "<lr-widget mode=condensed placement=\'start\'></lr-widget>";'],
    [JSON.stringify({ html: '<wa-widget title="1 > 0" mode="compact"></wa-widget>' }),
      JSON.stringify({ html: `<lr-widget title="1 > 0" mode="condensed" placement='start'></lr-widget>` })],
    [`const json = '{"html":"<wa-widget></wa-widget>"}';`,
      String.raw`const json = '{"html":"<lr-widget placement=\'start\'></lr-widget>"}';`],
    ['const json = `{"html":"<wa-widget></wa-widget>"}`;',
      'const json = `{"html":"<lr-widget placement=\'start\'></lr-widget>"}`;'],
    ['const x = `first\nline` + "<wa-widget></wa-widget>";',
      'const x = `first\nline` + "<lr-widget placement=\'start\'></lr-widget>";'],
    ["<p>It's small</p><wa-widget mode='compact'></wa-widget>",
      `<p>It's small</p><lr-widget mode='condensed' placement="start"></lr-widget>`],
  ];
  for (const [source, expected] of cases) {
    const file = source.startsWith('{') ? 'example.json' : 'example.js';
    const result = migrateText(source, contract, { file });
    assert.equal(result.content, expected, source);
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(migrateText(result.content, contract, { file }).changes, []);
  }
  const custom = structuredClone(inventory);
  const rules = custom.mappings.find((mapping) => mapping.upstreamTag === 'wa-widget').rewrites.defaults;
  rules[0].value = rules[1].to = `use "one" & 'two'`;
  const json = JSON.stringify({ html: '<wa-widget mode="compact"></wa-widget>' });
  const result = migrateText(json, buildMigrationContract(custom), { file: 'example.json' });
  const escaped = 'use &quot;one&quot; &amp; &#39;two&#39;';
  assert.equal(JSON.parse(result.content).html, `<lr-widget mode="${escaped}" placement='${escaped}'></lr-widget>`);
});

test('a split string or unclosed escaped attribute blocks the entire mapping with a warning', () => {
  const prefix = "const found = html.includes('<wa-widget ');";
  assert.deepEqual(migrateText(prefix, contract, { file: 'example.js' }).warnings, []);
  for (const source of [
    'const x = "<wa-widget " + attributes + "></wa-widget>";',
    `const x = "<wa-widget " + attributes + '></wa-widget>';`,
    'const x = `<wa-widget ` + attributes + `></wa-widget>`;',
    String.raw`const x = "<wa-widget mode=\"compact></wa-widget>";`,
  ]) {
    const result = migrateText(source, contract, { file: 'example.js' });
    assert.equal(result.content, source);
    assert.deepEqual(result.changes, []);
    assert.ok(result.warnings.some((entry) => entry.warningCode === 'DYNAMIC_VALUE_REVIEW'));
  }
});

test('the full rewrite vocabulary is represented in fixture findings', () => {
  const result = migrateText(fixture('component.input.html'), contract, {
    file: 'component.html',
    rewriteBarePackages: new Set(['webawesome']),
  });
  const actions = new Set(result.changes.map((entry) => entry.action));
  for (const action of [
    'rewrite-tag',
    'rewrite-attribute',
    'rewrite-event',
    'rewrite-slot',
    'rewrite-part',
    'rewrite-css-property',
    'insert-default',
    'replace-default',
  ]) {
    assert.ok(actions.has(action), `missing ${action} fixture coverage`);
  }

  const scriptResult = migrateText(fixture('component.input.js'), contract, {
    file: 'component.js',
    rewriteBarePackages: new Set(['webawesome']),
  });
  assert.ok(scriptResult.changes.some((entry) => entry.action === 'rewrite-method'));
  assert.ok(scriptResult.changes.some((entry) => entry.action === 'rewrite-property'));
  assert.ok(scriptResult.changes.some((entry) => entry.action === 'rewrite-import'));
});

test('conceptual, warning-required, unsupported, and unknown tags remain unchanged with precise warnings', () => {
  const input = fixture('mixed.input.html');
  const result = migrateText(input, contract, {
    file: 'mixed.html',
    rewriteBarePackages: new Set(),
  });

  assert.equal(result.content, input);
  assert.deepEqual(
    new Set(result.warnings.map((entry) => entry.warningCode)),
    new Set([
      'CONCEPTUAL_MAPPING',
      'WARNING_REQUIRED',
      'UNSUPPORTED_MAPPING',
      'UNKNOWN_UPSTREAM_TAG',
      'PACKAGE_IMPORT_BLOCKED',
    ]),
  );
  for (const warning of result.warnings) {
    assert.equal(warning.file, 'mixed.html');
    assert.ok(warning.line >= 1);
    assert.ok(warning.column >= 1);
    assert.equal(warning.action, 'manual-review');
  }
});

test('accordion migration stays manual when event details require an immutable snapshot review', () => {
  const input = '<wa-accordion></wa-accordion>\n';
  const result = migrateText(
    input,
    buildMigrationContract(checkedInventory),
    { file: 'accordion.html' },
  );
  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].warningCode, 'WARNING_REQUIRED');
  assert.match(result.warnings[0].message, /frozen readonly value/u);
});

test('page migrates as an exact mapping once upstream no longer documents its method edge', () => {
  const input = '<wa-page></wa-page>\n';
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'page.html',
  });
  assert.equal(result.content, '<lr-page></lr-page>\n');
  assert.equal(result.warnings.length, 0);
});

test('manual mappings report one tag warning and every optional peer requirement', () => {
  const markdown = checkedInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-markdown');
  assert.ok(markdown?.parity.runtime.optionalPeers.length > 0);
  const result = migrateText('<wa-markdown></wa-markdown>\n', buildMigrationContract(checkedInventory), {
    file: 'manual.html',
  });
  assert.equal(
    result.warnings.filter((entry) => entry.warningCode === 'WARNING_REQUIRED').length,
    1,
  );
  assert.deepEqual(
    result.warnings
      .filter((entry) => entry.warningCode === 'OPTIONAL_PEER_REQUIRED')
      .map((entry) => entry.target)
      .sort(),
    [...markdown.parity.runtime.optionalPeers].sort(),
  );
});

test('Shoelace state-change lifecycle mappings remain unchanged with cancelability warnings', () => {
  const tags = ['sl-alert', 'sl-dialog', 'sl-drawer', 'sl-dropdown', 'sl-tooltip'];
  const input = `${tags.map((tag) => `<${tag}></${tag}>`).join('\n')}\n`;
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'shoelace-lifecycle.html',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(
    result.warnings
      .filter(({ warningCode }) => warningCode === 'WARNING_REQUIRED')
      .map(({ upstreamTag }) => upstreamTag),
    tags,
  );
  assert.ok(
    result.warnings.every(({ message }) => /non-cancelable.*pre-state veto/iu.test(message)),
  );
});

test('the checked-in inventory rewrites free-tier icon imports from both ecosystems with their dompurify peer requirement', () => {
  const checkedContract = buildMigrationContract(checkedInventory);

  const waInput = [
    "import '@awesome.me/webawesome/dist/components/icon/icon.js';",
    '<wa-icon></wa-icon>',
    '',
  ].join('\n');
  const waResult = migrateText(waInput, checkedContract, { file: 'wa-icon.html' });
  assert.equal(
    waResult.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-icon.js';",
      '<lr-icon></lr-icon>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    waResult.warnings.map((entry) => [entry.warningCode, entry.target]),
    [
      ['BEHAVIOR_REVIEW_REQUIRED', 'lr-icon'],
      ['OPTIONAL_PEER_REQUIRED', 'dompurify'],
    ],
  );

  const slInput = [
    "import '@shoelace-style/shoelace/dist/components/icon/icon.js';",
    '<sl-icon></sl-icon>',
    '',
  ].join('\n');
  const slResult = migrateText(slInput, checkedContract, { file: 'sl-icon.html' });
  assert.equal(
    slResult.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-icon.js';",
      '<lr-icon></lr-icon>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    slResult.warnings.map((entry) => [entry.warningCode, entry.target]),
    [
      ['BEHAVIOR_REVIEW_REQUIRED', 'lr-icon'],
      ['OPTIONAL_PEER_REQUIRED', 'dompurify'],
    ],
  );
});

test('the checked-in inventory rewrites the free-tier icon-button deep import with its peer requirement', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "import '@shoelace-style/shoelace/dist/components/icon-button/icon-button.js';",
    '<sl-icon-button></sl-icon-button>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'icon-button.html' });
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-icon-button.js';",
      '<lr-icon-button></lr-icon-button>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    result.warnings.map((entry) => [entry.warningCode, entry.target]),
    [
      ['BEHAVIOR_REVIEW_REQUIRED', 'lr-icon-button'],
      ['OPTIONAL_PEER_REQUIRED', 'dompurify'],
    ],
  );
});

test('Shoelace content-only menus remain a structure-preserving inline migration', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const mapping = checkedContract.mappings.get('sl-menu');
  assert.equal(mapping.targetTag, 'lr-menu');
  assert.equal(mapping.classification, 'rewritten');

  const input = [
    '<sl-menu>',
    '  <sl-menu-item value="open">Open</sl-menu-item>',
    '  <sl-menu-label>Recent</sl-menu-label>',
    '</sl-menu>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'inline-menu.html' });

  assert.equal(
    result.content,
    [
      '<lr-menu>',
      '  <lr-menu-item value="open">Open</lr-menu-item>',
      '  <lr-menu-label>Recent</lr-menu-label>',
      '</lr-menu>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(result.warnings, []);

  const readme = fs.readFileSync(path.join(scriptDir, '..', 'README.md'), 'utf8');
  const rows = readme.split('\n');
  const menuRow = rows.find((line) => /^\| `<lr-menu>`\s+\| `sl-menu`\s+\|/u.test(line));
  const itemRow = rows.find((line) => /^\| `<lr-menu-item>`\s+\| `sl-menu-item`\s+\|/u.test(line));
  assert.match(
    menuRow ?? '',
    /Inline semantic menu controller/u,
    'the executable mirror table must not present content-only sl-menu as an anchored overlay',
  );
  assert.doesNotMatch(menuRow ?? '', /Anchored dropdown/iu);
  assert.match(itemRow ?? '', /Focusable action row/u);
});

test('icon migrations require review of the intentionally smaller built-in name vocabulary', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    '<sl-icon name="gear" label="Settings"></sl-icon>',
    '<wa-icon name="user" family="classic" variant="solid"></wa-icon>',
    '<sl-icon-button name="gear" label="Settings"></sl-icon-button>',
    '',
  ].join('\n');

  const result = migrateText(input, checkedContract, { file: 'icon-names.html' });
  const reviews = result.warnings.filter(
    (entry) => entry.warningCode === 'BEHAVIOR_REVIEW_REQUIRED',
  );

  assert.deepEqual(
    reviews.map(({ upstreamTag, behaviorReviewFlags }) => ({
      upstreamTag,
      behaviorReviewFlags,
    })),
    [
      { upstreamTag: 'sl-icon', behaviorReviewFlags: ['icon-name-vocabulary'] },
      { upstreamTag: 'wa-icon', behaviorReviewFlags: ['icon-name-vocabulary'] },
      { upstreamTag: 'sl-icon-button', behaviorReviewFlags: ['icon-name-vocabulary'] },
    ],
  );
  assert.ok(reviews.every(({ message }) => /registerIconLibrary/u.test(message)));
  // Each review points at the opt-in preset that restores that upstream's default vocabulary.
  assert.deepEqual(
    reviews.map(({ message }) =>
      /icon-library-bootstrap\.js/u.test(message) ? 'bootstrap'
        : /icon-library-font-awesome\.js/u.test(message) ? 'font-awesome' : 'none'),
    ['bootstrap', 'font-awesome', 'bootstrap'],
  );
  assert.ok(reviews[0].message.includes("registerBootstrapIconLibrary({ name: 'default' })"));
  assert.ok(reviews[1].message.includes("registerFontAwesomeIconLibrary({ name: 'default' })"));
  assert.ok(
    reviews.every(({ message }) =>
      /only add, check, close, search, menu, chevron-left, chevron-right, chevron-down, calendar, command, and trash/u.test(
        message,
      ),
    ),
  );
});

test('the checked-in inventory rewrites the Pro-tier date-picker deep import with no peer requirement', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "import '@awesome.me/webawesome-pro/dist/components/date-picker/date-picker.js';",
    '<wa-date-picker></wa-date-picker>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'date-picker.html' });
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-date-picker.js';",
      '<lr-date-picker></lr-date-picker>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(result.warnings, []);
});

test('the checked-in inventory rewrites free-tier QR code imports from both ecosystems with their qrcode peer requirement', () => {
  const checkedContract = buildMigrationContract(checkedInventory);

  const slInput = [
    "import '@shoelace-style/shoelace/dist/components/qr-code/qr-code.js';",
    '<sl-qr-code></sl-qr-code>',
    '',
  ].join('\n');
  const slResult = migrateText(slInput, checkedContract, { file: 'sl-qr-code.html' });
  assert.equal(
    slResult.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-qr-code.js';",
      '<lr-qr-code background="white" fill="black"></lr-qr-code>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    slResult.warnings.map((entry) => [entry.warningCode, entry.target]),
    [['OPTIONAL_PEER_REQUIRED', 'qrcode']],
  );

  const waInput = [
    "import '@awesome.me/webawesome/dist/components/qr-code/qr-code.js';",
    '<wa-qr-code></wa-qr-code>',
    '',
  ].join('\n');
  const waResult = migrateText(waInput, checkedContract, { file: 'wa-qr-code.html' });
  assert.equal(
    waResult.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-qr-code.js';",
      '<lr-qr-code></lr-qr-code>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    waResult.warnings.map((entry) => [entry.warningCode, entry.target]),
    [['OPTIONAL_PEER_REQUIRED', 'qrcode']],
  );
});

test('random-content rewrites known-equivalent uses and aggregates only exercised behavior reviews', () => {
  const conditionalInventory = structuredClone(checkedInventory);
  const randomContent = conditionalInventory.mappings.find(
    (mapping) => mapping.upstreamTag === 'wa-random-content',
  );
  const upstreamRandomContent = conditionalInventory.upstreams.webawesome.components.find(
    (component) => component.tag === 'wa-random-content',
  );
  const targetRandomContent = conditionalInventory.components.find(
    (component) => component.tag === 'lr-random-content',
  );
  const upstreamChangeEvent = upstreamRandomContent.surface.events.find(
    (event) => event.name === 'wa-content-change',
  );
  const targetChangeEvent = targetRandomContent.surface.events.find(
    (event) => event.name === 'lr-content-change',
  );
  targetChangeEvent.type = upstreamChangeEvent.type;
  const upstreamRandomize = upstreamRandomContent.surface.methods.find(
    (method) => method.name === 'randomize',
  );
  const targetRandomize = targetRandomContent.surface.methods.find(
    (method) => method.name === 'randomize',
  );
  targetRandomize.overloads = structuredClone(upstreamRandomize.overloads);
  randomContent.classification = 'rewritten';
  randomContent.drift = [];
  randomContent.rationale =
    'The member rewrite is deterministic and behavior-sensitive uses receive conditional review diagnostics.';
  randomContent.parity.lightDom = 'warning-required';
  randomContent.parity.behaviorReviewFlags = [
    'host-layout',
    'multi-item-layout',
    'unique-retry-bound',
    'forwarded-slot-candidates',
    'autoplay-semantics',
  ];
  const conditionalContract = buildMigrationContract(conditionalInventory);
  assert.deepEqual(randomContent.parity.runtime.optionalPeers, []);

  const empty = migrateText('<wa-random-content></wa-random-content>\n', conditionalContract, {
    file: 'empty-random-content.html',
  });
  assert.equal(empty.content, '<lr-random-content></lr-random-content>\n');
  assert.deepEqual(empty.warnings, []);

  const behaviorSensitive = migrateText(
    '<wa-random-content items="2" mode="unique" autoplay><div>One</div><slot></slot><div>Two</div></wa-random-content>\n',
    conditionalContract,
    { file: 'behavior-sensitive-random-content.html' },
  );
  assert.match(behaviorSensitive.content, /^<lr-random-content/);
  const behaviorWarnings = behaviorSensitive.warnings.filter(
    (entry) => entry.warningCode === 'BEHAVIOR_REVIEW_REQUIRED',
  );
  assert.equal(behaviorWarnings.length, 1);
  assert.deepEqual(behaviorWarnings[0].behaviorReviewFlags, [
    'host-layout',
    'multi-item-layout',
    'unique-retry-bound',
    'forwarded-slot-candidates',
    'autoplay-semantics',
  ]);
  for (const flag of behaviorWarnings[0].behaviorReviewFlags) {
    assert.match(behaviorWarnings[0].message, new RegExp(flag));
  }

  const dynamic = migrateText(
    '<wa-random-content .items=${count} .mode=${mode} ?autoplay=${enabled}>${children}</wa-random-content>\n',
    conditionalContract,
    { file: 'dynamic-random-content.ts' },
  );
  assert.deepEqual(
    dynamic.warnings.find((entry) => entry.warningCode === 'BEHAVIOR_REVIEW_REQUIRED')
      ?.behaviorReviewFlags,
    [
      'host-layout',
      'multi-item-layout',
      'unique-retry-bound',
      'forwarded-slot-candidates',
      'autoplay-semantics',
    ],
  );

  const svgAnimation = migrateText(
    '<wa-random-content items="1" mode="random" animation="fade"><svg></svg></wa-random-content>\n',
    conditionalContract,
    { file: 'equivalent-svg-animation.html' },
  );
  assert.equal(svgAnimation.warnings.length, 1, 'only the host-layout difference applies');
  assert.deepEqual(svgAnimation.warnings[0].behaviorReviewFlags, ['host-layout']);
  assert.doesNotMatch(svgAnimation.warnings[0].message, /svg|animation/iu);

  const stylesheet = migrateText(
    'wa-random-content { display: flex; gap: 1rem; }\n',
    conditionalContract,
    { file: 'random-content.css' },
  );
  assert.equal(stylesheet.content, 'lr-random-content { display: flex; gap: 1rem; }\n');
  assert.deepEqual(stylesheet.warnings[0].behaviorReviewFlags, [
    'host-layout',
    'multi-item-layout',
  ]);
  assert.deepEqual(
    behaviorSensitive.warnings.filter((entry) => entry.warningCode === 'OPTIONAL_PEER_REQUIRED'),
    [],
  );
});

test('the checked-in inventory warns before rewriting data-grid tags with named method option types', () => {
  const dataGrid = checkedInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-data-grid');
  assert.equal(dataGrid?.classification, 'warning-required');
  assert.ok((dataGrid?.drift.length ?? 0) > 0);

  const input = '<wa-data-grid></wa-data-grid>\n';
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'data-grid.html',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.ok(
    result.warnings.some(
      (entry) => entry.warningCode === 'WARNING_REQUIRED'
        && entry.upstreamTag === 'wa-data-grid'
        && entry.target === 'lr-data-grid',
    ),
  );
});

test('the checked-in inventory leaves reflection-sensitive Shoelace checkbox usage unchanged with a warning', () => {
  const html = fixture('checkbox.input.html');
  const checkedContract = buildMigrationContract(checkedInventory);
  for (const input of [html, html.replaceAll('script>', 'SCRIPT>')]) {
    const result = migrateText(input, checkedContract, { file: 'checkbox.html' });
    assert.equal(result.content, input);
    assert.deepEqual(result.changes, []);
    assert.deepEqual(result.warnings.map(entry => entry.line), [1, 2, 4], 'selector, element and script');
    assert.ok(result.warnings.every(entry =>
      entry.warningCode === 'WARNING_REQUIRED' &&
      entry.upstreamTag === 'sl-checkbox' &&
      entry.target === 'lr-checkbox',
    ));
  }
});

test('the checked-in inventory warns for a reflection-sensitive Shoelace checkbox CSS selector', () => {
  const input = 'sl-checkbox[checked] { color: rebeccapurple; }\n';
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'checkbox.css',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(
    result.warnings.map(({ action, column, file, line, target, upstreamTag, warningCode }) => ({
      action,
      column,
      file,
      line,
      target,
      upstreamTag,
      warningCode,
    })),
    [
      {
        action: 'manual-review',
        column: 1,
        file: 'checkbox.css',
        line: 1,
        target: 'lr-checkbox',
        upstreamTag: 'sl-checkbox',
        warningCode: 'WARNING_REQUIRED',
      },
    ],
  );
});

test('the checked-in inventory leaves Web Awesome Zoomable Frame sandbox and URL policy unchanged with location-aware warnings', () => {
  const input = [
    "import '@awesome.me/webawesome/dist/components/zoomable-frame/zoomable-frame.js';",
    '<wa-zoomable-frame src="data:text/html,preview" sandbox="allow-scripts allow-same-origin"></wa-zoomable-frame>',
    '',
  ].join('\n');
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'zoomable-frame.html',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(
    result.warnings.map(({ action, column, file, line, target, upstreamMember, upstreamTag, warningCode }) => ({
      action,
      column,
      file,
      line,
      target,
      upstreamMember,
      upstreamTag,
      warningCode,
    })),
    [
      {
        action: 'manual-review',
        column: 9,
        file: 'zoomable-frame.html',
        line: 1,
        target: 'lr-zoomable-frame',
        upstreamMember: 'module',
        upstreamTag: 'wa-zoomable-frame',
        warningCode: 'WARNING_REQUIRED',
      },
      {
        action: 'manual-review',
        column: 2,
        file: 'zoomable-frame.html',
        line: 2,
        target: 'lr-zoomable-frame',
        upstreamMember: null,
        upstreamTag: 'wa-zoomable-frame',
        warningCode: 'WARNING_REQUIRED',
      },
    ],
  );
});

test('the checked-in inventory rewrites a Pro chart deep import with its granular registration and peer requirements', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "import '@awesome.me/webawesome-pro/dist/components/line-chart/line-chart.js';",
    '<wa-line-chart></wa-line-chart>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'line-chart.html' });
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-line-chart.js';",
      '<lr-line-chart></lr-line-chart>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    new Set(result.warnings.map((entry) => `${entry.warningCode}|${entry.target}`)),
    new Set([
      'OPTIONAL_PEER_REQUIRED|chart.js',
      'OPTIONAL_PEER_REQUIRED|chartjs-plugin-annotation',
      'OPTIONAL_PEER_REQUIRED|chartjs-plugin-datalabels',
      'OPTIONAL_PEER_REQUIRED|chartjs-plugin-zoom',
    ]),
  );
});

test('the checked-in inventory grants a Pro chart target its granular registration closure alongside a rootIncluded free target', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-chart-closure-v8-'));
  try {
    const source = path.join(scratch, 'charts.ts');
    const input = [
      "import '@awesome.me/webawesome-pro';",
      "document.body.innerHTML = '<wa-icon></wa-icon><wa-bar-chart></wa-bar-chart>';",
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const report = migrateFiles({ files: [source], inventory: checkedInventory, cwd: scratch });
    assert.equal(report.filesChanged, 1);
    assert.equal(
      fs.readFileSync(source, 'utf8'),
      [
        "import '@aceshooting/lyra-ui/all.js';",
        "import '@aceshooting/lyra-ui/components/lr-bar-chart.js';",
        "document.body.innerHTML = '<lr-icon></lr-icon><lr-bar-chart></lr-bar-chart>';",
        '',
      ].join('\n'),
    );
    assert.deepEqual(
      new Set(report.warnings.map((entry) => `${entry.warningCode}|${entry.target}`)),
      new Set([
        'BEHAVIOR_REVIEW_REQUIRED|lr-icon',
        'OPTIONAL_PEER_REQUIRED|dompurify',
        'OPTIONAL_PEER_REQUIRED|chart.js',
        'OPTIONAL_PEER_REQUIRED|chartjs-plugin-annotation',
        'OPTIONAL_PEER_REQUIRED|chartjs-plugin-datalabels',
        'OPTIONAL_PEER_REQUIRED|chartjs-plugin-zoom',
      ]),
    );
    assert.ok(report.changes.some((entry) => entry.action === 'insert-registration'));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('v30 retired upstream names migrate to renderable canonical fixture surfaces', () => {
  const current = buildMigrationContract(checkedInventory);
  const embedded = 'const icon = "<wa-icon auto-width></wa-icon>";';
  assert.equal(migrateText(embedded, current, { file: 'icon.ts' }).content,
    `const icon = "<lr-icon canvas='auto'></lr-icon>";`);
  const cases = JSON.parse(fixture('v30-retirements.json'));
  assert.equal(cases.length, 8);
  for (const item of cases) {
    const result = migrateText(item.input, current, { file: item.file });
    assert.equal(result.content, item.expected, item.input);
    if (item.warning) assert.ok(result.warnings.some(warning => warning.warningCode === item.warning));
    const repeat = migrateText(item.resolved ?? result.content, current, { file: item.file });
    assert.equal(repeat.content, item.resolved ?? item.expected);
    assert.deepEqual(repeat.changes, []);
  }
  for (const input of ['<wa-icon .autoWidth=${wide}></wa-icon>',
    '<wa-icon auto-width canvas="square"></wa-icon>']) {
    const result = migrateText(input, current, { file: 'migration.ts' });
    assert.equal(result.warnings.some(warning => warning.warningCode === 'DYNAMIC_VALUE_REVIEW'), true);
    assert.equal(result.content.includes('canvas="auto"'), false);
  }
});

test('valued member rewrites report direct and aliased script uses', () => {
  const current = buildMigrationContract(checkedInventory);
  for (const input of [
    `document.querySelector('wa-icon').autoWidth = wide;`,
    `document.querySelector('wa-icon').setAttribute('auto-width', '');`,
    `const icon = document.querySelector('wa-icon'); icon.autoWidth = wide;`,
    `const icon = document.querySelector('wa-icon'); icon.setAttribute('auto-width', '');`,
  ]) {
    const result = migrateText(input, current, { file: 'migration.ts' });
    assert.ok(result.warnings.some(warning => ['DYNAMIC_VALUE_REVIEW', 'ALIASED_MEMBER_REVIEW'].includes(warning.warningCode)), input);
    assert.equal(result.content.includes('.canvas = wide'), false, input);
  }
});

test('a deliberately unmirrored upstream tag reports its documented reason', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const reason = checkedUpstreamTags.noCounterpart['wa-rich-text-editor'];
  assert.ok(checkedUpstreamTags.webawesome.pro.includes('wa-rich-text-editor'));
  const input = '<wa-rich-text-editor></wa-rich-text-editor>\n';
  const result = migrateText(input, checkedContract, { file: 'page.html' });
  assert.equal(result.content, input);
  assert.equal(result.warnings[0]?.message, reason);
});

test('a CSS rule after a comment is rewritten, and only inside its own braces', () => {
  const run = (text, file) => migrateText(text, buildMigrationContract(checkedInventory, {
    compatibilityContext: checkedCompatibilityContext,
  }), { file });
  assert.equal(
    run('/* Header */\nwa-card { color: red; }\np{}/* wa-card { } */ wa-card { gap: 0; }\n', 'app.css').content,
    '/* Header */\nlr-card { color: red; }\np{}/* wa-card { } */ lr-card { gap: 0; }\n',
  );
  const quoted = run('wa-timeline[data-x="--gap: 1rem;"] {--gap: 1rem;}\n', 'app.css').content;
  assert.match(quoted, /^lr-timeline\[data-x="--gap: 1rem;"\] \{/);
  const titled = 'html`<style title="wa-card { color: red }">wa-card { color: red }</style>`;\n';
  assert.equal(
    run(titled, 'app.ts').content,
    'html`<style title="wa-card { color: red }">lr-card { color: red }</style>`;\n',
  );
});

test('parts, custom properties and validation attributes in CSS template comments stay unchanged', () => {
  const run = (text) => migrateText(text, buildMigrationContract(checkedInventory, {
    compatibilityContext: checkedCompatibilityContext,
  }), { file: 'app.ts' }).content;
  for (const [input, expected] of [
    ['/* sl-qr-code::part(base) */ sl-qr-code::part(base) { color: red; }', '/* sl-qr-code::part(base) */ lr-qr-code::part(qr-code) { color: red; }'],
    ['wa-timeline { /* --gap: blue; */ --gap: red; }', 'lr-timeline { /* --gap: blue; */ --lr-timeline-gap: red; }'],
    ['sl-input/*[data-user-invalid]*/ { color: red; }', 'lr-input/*[data-user-invalid]*/ { color: red; }'],
    ['sl-input[data-user-invalid] { color: red; }', 'lr-input:state(user-invalid) { color: red; }'],
  ]) assert.equal(run(`const s = css\`${input}\`;`), `const s = css\`${expected}\`;`);
});

test('a write of anchor on wa-popover is reported, because a virtual element belongs on virtualElement', () => {
  const checked = buildMigrationContract(checkedInventory, { compatibilityContext: checkedCompatibilityContext });
  for (const [file, input, reports] of [
    ['app.ts', 'html`<wa-popover .anchor=${point}></wa-popover>`;', 1],
    ['app.ts', 'html`<wa-button @click=${(e) => { p.anchor = point(e); }}>Move</wa-button><wa-popover></wa-popover>`;', 1],
    ['app.html', '<wa-popover id="p"></wa-popover><wa-button onclick="p.anchor = v">Move</wa-button>', 1],
    ['app.vue', '<template><wa-button @click="p.anchor = point">Move</wa-button><wa-popover /></template>', 1],
    ['app.jsx', 'const view = <><wa-button onClick={() => { p.anchor = point; }}>Move</wa-button><wa-popover /></>;', 1],
    ['app.html', `<sl-button onclick="p['anchor'] = v">Move</sl-button><wa-popover anchor></wa-popover>`, 1],
    ['app.vue', '<wa-popover :anchor /><wa-popover v-bind:anchor /><wa-popover .anchor />', 3],
    ['app.svelte', '<wa-popover bind:anchor /><wa-popover {anchor} />', 2],
    ['app.html', '<wa-popover anchor></wa-popover>', 0],
    ['app.ts', 'html`<wa-popover ?anchor=${flag}></wa-popover>`;', 0],
    ['app.vue', '<template><wa-popover :anchor="point"></wa-popover></template>', 1],
    ['app.jsx', 'const view = <wa-popover anchor={point} />;', 1],
    ['app.ts', "const popover = document.querySelector('wa-popover');\npopover.anchor = point;", 1],
    ['app.ts', "const popover = document.querySelector('wa-popover');\nif (popover.anchor === point) open();", 0],
    ['app.ts', "const popover = document.querySelector('wa-popover');\n// popover.anchor = point;", 0],
    ['app.ts', 'html`<wa-popup .anchor=${point}></wa-popup><wa-popover for="open"></wa-popover>`;', 0],
  ]) {
    const result = migrateText(input, checked, { file });
    const found = result.warnings.filter(({ target }) => target === 'virtualElement');
    assert.equal(found.length, reports, input);
    assert.ok(found.every(({ warningCode }) => warningCode === 'BEHAVIOR_REVIEW_REQUIRED'), input);
    assert.match(result.content, /lr-popover/, input);
  }
});

test('popover anchor reviews locate each static script assignment and leave its value alone', () => {
  const checked = buildMigrationContract(checkedInventory, { compatibilityContext: checkedCompatibilityContext });
  const input = [
    "const popover = document.querySelector('wa-popover');",
    'popover.anchor = button;',
    'popover["anchor"] = point;',
    "popover! [ 'anchor' ] = null;",
    'popover[`anchor`] = point;',
    "if (popover['anchor'] == null || popover['anchor'] === point) show();",
    'popover[key] = point; popover[`anchor${suffix}`] = point;',
    'popover["anchorId"] = id; popover["Anchor"] = point;',
    '// popover["anchor"] = point;',
  ].join('\n');
  const result = migrateText(input, checked, { file: 'app.ts' });
  const reviews = result.warnings.filter(({ target }) => target === 'virtualElement');
  assert.deepEqual(reviews.map(({ line, column }) => [line, column]), [[2, 8], [3, 8], [4, 10], [5, 8]]);
  assert.ok(reviews.every(({ upstreamMember, warningCode }) =>
    upstreamMember === 'anchor' && warningCode === 'BEHAVIOR_REVIEW_REQUIRED'));
  assert.equal(result.content, input.replace('wa-popover', 'lr-popover'));
  for (const page of ["<wa-popover></wa-popover><p>Don't move</p><script>p.anchor = v;</script>", '<wa-popover></wa-popover><button onclick="p.anchor = v">Move</button>']) {
    const { warnings } = migrateText(page, checked, { file: 'page.html' });
    assert.equal(warnings.filter(({ target }) => target === 'virtualElement').length, 1, page);
  }
  const popup = migrateText(input.replace('wa-popover', 'wa-popup'), checked, { file: 'app.ts' });
  assert.ok(!popup.warnings.some(({ target }) => target === 'virtualElement'));
});
