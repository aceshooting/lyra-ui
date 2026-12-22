import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkUsage, parsePeersMarkdown, scanMarkupTags } from './check-usage.mjs';

const cli = fileURLToPath(new URL('./lyra-ui.mjs', import.meta.url));

function runCli(cwd, ...args) {
  return spawnSync(process.execPath, [cli, 'check-usage', ...args], { cwd, encoding: 'utf8' });
}

test('flags unknown <lr-*> tags and unknown attributes while allowing valid HTML, ARIA, data-*, and framework bindings', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src', 'node_modules'), { recursive: true });
  mkdirSync(join(cwd, 'dist'), { recursive: true });

  writeFileSync(
    join(cwd, 'src', 'page.html'),
    [
      '<!-- <lr-ignored-comment bad-attr="1"></lr-ignored-comment> -->',
      '<lr-button id="save" class="primary" style="color: red" slot="footer" part="cta" aria-label="Save" data-testid="save" variant="brand" size="m" disabled>Save</lr-button>',
      '<lr-bu' + 'ton variant="brand">Typo tag</lr-bu' + 'ton>',
      '<lr-button varint="brand" completely-bogus="1">Typo attr</lr-button>',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'src', 'view.ts'),
    [
      '// <lr-commented-out foo="bar"></lr-commented-out>',
      'export const tpl = html`',
      '  <lr-button .value=${1 > 0 ? "ok" : "no"} @click=${onClick} ?disabled=${isOff} ${ref(el)} variant="neutral">OK</lr-button>',
      '  <lr-button ?dis' + 'baled=${isOff}>Typo bool binding</lr-button>',
      '`;',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'src', 'react.tsx'),
    [
      'export function Panel(props: Record<string, unknown>) {',
      '  return <lr-button className="x" onClick={handler} variant="brand" tabIndex={0} {...props}>Go</lr-button>;',
      '}',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'src', 'widget.vue'),
    '<template><lr-button v-if="ok" :variant="v" @click="save" size="s">Vue</lr-button></template>\n',
  );
  writeFileSync(
    join(cwd, 'src', 'widget.svelte'),
    '<lr-button on:click={save} class:active={isActive} bind:this={el} variant="brand">Svelte</lr-button>\n',
  );
  writeFileSync(
    join(cwd, 'src', 'page.astro'),
    '<lr-button variant="brand" size="l">Astro</lr-button>\n',
  );
  writeFileSync(join(cwd, 'src', 'node_modules', 'vendor.html'), '<lr-vendor-unknown></lr-vendor-unknown>\n');
  writeFileSync(join(cwd, 'dist', 'bundle.js'), 'html`<lr-dist-unknown></lr-dist-unknown>`\n');

  const result = runCli(cwd, '--json');
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.summary.files, 6);
  assert.equal(report.summary.findings, 4);
  assert.deepEqual(
    report.findings.map((f) => ({ file: f.file, rule: f.rule, tag: f.tag, attribute: f.attribute })),
    [
      { file: 'src/page.html', rule: 'unknown-tag', tag: 'lr-bu' + 'ton', attribute: undefined },
      { file: 'src/page.html', rule: 'unknown-attribute', tag: 'lr-button', attribute: 'varint' },
      { file: 'src/page.html', rule: 'unknown-attribute', tag: 'lr-button', attribute: 'completely-bogus' },
      { file: 'src/view.ts', rule: 'unknown-attribute', tag: 'lr-button', attribute: 'dis' + 'baled' },
    ],
  );
  assert.match(report.findings[0].message, /Did you mean <lr-button>\?/);
  assert.match(report.findings[1].message, /Did you mean "variant"\?/);
  assert.match(report.findings[3].message, /Did you mean "disabled"\?/);
});

test('reports deprecated tags and attributes from component-metadata.json', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-deprecated-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const metadataPath = join(cwd, 'component-metadata.json');
  writeFileSync(
    metadataPath,
    JSON.stringify({
      deprecations: [
        { tag: 'lr-badge', kind: 'tag', description: 'Legacy tag.', replacement: 'lr-tag' },
        { tag: 'lr-button', kind: 'attribute', name: 'pill', description: 'Legacy attribute.', replacement: 'appearance' },
      ],
    }),
  );
  writeFileSync(
    join(cwd, 'app.html'),
    '<lr-badge>New</lr-badge>\n<lr-button pill variant="brand">Save</lr-button>\n',
  );

  const report = checkUsage(['app.html'], { cwd, metadataPath });
  assert.equal(report.summary.findings, 2);
  assert.deepEqual(
    report.findings.map((f) => ({ rule: f.rule, severity: f.severity, tag: f.tag, attribute: f.attribute })),
    [
      { rule: 'deprecated-tag', severity: 'warning', tag: 'lr-badge', attribute: undefined },
      { rule: 'deprecated-attribute', severity: 'warning', tag: 'lr-button', attribute: 'pill' },
    ],
  );
  assert.match(report.findings[0].message, /Use lr-tag instead\./);
  assert.match(report.findings[1].message, /Use appearance instead\./);
});

test('--check-imports verifies direct, transitive, autoloader, and all.js registrations', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-imports-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'), { recursive: true });

  writeFileSync(
    join(cwd, 'src', 'app.ts'),
    [
      "import '@aceshooting/lyra-ui/components/lr-table.js';",
      'export const view = html`',
      '  <lr-table></lr-table>',
      '  <lr-pagination></lr-pagination>',
      '  <lr-button variant="brand">Missing import</lr-button>',
      '`;',
    ].join('\n'),
  );

  const missing = runCli(cwd, '--check-imports', '--json', 'src');
  assert.equal(missing.status, 1, missing.stderr);
  const missingReport = JSON.parse(missing.stdout);
  // lr-pagination is transitively registered by lr-table.js via registrations.json, so only lr-button is missing.
  assert.deepEqual(
    missingReport.findings.map((f) => ({ rule: f.rule, tag: f.tag })),
    [{ rule: 'missing-import', tag: 'lr-button' }],
  );

  writeFileSync(
    join(cwd, 'src', 'register.ts'),
    "import '@aceshooting/lyra-ui/components/lr-button.js';\n",
  );
  const directOk = runCli(cwd, '--check-imports', 'src');
  assert.equal(directOk.status, 0, directOk.stderr);

  writeFileSync(
    join(cwd, 'src', 'register.ts'),
    "import '@aceshooting/lyra-ui/autoloader.js';\n",
  );
  const autoloaderOk = runCli(cwd, '--check-imports', 'src');
  assert.equal(autoloaderOk.status, 0, autoloaderOk.stderr);

  writeFileSync(
    join(cwd, 'src', 'register.ts'),
    "import '@aceshooting/lyra-ui/all.js';\n",
  );
  const allOk = runCli(cwd, '--check-imports', 'src');
  assert.equal(allOk.status, 0, allOk.stderr);
});

test('--check-peers flags missing optional peers and respects (or ...) alternatives', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-peers-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'), { recursive: true });

  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'consumer-app', dependencies: { '@aceshooting/lyra-ui': '^38.0.0' } }),
  );
  writeFileSync(
    join(cwd, 'src', 'docs.html'),
    [
      '<lr-button variant="brand">OK</lr-button>',
      '<lr-pdf-viewer></lr-pdf-viewer>',
      '<lr-spreadsheet-viewer></lr-spreadsheet-viewer>',
    ].join('\n'),
  );

  const missing = runCli(cwd, '--check-peers', '--json', 'src');
  assert.equal(missing.status, 1, missing.stderr);
  const missingReport = JSON.parse(missing.stdout);
  assert.deepEqual(
    missingReport.findings.map((f) => ({ rule: f.rule, tag: f.tag })),
    [
      { rule: 'missing-peer', tag: 'lr-pdf-viewer' },
      { rule: 'missing-peer', tag: 'lr-spreadsheet-viewer' },
    ],
  );

  // Installing only `fflate` without `saxes` does not satisfy `xlsx` or (`fflate` + `saxes`).
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'consumer-app', dependencies: { 'pdfjs-dist': '^6.0.0', fflate: '^0.8.4' } }),
  );
  const partial = runCli(cwd, '--check-peers', '--json', 'src');
  assert.equal(partial.status, 1, partial.stderr);
  assert.deepEqual(
    JSON.parse(partial.stdout).findings.map((f) => f.tag),
    ['lr-spreadsheet-viewer'],
  );

  // Installing `fflate` + `saxes` satisfies the alternative without needing `xlsx`.
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'consumer-app', dependencies: { 'pdfjs-dist': '^6.0.0', fflate: '^0.8.4', saxes: '^6.0.0' } }),
  );
  const satisfied = runCli(cwd, '--check-peers', 'src');
  assert.equal(satisfied.status, 0, satisfied.stderr);
});

test('supports --quiet, --help, and exit code 2 on usage errors', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-cli-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, 'clean.html'), '<lr-button variant="brand">Clean</lr-button>\n');

  const help = runCli(cwd, '--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: lyra-ui check-usage/);

  const quietClean = runCli(cwd, '--quiet', 'clean.html');
  assert.equal(quietClean.status, 0, quietClean.stderr);
  assert.equal(quietClean.stdout, '');

  const badOption = runCli(cwd, '--bogus');
  assert.equal(badOption.status, 2);
  assert.match(badOption.stderr, /Unknown option --bogus/);

  const noMatch = runCli(cwd, 'nonexistent/**/*.html');
  assert.equal(noMatch.status, 2);
  assert.match(noMatch.stderr, /No source files matched/);
});

test('parsePeersMarkdown deduplicates symmetric (or ...) alternative rows', () => {
  const sample = [
    '| Peer | Range | Needed by |',
    '|---|---|---|',
    '| `@aceshooting/lyra-map` | `^2.0.0` | `lr-map` (or `maplibre-gl`) |',
    '| `maplibre-gl` | `>=5 <7` | `lr-map` (or `@aceshooting/lyra-map`) |',
    '| `qrcode` | `^1.5.4` | `lr-qr-code` |',
  ].join('\n');
  const parsed = parsePeersMarkdown(sample, new Set(['@aceshooting/lyra-map', 'maplibre-gl', 'qrcode']));
  assert.equal(parsed.get('lr-map').length, 1);
  assert.deepEqual(parsed.get('lr-qr-code'), [[['qrcode']]]);
});

test('scanMarkupTags preserves exact offsets across nested expressions and comments', () => {
  const tags = scanMarkupTags(
    "const x = html`<lr-button variant=${a > b ? 'brand' : 'neutral'} size=\"m\">OK</lr-button>`;",
    'app.ts',
  );
  assert.equal(tags.length, 1);
  assert.equal(tags[0].tag, 'lr-button');
  assert.deepEqual(
    tags[0].attributes.map((a) => a.rawName),
    ['variant', 'size'],
  );
});
