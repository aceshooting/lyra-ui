import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MIGRATION_ORIGINS,
  MIGRATION_REPORT_SCHEMA_VERSION,
  buildMigrationContract,
  collectFiles,
  migrateFiles,
  migrateRuleFiles,
  migrateText,
  parseArgs,
  readExportDeprecations,
  readRenameLedger,
} from './migrate-wa.mjs';
import { buildMigrationRuntime } from './build-migration-runtime.mjs';
import { MIGRATION_CONTRACT_FILE, encodeMigrationContract } from './packed-migration-contract.mjs';
import {
  checkedCompatibilityContext,
  checkedInventory,
  checkedMigrationContract,
  fixture,
  inventory,
  migratePath,
  scriptDir,
} from './migrate-wa-test-fixtures.mjs';

// Reuse a packaged runtime unless the test needs a custom install directory.
let packagedCliDirectory;

function packagedCli(directory) {
  if (directory) {
    buildMigrationRuntime(scriptDir, directory);
    fs.writeFileSync(path.join(directory, MIGRATION_CONTRACT_FILE), encodeMigrationContract(checkedMigrationContract));
    return path.join(directory, 'migrate-wa.mjs');
  }
  if (!packagedCliDirectory) {
    packagedCliDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-packaged-cli-'));
    process.once('exit', () => fs.rmSync(packagedCliDirectory, { recursive: true, force: true }));
    packagedCli(packagedCliDirectory);
  }
  return path.join(packagedCliDirectory, 'migrate-wa.mjs');
}

test('directory targets include standalone CSS in the default scan set', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-css-directory-v8-'));
  try {
    const stylesheet = path.join(scratch, 'component.css');
    const source = path.join(scratch, 'registration.ts');
    fs.writeFileSync(stylesheet, 'wa-widget { color: var(--wa-old-color); }\n');
    fs.writeFileSync(source, "import '@awesome.me/webawesome/dist/components/widget/widget.js';\n");
    fs.writeFileSync(path.join(scratch, 'ignored.txt'), 'wa-widget {}\n');

    const files = collectFiles([scratch], parseArgs([scratch]).extensions);
    assert.deepEqual(files, [stylesheet, source].sort());
    const report = migrateFiles({ files, inventory, cwd: scratch });
    assert.equal(report.filesChanged, 2);
    assert.equal(fs.readFileSync(stylesheet, 'utf8'), 'lr-widget { color: var(--lr-new-color); }\n');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a file that is not UTF-8 is reported and keeps its bytes in every mode', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-encoding-'));
  try {
    const files = ['latin.html', 'utf8.html'].map((name) => path.join(scratch, name));
    const text = '\ufeff<wa-widget old-attribute>M\xfcller</wa-widget><lr-card style="--lr-theme-color-brand: red"></lr-card>\n';
    const bytes = Buffer.from(text.slice(1), 'latin1');
    const registration = path.join(scratch, 'registration.ts');
    fs.writeFileSync(registration, "import '@awesome.me/webawesome/dist/components/widget/widget.js';\n");
    for (const mode of [{}, { origin: 'lyra-v38' }, { rule: 'theme-scopes' }]) {
      fs.writeFileSync(files[0], bytes);
      fs.writeFileSync(files[1], text);
      const args = { files: [...files, registration], cwd: scratch, collectDiff: true };
      const report = mode.rule ? migrateRuleFiles({ ...args, ...mode }) : migrateFiles({ ...args, ...mode, inventory: mode.origin ? checkedInventory : inventory,
        renameLedger: mode.origin ? readRenameLedger() : null, exportDeprecations: mode.origin ? readExportDeprecations() : [], compatibilityContext: mode.origin ? checkedCompatibilityContext : null });
      assert.ok(fs.readFileSync(files[0]).equals(bytes));
      assert.deepEqual(report.warnings.filter((entry) => entry.file === 'latin.html').map((entry) => entry.warningCode), ['FILE_ENCODING_REVIEW']);
      assert.doesNotMatch(report.diff, /latin\.html/);
      const kept = fs.readFileSync(files[1], 'utf8');
      assert.ok(kept.startsWith('\ufeff') && kept.includes('M\xfcller'));
      if (!mode.origin && !mode.rule) assert.match(kept, /<lr-widget/);
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the retired lyra-v7 profile is rejected', () => {
  assert.throws(() => parseArgs(['--origin=lyra-v7', 'src']), /Unknown migration origin/);
});

test('the default migration mode never scans or warns about existing lr-* markup', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "import '@aceshooting/lyra-ui/components/lr-popup.js';",
    '<lr-popup></lr-popup>',
    '<lr-popover></lr-popover>',
    '<lr-tooltip></lr-tooltip>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'already-lyra.html' });
  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('CLI argument parsing includes check mode, dry-run, and a stable report target', () => {
  assert.deepEqual(parseArgs(['--check', '--origin=lyra-v21', '--report=out/report.json', '--ext=.ts,vue', '--', 'src']), {
    check: true,
    diff: false,
    dryRun: true,
    help: false,
    extensions: new Set(['ts', 'vue']),
    lyraVersion: null,
    origin: 'lyra-v21',
    report: 'out/report.json',
    rule: null,
    targets: ['src'],
  });
  assert.throws(() => parseArgs(['--origin=lyra-v6', 'src']), /Unknown migration origin/);
});

test('CLI --check is non-mutating and exits nonzero until the migration is clean', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-check-v8-'));
  try {
    const source = path.join(scratch, 'component.ts');
    const input = [
      `import '@shoelace-style/shoelace/dist/components/animation/animation.js';`,
      `document.body.innerHTML = '<sl-animation></sl-animation>';`,
      '',
    ].join('\n');
    fs.writeFileSync(source, input);
    const invoke = (...args) =>
      spawnSync(process.execPath, [packagedCli(), ...args], { cwd: scratch, encoding: 'utf8' });

    const pending = invoke('--check', source);
    assert.equal(pending.status, 1, pending.stderr);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.match(pending.stdout, /Migration check failed:/);

    const applied = invoke(source);
    assert.equal(applied.status, 0, applied.stderr);
    const clean = invoke('--check', source);
    assert.equal(clean.status, 0, clean.stderr);
    assert.match(clean.stdout, /Migration check passed:/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('CLI --check remains nonzero when registration closure is unresolved', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-check-registration-v8-'));
  try {
    const source = path.join(scratch, 'component.html');
    const input = '<wa-accordion-item>Panel</wa-accordion-item>\n';
    fs.writeFileSync(source, input);
    const result = spawnSync(process.execPath, [migratePath, '--check', source], {
      cwd: scratch,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1, result.stderr);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.match(result.stdout, /REGISTRATION_CLOSURE_REQUIRED/);
    assert.match(result.stdout, /Migration check failed:/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('migrateFiles writes a stable location-aware JSON report and honors dry-run', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-v8-'));
  try {
    const source = path.join(scratch, 'component.html');
    const registration = path.join(scratch, 'registration.ts');
    const reportPath = path.join(scratch, 'report.json');
    const input = fixture('component.input.html');
    const expected = fixture('component.expected.html');
    fs.writeFileSync(source, input);
    fs.writeFileSync(
      registration,
      "import '@awesome.me/webawesome/dist/components/widget/widget.js';\n",
    );

    const dryReport = migrateFiles({
      files: [source, registration],
      inventory,
      dryRun: true,
      reportPath,
      cwd: scratch,
    });
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.equal(dryReport.schemaVersion, MIGRATION_REPORT_SCHEMA_VERSION);
    assert.equal(dryReport.origin, null);
    assert.equal(dryReport.dryRun, true);
    assert.equal(dryReport.filesScanned, 2);
    assert.equal(dryReport.filesChanged, 2);
    assert.ok(dryReport.changes.length > 0);
    assert.equal(dryReport.warnings.length, 0);
    assert.deepEqual(Object.keys(dryReport.changes[0]), [
      'file',
      'line',
      'column',
      'origin',
      'upstreamTag',
      'upstreamMember',
      'action',
      'target',
      'warningCode',
      'message',
    ]);
    assert.deepEqual(JSON.parse(fs.readFileSync(reportPath, 'utf8')), dryReport);

    const applied = migrateFiles({ files: [source, registration], inventory, dryRun: false, cwd: scratch });
    assert.equal(fs.readFileSync(source, 'utf8'), expected);
    assert.equal(applied.filesChanged, 2);

    const rerun = migrateFiles({ files: [source, registration], inventory, dryRun: false, cwd: scratch });
    assert.equal(rerun.filesChanged, 0);
    assert.deepEqual(rerun.changes, []);
    assert.deepEqual(rerun.warnings, []);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the public CLI dry-runs, reports, applies, and remains idempotent', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-cli-v8-'));
  try {
    const source = path.join(scratch, 'component.ts');
    const reportPath = path.join(scratch, 'report.json');
    const input = [
      `import '@shoelace-style/shoelace/dist/components/animation/animation.js';`,
      `document.body.innerHTML = '<sl-animation></sl-animation>';`,
      '',
    ].join('\n');
    const expected = [
      `import '@aceshooting/lyra-ui/components/lr-animation.js';`,
      `document.body.innerHTML = '<lr-animation></lr-animation>';`,
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const invoke = (...args) =>
      spawnSync(process.execPath, [packagedCli(), ...args], {
        cwd: scratch,
        encoding: 'utf8',
      });
    const dry = invoke('--dry-run', `--report=${reportPath}`, source);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /1 file\(s\) scanned, 1 changed, 3 rewrite\(s\), 1 warning\(s\)\./);
    assert.match(dry.stdout, /Dry run only -- no source files were written\./);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    const dryReport = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    assert.equal(dryReport.dryRun, true);
    assert.equal(dryReport.filesChanged, 1);

    const applied = invoke(source);
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(fs.readFileSync(source, 'utf8'), expected);

    const rerun = invoke(source);
    assert.equal(rerun.status, 0, rerun.stderr);
    assert.match(rerun.stdout, /1 file\(s\) scanned, 0 changed, 0 rewrite\(s\), 0 warning\(s\)\./);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the public CLI rejects the retired local-default profile without editing source', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-retired-profile-'));
  try {
    const source = path.join(scratch, 'local.html');
    const input = '<lr-tooltip></lr-tooltip>\n';
    fs.writeFileSync(source, input);
    const result = spawnSync(process.execPath, [packagedCli(), '--origin=lyra-v7', source], { cwd: scratch, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown migration origin: lyra-v7/);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

// The published bin is reached through node_modules/.bin, and under pnpm the package directory is
// a symlink into the virtual store. The entry guard compared raw paths, so argv[1] (the symlinked
// path) never equalled import.meta.url (the realpath) and run() silently never executed: no output,
// no rewrites, no report -- and exit 0, which made the documented `--check` CI gate pass
// unconditionally. A gate that cannot fail is worse than no gate, so this asserts the guard is
// symlink-tolerant by invoking the CLI through a symlink that mimics that layout.
test('runs when invoked through a symlinked path, as a pnpm bin shim does', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-symlink-'));
  try {
    const store = path.join(scratch, 'store', 'lyra-ui', 'dist', 'cli');
    fs.mkdirSync(store, { recursive: true });
    packagedCli(store);

    const linkDir = path.join(scratch, 'linked');
    fs.symlinkSync(path.join(scratch, 'store', 'lyra-ui'), linkDir, 'dir');
    const throughLink = path.join(linkDir, 'dist', 'cli', 'migrate-wa.mjs');
    assert.notEqual(
      fs.realpathSync(throughLink),
      throughLink,
      'the fixture must actually go through a symlink, or it proves nothing',
    );

    const help = spawnSync(process.execPath, [throughLink, '--help'], { encoding: 'utf8' });
    assert.notEqual(
      help.stdout.trim(),
      '',
      'the CLI must produce output when reached through a symlink',
    );

    const target = path.join(scratch, 'app');
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'a.html'), '<wa-button>Go</wa-button>\n', 'utf8');
    const check = spawnSync(process.execPath, [throughLink, '--check', target], {
      encoding: 'utf8',
    });
    assert.equal(
      check.status,
      1,
      `--check must still fail through a symlink, or the CI gate is inert: ${check.stdout}${check.stderr}`,
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('trailing ** and root-anchored globs select files, and an empty --ext is an error', () => {
  const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-globs-')));
  try {
    fs.mkdirSync(path.join(scratch, 'src', 'deep'), { recursive: true });
    for (const name of ['src/a.ts', 'src/deep/b.html', 'src/deep/logo.png']) fs.writeFileSync(path.join(scratch, name), '');
    const { extensions: defaults } = parseArgs(['x']);
    const relative = (pattern) => collectFiles([`${scratch}/${pattern}`], defaults).map((file) => path.relative(scratch, file));
    assert.deepEqual(relative('src/**'), ['src/a.ts', 'src/deep/b.html']);
    assert.deepEqual(relative('**/*.html'), ['src/deep/b.html']);
    assert.deepEqual(relative('src/**/*.ts'), ['src/a.ts']);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  const opened = [];
  const readdir = fs.readdirSync;
  fs.readdirSync = (directory) => { opened.push(directory); return []; };
  try {
    collectFiles(['/*.ts'], new Set(['ts']));
  } finally {
    fs.readdirSync = readdir;
  }
  assert.deepEqual(opened, [path.resolve('/')]);
  for (const value of ['--ext=', '--ext= , .']) assert.throws(() => parseArgs([value, 'src']), /--ext requires/);
  assert.deepEqual([...parseArgs(['--ext=.TS,css', 'src']).extensions], ['ts', 'css']);
});

test('every --origin profile documented in plugins/lyra-ui and authored migration docs is accepted by the CLI and listed in --help', () => {
  const help = spawnSync(process.execPath, [packagedCli(), '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.ok(MIGRATION_ORIGINS.includes('lyra-v38'), 'MIGRATION_ORIGINS must include lyra-v38');
  assert.equal(parseArgs(['--origin=lyra-v38', 'src']).origin, 'lyra-v38');
  assert.match(help.stdout, /--origin=[^\n]*lyra-v38/);
  assert.match(help.stdout, /--origin=lyra-v38\s+migrate names/);
  assert.throws(
    () => parseArgs(['--origin=lyra-v999', 'src']),
    /Unknown migration origin: lyra-v999\. Supported origins: .*lyra-v38/,
  );

  const repoRoot = path.resolve(scriptDir, '..', '..', '..');
  const collectMarkdown = (dir) => {
    const found = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) found.push(...collectMarkdown(full));
      else if (entry.isFile() && entry.name.endsWith('.md')) found.push(full);
    }
    return found;
  };
  const docFiles = [
    ...collectMarkdown(path.join(repoRoot, 'plugins', 'lyra-ui')),
    ...collectMarkdown(path.join(repoRoot, 'packages', 'lyra-ui', 'llms', 'shared')),
    path.join(repoRoot, 'packages', 'lyra-ui', 'llms', '00-llms-txt-intro.md'),
    path.join(repoRoot, 'packages', 'lyra-ui', 'llms', '00-preamble.md'),
  ].filter((file) => fs.existsSync(file));

  const referencedOrigins = new Set();
  for (const file of docFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const match of content.matchAll(/--origin=([a-z0-9-]+)(?![a-z0-9*-])/g)) {
      const origin = match[1];
      referencedOrigins.add(origin);
      assert.ok(
        MIGRATION_ORIGINS.includes(origin),
        `${path.relative(repoRoot, file)} references unsupported --origin=${origin} (supported: ${MIGRATION_ORIGINS.join(', ')})`,
      );
      assert.equal(parseArgs([`--origin=${origin}`, 'src']).origin, origin);
      assert.ok(
        help.stdout.includes(`--origin=${origin}`),
        `migrate-wa --help is missing documented --origin=${origin} referenced by ${path.relative(repoRoot, file)}`,
      );
    }
  }
  assert.ok(referencedOrigins.has('lyra-v38'), 'expected plugin/docs references to include lyra-v38');
});

test('the report never replaces a scanned file, whatever name it is given', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-report-'));
  try {
    const source = path.join(scratch, 'src', 'report.ts');
    const text = 'export const count = 1;\n';
    fs.mkdirSync(path.dirname(source));
    fs.writeFileSync(source, text);
    fs.symlinkSync(source, path.join(scratch, 'linked.json'));
    fs.linkSync(source, path.join(scratch, 'hard.json'));
    const invoke = (...args) => spawnSync(process.execPath, [packagedCli(), ...args], { cwd: scratch, encoding: 'utf8' });
    for (const mode of [['--rule=immutable-collections', '--check'], ['--origin=lyra-v38', '--check'], []]) {
      for (const report of ['src/report.ts', 'linked.json', 'hard.json']) {
        const result = invoke(...mode, `--report=${report}`, 'src');
        assert.equal(result.status, 1, `${mode} ${report}`);
        assert.match(result.stderr, /--report would overwrite the scanned file/);
        assert.equal(fs.readFileSync(source, 'utf8'), text);
      }
    }
    fs.writeFileSync(path.join(scratch, 'report.json'), 'an earlier report');
    assert.equal(invoke('--check', '--report=report.json', 'src').status, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(scratch, 'report.json'), 'utf8')).filesScanned, 1);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('directory targets include .mts and .cts, and a pattern opens no directory below its depth', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-depth-'));
  const readdir = fs.readdirSync;
  try {
    for (const file of ['a.mts', 'b.cts', 'c.ts', 'one/d.ts', 'one/two/e.ts']) {
      fs.mkdirSync(path.dirname(path.join(scratch, file)), { recursive: true });
      fs.writeFileSync(path.join(scratch, file), '');
    }
    const { extensions } = parseArgs(['src']);
    const found = (target) => collectFiles([path.join(scratch, target)], extensions).map((file) => path.relative(scratch, file).split(path.sep).join('/'));
    assert.deepEqual(found('.'), ['a.mts', 'b.cts', 'c.ts', 'one/d.ts', 'one/two/e.ts']);
    const opened = [];
    fs.readdirSync = (directory, options) => { opened.push(path.relative(scratch, directory)); return readdir(directory, options); };
    assert.deepEqual(found('*.ts'), ['c.ts']);
    assert.deepEqual(opened.splice(0), ['']);
    assert.deepEqual(found('*/*.ts'), ['one/d.ts']);
    assert.deepEqual(opened.splice(0), ['', 'one']);
    assert.deepEqual(found('**/*.ts'), ['c.ts', 'one/d.ts', 'one/two/e.ts']);
  } finally {
    fs.readdirSync = readdir;
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
