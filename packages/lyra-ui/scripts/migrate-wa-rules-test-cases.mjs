import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { migrateRuleFiles, migrateThemeScopes } from './migrate-wa.mjs';
import {
  IMMUTABLE_COLLECTION_PAIRS,
  migrateImmutableCollections,
} from './migration-immutable-collections.mjs';
import { migratePath, scriptDir } from './migrate-wa-test-fixtures.mjs';

test('the immutable-collections rule reports in-place changes and same-array reassignments, and never edits', () => {
  const source = [
    "const feed = document.querySelector('lr-activity-feed');",
    'feed.entries.push(next);',
    'feed.entries = feed.entries;',
    'const rows = feed.entries;',
    'rows.splice(0, 1);',
    'feed.entries = rows;',
    'feed.entries = [...feed.entries, next];',
    'const copy = [...feed.entries];',
    'copy.push(next);',
    'feed.entries = copy;',
    'feed.entries = feed.entries.slice();',
  ].join('\n');
  const result = migrateImmutableCollections(source, { file: 'app.ts' });
  assert.equal(result.content, source);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings.map((warning) => [warning.line, warning.warningCode, warning.upstreamTag, warning.upstreamMember, warning.action]), [
    [2, 'IMMUTABLE_COLLECTION_REVIEW', 'lr-activity-feed', 'entries', 'manual-review'],
    [3, 'IMMUTABLE_COLLECTION_REVIEW', 'lr-activity-feed', 'entries', 'manual-review'],
    [6, 'IMMUTABLE_COLLECTION_REVIEW', 'lr-activity-feed', 'entries', 'manual-review'],
  ]);
  assert.match(result.warnings[0].message, /lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:entries/);
  assert.doesNotMatch(result.warnings[0].message, /Lyra 30/, 'the collections did not all change in one version');
});

test('the immutable-collections rule covers every method and ignores files that name no owning component', () => {
  for (const method of ['push', 'splice', 'pop', 'shift', 'unshift', 'sort', 'reverse', 'fill', 'copyWithin']) {
    const result = migrateImmutableCollections(`const list = el.querySelector('lr-virtual-list');\nlist.items.${method}(1);\n`, { file: 'a.js' });
    assert.equal(result.warnings.length, 1, method);
    assert.equal(result.warnings[0].line, 2, method);
  }
  assert.deepEqual(migrateImmutableCollections('table.items.push(row);\nstate.items = state.items;\n', { file: 'a.ts' }).warnings, []);
  assert.deepEqual(migrateImmutableCollections("'lr-calendar'; x.events.push(1);", { file: 'a.css' }).warnings, []);
  assert.equal(migrateImmutableCollections('const t = LyraTaskList;\nel.items.sort();', { file: 'a.ts' }).warnings.length, 1, 'a class name counts as a mention');
  assert.equal(migrateImmutableCollections("html`<lr-trace-tree></lr-trace-tree>`;\nnode.spans?.push(span);", { file: 'a.ts' }).warnings.length, 1, 'optional chaining');
  assert.equal(migrateImmutableCollections('<lr-map></lr-map>\nmap.markers.push(m)', { file: 'a.html' }).warnings.length, 1);
  assert.equal(migrateImmutableCollections('<lr-virtual-list></lr-virtual-list>\nlist.source.push(1)', { file: 'a.html' }).warnings.length, 0, 'source is an opaque object source');
  for (const [tag, className, prop] of [
    ['lr-code-block', 'LyraCodeBlock', 'highlights'],
    ['lr-code-block-core', 'LyraCodeBlockCore', 'highlights'],
    ['lr-code-editor', 'LyraCodeEditor', 'diagnostics'],
    ['lr-drilldown-panel', 'LyraDrilldownPanel', 'path'],
    ['lr-drilldown-panel', 'LyraDrilldownPanel', 'types'],
  ]) {
    const mutated = migrateImmutableCollections(`const el = document.querySelector('${tag}');\nel.${prop}.push(x);\nel.${prop} = el.${prop};\n`, { file: 'a.ts' });
    assert.deepEqual(
      mutated.warnings.map((warning) => [warning.line, warning.warningCode, warning.upstreamMember]),
      [[2, 'IMMUTABLE_COLLECTION_REVIEW', prop], [3, 'IMMUTABLE_COLLECTION_REVIEW', prop]],
      `${tag}.${prop}`,
    );
    const byClass = migrateImmutableCollections(`let el: ${className};\nel.${prop}.splice(0, 1);\n`, { file: 'a.ts' });
    assert.equal(byClass.warnings.length, 1, `${className}.${prop}`);
  }
});

test('the immutable-collections rule honors lyra-migrate-reviewed acknowledgements', () => {
  const lines = [
    "const d = document.querySelector('lr-calendar');",
    'd.events.push(e); // lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:events',
    '// lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:events',
    'd.events.splice(0, 1);',
    '// lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:items',
    'd.events.pop();',
  ];
  const result = migrateImmutableCollections(lines.join('\n'), { file: 'a.ts' });
  assert.deepEqual(result.warnings.map((warning) => warning.line), [6]);
});

test('the immutable-collections rule asks for a review of lr-map center assignments, and only reports', () => {
  const source = [
    "const map = document.querySelector('lr-map');",
    'map.center = home;',
    'map.center = [10, 20];',
    'if (map.center === home) return;',
    '// lyra-migrate-reviewed: MAP_CENTER_REVIEW:center',
    'map.center = initial;',
    'map.jumpTo({ center: home });',
  ].join('\n');
  const result = migrateImmutableCollections(source, { file: 'app.ts' });
  assert.equal(result.content, source);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings.map((warning) => [warning.line, warning.warningCode, warning.upstreamTag, warning.upstreamMember, warning.action]), [
    [2, 'MAP_CENTER_REVIEW', 'lr-map', 'center', 'manual-review'],
    [3, 'MAP_CENTER_REVIEW', 'lr-map', 'center', 'manual-review'],
  ]);
  assert.match(result.warnings[0].message, /map\.jumpTo\(\{ center \}\)/);
  assert.match(result.warnings[0].message, /lyra-migrate-reviewed: MAP_CENTER_REVIEW:center/);
  assert.deepEqual(migrateImmutableCollections('view.center = home;\n', { file: 'app.ts' }).warnings, [], 'a file that names no lr-map is not scanned');
  assert.deepEqual(migrateImmutableCollections("'lr-map'; a.center = b;", { file: 'a.css' }).warnings, []);
  assert.equal(migrateImmutableCollections('<lr-map></lr-map>\nconst c = LyraMap; map.center = x;', { file: 'a.html' }).warnings.length, 1);
});

test('collection and theme warnings keep their columns across many lines and successive files', () => {
  const positions = ({ warnings }) => warnings.map(({ line, column }) => [line, column]);
  for (const size of [80, 2]) {
    const script = 'let map: LyraMap;\r\n' + '  map.center = home;\r\n'.repeat(size);
    const css = '.card { --lr-theme-space-m: 1rem; }\r\n'.repeat(size);
    assert.deepEqual(positions(migrateImmutableCollections(script, { file: 'a.ts' })),
      Array.from({ length: size }, (_, i) => [i + 2, 3]));
    assert.deepEqual(positions(migrateThemeScopes(css, { file: 'a.css' })),
      Array.from({ length: size }, (_, i) => [i + 1, 9]));
  }
});

test('the immutable-collections table matches the identity collections the components enroll', () => {
  const componentsDir = path.join(path.dirname(scriptDir), 'src', 'components');
  const enrolled = new Map();
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.name.endsWith('.class.ts')) {
        const text = fs.readFileSync(target, 'utf8');
        const tag = /@customElement (lr-[a-z0-9-]+)/.exec(text)?.[1];
        const list = /identityCollectionProperties\s*=\s*Object\.freeze\(\s*\[([^\]]*)\]/.exec(text);
        if (!tag || !list) continue;
        const objectList = /identityCollectionObjectProperties\s*=\s*Object\.freeze\(\s*\[([^\]]*)\]/.exec(text);
        const names = (match) => (match ? [...match[1].matchAll(/'([^']+)'/g)].map((name) => name[1]) : []);
        const objects = new Set(names(objectList));
        enrolled.set(tag, names(list).filter((name) => !objects.has(name)).sort());
      }
    }
  };
  walk(componentsDir);
  const tabled = new Map(IMMUTABLE_COLLECTION_PAIRS.map((pair) => [pair.tag, [...pair.properties].sort()]));
  for (const [tag, properties] of enrolled) {
    assert.deepEqual(tabled.get(tag), properties, `${tag} identity collection properties are listed by the immutable-collections rule`);
  }
});

test('lyra-ui-migrate --rule=immutable-collections reports, honors --check and never writes', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-immutable-'));
  try {
    const file = path.join(scratch, 'app.ts');
    const original = "const q = document.querySelector('lr-prompt-queue');\nq.items.push(item);\n";
    fs.writeFileSync(file, original);
    const report = path.join(scratch, 'report.json');
    const check = spawnSync(process.execPath, [migratePath, '--rule=immutable-collections', '--check', `--report=${report}`, file], { encoding: 'utf8' });
    assert.equal(check.status, 1, check.stderr);
    assert.match(check.stdout, /warning IMMUTABLE_COLLECTION_REVIEW/);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    const parsed = JSON.parse(fs.readFileSync(report, 'utf8'));
    assert.equal(parsed.rule, 'immutable-collections');
    assert.equal(parsed.summary.warnings, 1);
    fs.writeFileSync(file, original.replace('q.items.push', '// lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:items\nq.items.push'));
    assert.equal(spawnSync(process.execPath, [migratePath, '--rule=immutable-collections', '--check', file], { encoding: 'utf8' }).status, 0);
    assert.equal(spawnSync(process.execPath, [migratePath, '--rule=immutable-collections', '--origin=lyra-v26', file], { encoding: 'utf8' }).status, 1);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('--rule refuses --diff targets outside the working directory and sorts its report', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-rule-diff-'));
  try {
    const marked = '<div style="--lr-theme-space-m: 1rem"></div>\n';
    const files = ['b.html', 'a.html'].map((name) => path.join(scratch, name));
    for (const file of files) fs.writeFileSync(file, marked);
    const options = { files, rule: 'theme-scopes', dryRun: true, collectDiff: true };
    assert.throws(() => migrateRuleFiles({ ...options, cwd: path.join(scratch, 'app') }), /inside the working directory/);
    const report = migrateRuleFiles({ ...options, cwd: scratch });
    assert.deepEqual(report.changes.map((entry) => entry.file), ['a.html', 'b.html']);
    assert.match(report.diff, /a\/a\.html/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the theme-scopes rule leaves comments alone and reads selectors, classes and bindings whole', () => {
  const style = 'style="--lr-theme-space-m: 1rem"';
  const marks = (text, file = 'a.html') => migrateThemeScopes(text, { file }).changes.length;
  const codes = (text, file = 'a.html') => migrateThemeScopes(text, { file }).warnings.map((entry) => entry.warningCode);
  const commented = `<!-- <div ${style}></div> --><p>Don't</p><!-- <b ${style}></b> -->`;
  assert.equal(migrateThemeScopes(commented, { file: 'a.html' }).content, commented);
  assert.equal(marks(`// html\`<div ${style}>\`\nhtml\`<!-- <div ${style}></div> -->\`;`, 'a.ts'), 0);
  assert.deepEqual(codes("// el.style.setProperty('--lr-theme-space-m', '1px');", 'a.ts'), []);

  for (const selector of ['.html-preview', '.lr-dark-header', '[data-lr-mode-toggle]', '.root:hover']) {
    assert.deepEqual(codes(`${selector} { --lr-theme-space-m: 1rem }`, 'a.css'), ['THEME_SCOPE_CSS_INPUT_REVIEW'], selector);
  }
  for (const selector of [':root', 'html', 'html.app', ':where(html)', '.lr-dark', "[data-lr-mode='dark']", '[ data-lr-theme-scope ]', '[data-lr-look] .light']) {
    assert.deepEqual(codes(`${selector} { --lr-theme-space-m: 1rem }`, 'a.css'), [], selector);
  }

  assert.equal(marks(`<div class="card" data-note="lr-dark" ${style}></div>`), 1);
  assert.equal(marks(`<div data-note="x data-lr-mode" ${style}></div>`), 1);
  assert.equal(marks(`<div class="card lr-dark" ${style}></div>`), 0);
  assert.equal(marks(`<div :data-lr-mode="mode" ${style}></div>`, 'a.vue'), 0);
  assert.equal(marks(`<div v-bind:style="{ '--lr-theme-space-m': size }"></div>`, 'a.vue'), 1);
  assert.equal(marks(`<div style={{ content: "}", "--lr-theme-space-m": "1rem" }} />`, 'a.tsx'), 1);
});

test('a theme-scope warning names the line and column of the authored file, whatever comments precede it', () => {
  const rule = '.card { --lr-theme-space-m: 1rem; }\n';
  const comment = '/* first\n   second\n*/ ';
  const position = (text, file) => {
    const [warning] = migrateThemeScopes(text, { file }).warnings;
    return [warning.line, warning.column];
  };
  assert.deepEqual(position('.card { color: red; }\r\n'.repeat(1000) + rule, 'a.css'), [1001, 9]);
  for (const file of ['a.css', 'a.scss']) assert.deepEqual(position(comment + rule, file), [3, 12], file);
  assert.deepEqual(position((comment + rule).replaceAll('\n', '\r\n'), 'a.css'), [3, 12]);
  assert.deepEqual(position(`<style>\n${comment}${rule}</style>`, 'a.html'), [4, 12]);
  assert.deepEqual(position(`const sheet = css\`\n${comment}${rule}\`;`, 'a.ts'), [4, 12]);
  assert.deepEqual(position("\n/* a\n b */ @import '@aceshooting/lyra-ui/theme.css';\n@import '@aceshooting/lyra-ui/tokens-root.css';", 'a.css'), [4, 10]);
});

test('a theme scope is reported as repeated only while its loop is open', () => {
  const style = 'style="--lr-theme-space-m: 1rem"';
  const repeated = (text, file) =>
    migrateThemeScopes(text, { file }).warnings.some((entry) => entry.warningCode === 'THEME_SCOPE_REPEATED_REVIEW');
  const far = 'x'.repeat(700);
  assert.equal(repeated(`html\`\${rows.map((row) => html\`<li>\${row}</li>\`)}<div ${style}></div>\``, 'a.ts'), false);
  assert.equal(repeated(`html\`\${rows.map((row) => html\`<p>${far}</p><li ${style}></li>\`)}\``, 'a.ts'), true);
  assert.equal(repeated(`<ul><li v-for="row in rows">a</li></ul><div ${style}></div>`, 'a.vue'), false);
  assert.equal(repeated(`<ul><li v-for="row in rows"><b ${style}></b></li></ul>`, 'a.vue'), true);
  assert.equal(repeated(`<li v-for="row in rows" ${style}></li>`, 'a.vue'), true);
  assert.equal(repeated(`{#each rows as row}<b ${style}></b>{/each}`, 'a.svelte'), true);
  assert.equal(repeated(`{#each rows as row}<b></b>{/each}<div ${style}></div>`, 'a.svelte'), false);
});

test('the immutable-collections rule skips commented-out code and still reads its context from comments', () => {
  const codes = (text) => migrateImmutableCollections(text, { file: 'a.ts' }).warnings.map((entry) => entry.line);
  assert.deepEqual(codes("import 'lr-kanban';\n// board.cards.push(card);\n/* board.cards = board.cards; */\n"), []);
  assert.deepEqual(codes('/** @param {LyraKanban} board */\nboard.cards.push(card);\n'), [2]);
  assert.deepEqual(codes("import 'lr-map';\n// map.center = home;\nmap.center = home; // lyra-migrate-reviewed: MAP_CENTER_REVIEW:center\n"), []);
});
