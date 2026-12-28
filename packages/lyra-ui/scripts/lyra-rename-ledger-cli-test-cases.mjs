import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildMigrationContract,
  migrateFiles,
  parseArgs,
  readExportDeprecations,
  readRenameLedger,
  unifiedDiff,
} from './migrate-wa.mjs';
import {
  checkedCompatibilityContext,
  checkedInventory,
  describeChanges,
  describeWarnings,
  fixture,
  fixtureDir,
  inventory,
  ledger,
  moduleMigrationFixture,
  packagedCli,
  readJson,
  run,
  scriptDir,
} from './lyra-rename-ledger-test-fixtures.mjs';

const migratePath = path.join(scriptDir, 'migrate-wa.mjs');

function scratchCopy(names) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-renames-'));
  const files = names.map((name) => {
    const target = path.join(scratch, name.replace('.input', ''));
    fs.copyFileSync(path.join(fixtureDir, name), target);
    return target;
  });
  return { scratch, files };
}

test('a DOM alias anywhere in the scanned set blocks default insertion everywhere, as for Lyra 7', () => {
  const { scratch, files } = scratchCopy(['component.input.html', 'component.input.ts']);
  try {
    const report = migrateFiles({ files, inventory, renameLedger: ledger, origin: 'lyra-v21', dryRun: true, cwd: scratch });
    assert.equal(report.origin, 'lyra-v21');
    assert.ok(!report.changes.some((entry) => entry.action === 'insert-default'), 'defaults must not be inserted anywhere');
    assert.ok(report.warnings.some((entry) => entry.file === 'component.html' && entry.warningCode === 'MAPPING_REVIEW_BLOCKED'));
    assert.ok(report.changes.some((entry) => entry.file === 'component.html' && entry.action === 'rewrite-attribute'), 'renames are never blocked');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('migrateFiles writes a stable report, honors dry-run, and returns a diff only on request', () => {
  const { scratch, files } = scratchCopy(['component.input.css', 'component.input.vue']);
  try {
    const reportPath = path.join(scratch, 'report.json');
    const before = files.map((file) => fs.readFileSync(file, 'utf8'));
    const dry = migrateFiles({
      files,
      inventory,
      renameLedger: ledger,
      origin: 'lyra-v21',
      dryRun: true,
      reportPath,
      cwd: scratch,
      collectDiff: true,
    });
    assert.deepEqual(files.map((file) => fs.readFileSync(file, 'utf8')), before);
    assert.equal(dry.filesChanged, 2);
    assert.equal(dry.summary.acknowledged, 3);
    assert.ok(!Object.hasOwn(dry.summary, 'skipped'), 'skipped is reported only when a version is known');
    assert.equal(dry.summary.rewrites, dry.changes.length);
    const { diff, ...reportWithoutDiff } = dry;
    assert.deepEqual(readJson(reportPath), reportWithoutDiff, 'the JSON report never embeds the diff');
    assert.ok(diff.length > 0);
    assert.match(dry.diff, /^--- a\/component\.css\n\+\+\+ b\/component\.css\n@@ /m);
    assert.match(dry.diff, /^-  --lr-panel-bg: #fafafa;\n\+  --lr-sample-panel-background: #fafafa;$/m);
    assert.throws(
      () => migrateFiles({ files, inventory, renameLedger: ledger, origin: 'lyra-v21', dryRun: true, cwd: path.join(scratch, 'nested'), collectDiff: true }),
      /--diff needs every target inside the working directory/,
    );
    const versioned = migrateFiles({ files, inventory, renameLedger: ledger, origin: 'lyra-v21', dryRun: true, cwd: scratch, lyraVersion: '21.1.0' });
    assert.equal(versioned.summary.skipped, 3);

    const applied = migrateFiles({ files, inventory, renameLedger: ledger, origin: 'lyra-v21', cwd: scratch });
    assert.ok(!Object.hasOwn(applied, 'diff'));
    assert.equal(fs.readFileSync(files[0], 'utf8'), fixture('component.expected.css'));
    assert.equal(fs.readFileSync(files[1], 'utf8'), fixture('component.expected.vue'));
    const rerun = migrateFiles({ files, inventory, renameLedger: ledger, origin: 'lyra-v21', cwd: scratch });
    assert.equal(rerun.filesChanged, 0);
    assert.deepEqual(rerun.changes, []);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('unifiedDiff emits minimal hunks with context and end-of-file markers', () => {
  const before = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', ''].join('\n');
  const after = ['a', 'B', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'K', 'new', ''].join('\n');
  assert.equal(
    unifiedDiff('x.txt', before, after),
    [
      '--- a/x.txt',
      '+++ b/x.txt',
      '@@ -1,5 +1,5 @@',
      ' a',
      '-b',
      '+B',
      ' c',
      ' d',
      ' e',
      '@@ -8,4 +8,5 @@',
      ' h',
      ' i',
      ' j',
      '-k',
      '+K',
      '+new',
      '',
    ].join('\n'),
  );
  assert.equal(
    unifiedDiff('y.txt', 'one\ntwo', 'one\ntwo\n'),
    ['--- a/y.txt', '+++ b/y.txt', '@@ -1,2 +1,2 @@', ' one', '-two', '\\ No newline at end of file', '+two', ''].join('\n'),
  );
  assert.equal(unifiedDiff('z.txt', 'same\n', 'same\n'), '');
});

test('unifiedDiff replaces a block without common lines in linear time', () => {
  const file = (line, count) => `head\n${`${line}\n`.repeat(count)}tail\n`;
  assert.equal(unifiedDiff('x.txt', file('old', 2), file('new', 1)),
    ['--- a/x.txt', '+++ b/x.txt', '@@ -1,4 +1,3 @@', ' head', '-old', '-old', '+new', ' tail', ''].join('\n'));
  // The edit search needs some 200 million frontier entries here and runs out of memory.
  const [before, after] = [file('old', 10_000), file('new', 10_000)];
  assert.equal(applyUnifiedDiff(before, unifiedDiff('x.txt', before, after)), after);
});

/** Applies a single-file unified diff, verifying every context and removed line on the way. */
function applyUnifiedDiff(original, patch) {
  const lines = original.split('\n');
  const terminated = lines.at(-1) === '';
  if (terminated) lines.pop();
  const records = lines.map((text, index) => ({ text, eol: index < lines.length - 1 || terminated }));
  const output = [];
  const patchLines = patch.split('\n').slice(2, -1);
  let cursor = 0;
  let previous = null;
  for (let index = 0; index < patchLines.length; index += 1) {
    const line = patchLines[index];
    const header = /^@@ -(\d+),(\d+) \+\d+,\d+ @@$/.exec(line);
    if (header) {
      const first = Number(header[2]) === 0 ? Number(header[1]) : Number(header[1]) - 1;
      while (cursor < first) output.push(records[cursor++]);
      previous = null;
      continue;
    }
    if (line.startsWith('\\')) {
      if (previous) previous.eol = false;
      continue;
    }
    const type = line[0];
    const text = line.slice(1);
    if (type !== '+') {
      assert.equal(records[cursor]?.text, text, `patch context must match line ${cursor + 1}`);
      cursor += 1;
    }
    previous = type === '-' ? null : { text, eol: true };
    if (previous) output.push(previous);
  }
  while (cursor < records.length) output.push(records[cursor++]);
  return output.map((record) => `${record.text}${record.eol ? '\n' : ''}`).join('');
}

test('git apply accepts diff paths containing whitespace, quotes, backslashes and Unicode', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-diff-paths-'));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: scratch }).status, 0);
    for (const file of ['space name.html', 'quote"name.html', 'back\\slash.html', 'tab\tname.html', 'line\nname.html', 'café.html']) {
      const original = 'before\n';
      const content = 'after\n';
      fs.writeFileSync(path.join(scratch, file), original);
      const applied = spawnSync('git', ['apply', '-'], {
        cwd: scratch, input: unifiedDiff(file, original, content), encoding: 'utf8',
      });
      assert.equal(applied.status, 0, `${JSON.stringify(file)}: ${applied.stderr}`);
      assert.equal(fs.readFileSync(path.join(scratch, file), 'utf8'), content);
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('unifiedDiff patches round-trip for seeded random edits, including end-of-file newlines', () => {
  let seed = 20260927;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let trial = 0; trial < 300; trial += 1) {
    const before = Array.from({ length: Math.floor(random() * 30) }, () => `line ${Math.floor(random() * 6)}`);
    const after = [];
    for (const line of before) {
      const roll = random();
      if (roll >= 0.15) after.push(roll < 0.3 ? `changed ${Math.floor(random() * 4)}` : line);
      if (random() < 0.1) after.push(`added ${Math.floor(random() * 3)}`);
    }
    const original = before.join('\n') + (before.length && random() < 0.8 ? '\n' : '');
    const content = after.join('\n') + (after.length && random() < 0.8 ? '\n' : '');
    const patch = unifiedDiff('random.txt', original, content);
    assert.equal(patch === '', original === content);
    if (patch) assert.equal(applyUnifiedDiff(original, patch), content, `trial ${trial}:\n${patch}`);
  }
});

test('the packaged v22 CLI gates module reviews and never applies a semantic theme rewrite', () => {
  const { records, renameLedger } = moduleMigrationFixture();
  const { scratch, invoke } = packagedCli(renameLedger, inventory, records.map((record) => ({ ...record, since: '22.0.0' })));
  try {
    const source = path.join(scratch, 'theme.ts');
    const input = "import { setLyraTheme } from '@aceshooting/lyra-ui/theme.js';\nsetLyraTheme({ mode: 'auto' });\n";
    fs.writeFileSync(source, input);
    const check = invoke('--origin=lyra-v22', '--check', '--lyra-version=23.0.0', source);
    assert.equal(check.status, 1);
    assert.match(check.stdout, /DEPRECATED_MODULE_REVIEW/);
    const preview = invoke('--origin=lyra-v22', '--diff', source);
    assert.equal(preview.status, 0);
    assert.equal(preview.stdout, '');
    assert.match(preview.stderr, /DEPRECATED_MODULE_REVIEW/);
    invoke('--origin=lyra-v22', source);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    fs.writeFileSync(source, '// lyra-migrate-reviewed: DEPRECATED_MODULE_REVIEW:setLyraTheme\n' + input);
    assert.equal(invoke('--origin=lyra-v22', '--check', source).status, 0);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the packaged CLI previews with --diff, gates with --check, applies, and clears acknowledged reports', () => {
  const { scratch, invoke } = packagedCli();
  try {
    const source = path.join(scratch, 'view.html');
    const input = [
      '<lr-sample-panel heading-text="Settings" arrow size="m"></lr-sample-panel>',
      '<div @lr-item-click=${onItem}></div>',
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const preview = invoke('--origin=lyra-v21', '--diff', source);
    assert.equal(preview.status, 0, preview.stderr);
    assert.equal(fs.readFileSync(source, 'utf8'), input, '--diff never writes');
    assert.equal(
      preview.stdout,
      [
        '--- a/view.html',
        '+++ b/view.html',
        '@@ -1,2 +1,2 @@',
        '-<lr-sample-panel heading-text="Settings" arrow size="m"></lr-sample-panel>',
        '+<lr-sample-panel heading="Settings" size="m"></lr-sample-panel>',
        ' <div @lr-item-click=${onItem}></div>',
        '',
      ].join('\n'),
      'stdout carries only the patch',
    );
    assert.match(preview.stderr, /No installed @aceshooting\/lyra-ui found under the working directory/);
    assert.match(preview.stderr, /1 file\(s\) scanned, 1 changed, 2 rewrite\(s\), 1 warning\(s\), 0 acknowledged\./);

    const early = invoke('--origin=lyra-v21', '--check', '--lyra-version=21.0.0', source);
    assert.equal(early.status, 0, early.stdout);
    assert.match(early.stdout, /Applying entries available in @aceshooting\/lyra-ui 21\.0\.0; 20 entries need a later release\./);

    const pending = invoke('--origin=lyra-v21', '--check', source);
    assert.equal(pending.status, 1);
    const applied = invoke('--origin=lyra-v21', source);
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(fs.readFileSync(source, 'utf8').split('\n')[0], '<lr-sample-panel heading="Settings" size="m"></lr-sample-panel>');
    const unreviewed = invoke('--origin=lyra-v21', '--check', source);
    assert.equal(unreviewed.status, 1, 'an unreviewed RENAME_REVIEW keeps the gate closed');
    assert.match(unreviewed.stdout, /warning RENAME_REVIEW/);

    fs.writeFileSync(
      source,
      fs.readFileSync(source, 'utf8').replace('<div @lr-item-click', '<!-- lyra-migrate-reviewed: RENAME_REVIEW:lr-item-click -->\n<div @lr-item-click'),
    );
    const reviewed = invoke('--origin=lyra-v21', '--check', source);
    assert.equal(reviewed.status, 0, reviewed.stdout);
    assert.match(reviewed.stdout, /0 warning\(s\), 1 acknowledged\./);
    assert.match(reviewed.stdout, /Migration check passed/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the checked-in lyra-v21 entries rewrite exact aliases and report every other retired name', () => {
  const checkedContract = buildMigrationContract(checkedInventory, { renameLedger: readRenameLedger(), compatibilityContext: checkedCompatibilityContext, exportDeprecations: readExportDeprecations() });
  const input = fixture('lyra-v21.input.html');
  const result = run(input, 'lyra-v21.html', checkedContract);
  assert.equal(result.content, fixture('lyra-v21.expected.html'));
  assert.deepEqual(describeChanges(result.changes), [
    '6:24 rewrite-attribute character-data -> char-data',
    '9:14 rewrite-attribute code-block-chrome -> code-block-header',
    '11:23 rewrite-attribute character-data -> char-data',
    '28:61 rewrite-event lr-before-media-download -> lr-media-download-request',
    '29:47 rewrite-property codeBlockChrome -> codeBlockHeader',
  ]);
  // Every retired name without an exact, reach-preserving replacement is reported instead: the
  // lr-sparkline and lr-split-panel part aliases (their canonical parts are shared with other
  // components), the unprefixed --line-width replacement, attr="*" (it replaces attributeFilter),
  // fixed-width geometry, the lr-geojson-view tag, lr-stat's unnamed icon and lr-menu content. A
  // listener whose receiver already listens to the new name with the same handler is reported
  // too: renamed, the DOM would drop one of the two identical registrations.
  assert.deepEqual(describeWarnings(result.warnings), [
    '3:22 DEPRECATED_MEMBER_REVIEW area',
    '4:24 DEPRECATED_MEMBER_REVIEW split-panel',
    '5:18 DEPRECATED_MEMBER_REVIEW --lr-sparkline-stroke-width',
    '7:18 DEPRECATED_MEMBER_REVIEW --lr-icon-fixed-width',
    '10:19 RENAME_CONFLICT_REVIEW code-block-chrome',
    '11:38 DEPRECATED_MEMBER_REVIEW attributes',
    '14:22 DEPRECATED_MEMBER_REVIEW fixed-width',
    '15:2 DEPRECATED_MEMBER_REVIEW lr-geojson-view',
    '17:4 DEPRECATED_MEMBER_REVIEW ',
    '23:4 DEPRECATED_CONTENT_REVIEW div',
    '33:26 RENAME_CONFLICT_REVIEW lr-before-media-download',
  ]);
  const messageOf = (member) => result.warnings.find((entry) => entry.upstreamMember === member)?.message ?? '';
  // The report quotes the record's usage, so the usage must be the whole instruction: attr="*"
  // would replace an attributeFilter, and a fixed-width box or stroke keeps the author's value.
  assert.match(
    messageOf('attributes'),
    /The lr-mutation-observer attribute attributes was removed in 23\.0\.0; migrate to attr="\*" \(or just remove it where attr, attr-old-value or a non-empty attributeFilter is also set\) by hand\./,
  );
  assert.match(messageOf('fixed-width'), /migrate to inline-size: var\(--lr-size-1-5em\) on that icon \(or the --lr-icon-fixed-width value it used\) by hand/);
  assert.match(messageOf('--lr-icon-fixed-width'), /migrate to inline-size \(the same value, on the fixed-width icons only\) by hand/);
  assert.match(messageOf('--lr-sparkline-stroke-width'), /migrate to --line-width \(the same value, declared on lr-sparkline itself\) by hand/);
  assert.match(messageOf('split-panel'), /migrate to ::part\(base\) by hand/);
  assert.match(messageOf('div'), /<div> in the default slot of lr-menu: Only items, labels and separators belong in the menu list/);
  assert.match(messageOf('lr-before-media-download'), /already listens to lr-media-download-request with this same handler; .*run once per activation instead of twice/);

  const rerun = run(result.content, 'lyra-v21.html', checkedContract);
  assert.equal(rerun.content, result.content, 'a rerun is byte-identical');
  assert.deepEqual(rerun.changes, []);
  assert.deepEqual(
    rerun.warnings.map((entry) => `${entry.warningCode} ${entry.upstreamMember}`),
    result.warnings.map((entry) => `${entry.warningCode} ${entry.upstreamMember}`),
  );

  // Before the release that ships these records, a known 21.0.0 install withholds every entry.
  const released = buildMigrationContract(checkedInventory, { renameLedger: readRenameLedger(), compatibilityContext: checkedCompatibilityContext, exportDeprecations: readExportDeprecations(), lyraVersion: '21.0.0' });
  const early = run(input, 'lyra-v21.html', released);
  assert.equal(early.content, input);
  assert.deepEqual(early.warnings, []);
});

test('a listener is reported, not renamed, where its receiver already listens to the new name with the same handler', () => {
  const checkedContract = buildMigrationContract(checkedInventory, { renameLedger: readRenameLedger(), compatibilityContext: checkedCompatibilityContext, exportDeprecations: readExportDeprecations() });
  const source = [
    "card.addEventListener('lr-media-download-request', onDownload);",
    "card.addEventListener('lr-before-media-download', onDownload);",
    "card.removeEventListener('lr-before-media-download', onDownload);",
    "other.addEventListener('lr-before-media-download', onDownload);",
    "card.addEventListener('lr-before-media-download', onOther);",
    "card.addEventListener('lr-before-media-download', (event) => onDownload(event));",
    "document.querySelector('lr-media-card').addEventListener('lr-media-download-request', this.onDownload);",
    "document.querySelector('lr-media-card')?.addEventListener('lr-before-media-download', this.onDownload);",
    "// card.addEventListener('lr-media-download-request', commented);",
    "card.addEventListener('lr-before-media-download', commented);",
    '',
  ].join('\n');
  const result = run(source, 'listeners.ts', checkedContract);
  // Both names fire from one activation, so today onDownload runs twice. Renamed, the second
  // identical registration would be dropped by the DOM and the handler would run once, and the
  // matching removeEventListener must stay paired with its add.
  assert.deepEqual(describeWarnings(result.warnings), [
    '2:24 RENAME_CONFLICT_REVIEW lr-before-media-download',
    '3:27 RENAME_CONFLICT_REVIEW lr-before-media-download',
    '8:60 RENAME_CONFLICT_REVIEW lr-before-media-download',
  ]);
  assert.match(result.warnings[0].message, /^This receiver already listens to lr-media-download-request with this same handler;/);
  assert.match(result.warnings[2].message, /^This lr-media-card already listens to lr-media-download-request with this same handler;/);
  // Another receiver, another handler, or a function expression (a new function on every call)
  // registers a distinct listener, and a commented-out call registers nothing, so those move.
  assert.deepEqual(describeChanges(result.changes), [
    '4:25 rewrite-event lr-before-media-download -> lr-media-download-request',
    '5:24 rewrite-event lr-before-media-download -> lr-media-download-request',
    '6:24 rewrite-event lr-before-media-download -> lr-media-download-request',
    '10:24 rewrite-event lr-before-media-download -> lr-media-download-request',
  ]);
});

test('the repository CLI accepts --origin=lyra-v21 with the checked-in ledger', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-renames-repo-cli-'));
  try {
    const source = path.join(scratch, 'view.html');
    const input = '<lr-popover placement="top"></lr-popover>\n';
    fs.writeFileSync(source, input);
    const result = spawnSync(process.execPath, [migratePath, '--origin=lyra-v21', '--check', source], {
      cwd: scratch,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Migration check passed/);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.deepEqual(parseArgs(['--diff', '--origin=lyra-v21', '--lyra-version=22.1.0', 'src']), {
      check: false,
      diff: true,
      dryRun: true,
      help: false,
      extensions: parseArgs(['src']).extensions,
      lyraVersion: '22.1.0',
      origin: 'lyra-v21',
      report: null,
      rule: null,
      targets: ['src'],
    });
    assert.throws(() => parseArgs(['--origin=lyra-v20', 'src']), /Unknown migration origin: lyra-v20/);
    assert.throws(() => parseArgs(['--lyra-version=latest', 'src']), /--lyra-version needs a version/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
