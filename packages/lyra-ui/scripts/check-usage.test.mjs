import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkUsage, parsePeersMarkdown, scanMarkupTags } from './check-usage.mjs';
import { readRenameLedger } from './migration-contract.mjs';
import { renderSlimManifest } from './slim-manifest.mjs';

const cli = fileURLToPath(new URL('./lyra-ui.mjs', import.meta.url));
const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

function runCli(cwd, ...args) {
  return spawnSync(process.execPath, [cli, 'check-usage', ...args], { cwd, encoding: 'utf8' });
}

test('identical findings print once with every location, while JSON and counts keep every occurrence', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dialog = '<lr-dialog @lr-request-close="close"></lr-dialog>\n';
  writeFileSync(join(cwd, 'a.html'), dialog.repeat(2));
  writeFileSync(join(cwd, 'b.html'), dialog);
  const human = runCli(cwd, '--quiet', '.');
  assert.equal(human.status, 1);
  assert.equal(human.stderr.split('[unknown-event]').length - 1, 1);
  assert.match(human.stdout, /found 3 issue/);
  const json = runCli(cwd, '--json', '.');
  assert.equal(json.status, 1);
  assert.equal(json.stderr, '');
  const { findings } = JSON.parse(json.stdout);
  assert.equal(findings.length, 3);
  for (const { file, line, column } of findings) assert.ok(human.stderr.includes(`${file}:${line}:${column}`));
});

test('keeps comment offsets exact after characters outside the BMP', () => {
  const emoji = '\u{1F600}';
  const tagsOf = (text) => scanMarkupTags(text, 'page.html').map((entry) => entry.tag);
  assert.deepEqual(tagsOf(`<p>${emoji}</p><!-- x --><lr-unlisted></lr-unlisted>`), ['lr-unlisted']);
  assert.deepEqual(tagsOf(`<p>${emoji.repeat(40)}</p><!-- <lr-commented></lr-commented> --><lr-badge></lr-badge>`), ['lr-badge']);
});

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

test('accepts the event and reference forms of React, Svelte and Vue, and only there', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-framework-forms-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, 'app.tsx'), 'export const app = <lr-input onlr-change={save} label="Name" />;\n');
  writeFileSync(join(cwd, 'app.svelte'), '<lr-input onlr-change={save} label="Name"></lr-input>\n');
  writeFileSync(join(cwd, 'app.vue'), '<template><lr-input ref="field" key="name" @lr-change="save"></lr-input></template>\n');
  writeFileSync(join(cwd, 'page.html'), '<lr-input onlr-change="save()" ref="field"></lr-input>\n');

  const report = checkUsage(['app.tsx', 'app.svelte', 'app.vue', 'page.html'], { cwd });
  assert.deepEqual(
    report.findings.map((f) => [f.file, f.rule, f.attribute]),
    [['page.html', 'unknown-attribute', 'onlr-change'], ['page.html', 'unknown-attribute', 'ref']],
  );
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
      "import '@aceshooting/lyra-ui/components/lr-date-time-input.js';",
      'export const view = html`',
      '  <lr-table></lr-table>',
      '  <lr-pagination></lr-pagination>',
      '  <lr-button variant="brand">Missing import</lr-button>',
      '  <lr-date-input></lr-date-input>',
      '  <lr-spinner></lr-spinner>',
      '`;',
    ].join('\n'),
  );

  const missing = runCli(cwd, '--check-imports', '--json', 'src');
  assert.equal(missing.status, 1, missing.stderr);
  const missingReport = JSON.parse(missing.stdout);
  // lr-date-time-input.js defines lr-date-input at once. lr-table.js defines its pager and spinner
  // only when a table needs them, so on their own they are missing like lr-button.
  assert.deepEqual(
    missingReport.findings.map((f) => ({ rule: f.rule, tag: f.tag })),
    ['lr-pagination', 'lr-button', 'lr-spinner'].map((tag) => ({ rule: 'missing-import', tag })),
  );

  writeFileSync(
    join(cwd, 'src', 'register.ts'),
    ['button', 'pagination', 'spinner'].map((name) => `import '@aceshooting/lyra-ui/components/lr-${name}.js';\n`).join(''),
  );
  const directOk = runCli(cwd, '--check-imports', 'src');
  assert.equal(directOk.status, 0, directOk.stderr);

  writeFileSync(
    join(cwd, 'src', 'register.ts'),
    "import '@aceshooting/lyra-ui/autoloader.js';\n",
  );
  assert.equal(runCli(cwd, '--check-imports', 'src').status, 1, 'the autoloader does nothing until it is started');
  writeFileSync(
    join(cwd, 'src', 'register.ts'),
    "import { start } from '@aceshooting/lyra-ui/autoloader.js';\nvoid start(document);\n",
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

test('checks module extensions and reports empty targets without skipping other paths', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-module-files-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'));
  mkdirSync(join(cwd, 'empty'));
  const files = ['cjs', 'cts', 'mjs', 'mts'].map((extension) => `src/view.${extension}`);
  for (const file of files) {
    writeFileSync(join(cwd, file), '// <lr-commented></lr-commented>\nconst view = html`<lr-unlisted></lr-unlisted>`;\n');
  }

  const result = runCli(cwd, '--json', 'empty', 'src');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /note: No source files matched empty/);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.files, files);
  assert.deepEqual(report.findings.map(({ file, line, tag }) => [file, line, tag]), files.map((file) => [file, 2, 'lr-unlisted']));
  assert.equal(runCli(cwd, 'empty').status, 2);
  assert.equal(runCli(cwd, 'src', 'missing').status, 2);
  assert.equal(runCli(cwd, 'src', 'empty/*.ts').status, 2);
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

test('detects real component deprecations from component-metadata.json schema and JSX properties', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-real-dep-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(
    join(cwd, 'page.html'),
    [
      '<lr-artifact-panel hide-restore></lr-artifact-panel>',
      '<lr-sheet show-handle></lr-sheet>',
      '<lr-table autocorrect="on"></lr-table>',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'view.tsx'),
    [
      'export function View() {',
      '  return (',
      '    <div>',
      '      <lr-artifact-panel hideRestore />',
      '      <lr-table autoCorrect="on" />',
      '      <lr-table autocorrect={true} />',
      '      <lr-chat-composer readOnly maxLength={80} />',
      '      <lr-chat-composer readonly maxlength={80} />',
      '    </div>',
      '  );',
      '}',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'lit.ts'),
    'export const tpl = html`<lr-artifact-panel .hideRestore=${true}></lr-artifact-panel>`;\n',
  );

  const report = checkUsage(['page.html', 'view.tsx', 'lit.ts'], { cwd });
  assert.deepEqual(
    report.findings.map((f) => ({ file: f.file, rule: f.rule, tag: f.tag, attribute: f.attribute })),
    [
      { file: 'lit.ts', rule: 'deprecated-attribute', tag: 'lr-artifact-panel', attribute: 'hideRestore' },
      { file: 'page.html', rule: 'deprecated-attribute', tag: 'lr-artifact-panel', attribute: 'hide-restore' },
      { file: 'page.html', rule: 'deprecated-attribute', tag: 'lr-sheet', attribute: 'show-handle' },
      { file: 'view.tsx', rule: 'deprecated-attribute', tag: 'lr-artifact-panel', attribute: 'hideRestore' },
      { file: 'view.tsx', rule: 'deprecated-attribute', tag: 'lr-table', attribute: 'autoCorrect' },
      { file: 'view.tsx', rule: 'deprecated-attribute', tag: 'lr-chat-composer', attribute: 'readOnly' },
      { file: 'view.tsx', rule: 'deprecated-attribute', tag: 'lr-chat-composer', attribute: 'maxLength' },
    ],
  );
  assert.match(report.findings[1].message, /without-restore/u);
});

test('detects deprecations from a freshly generated custom-elements.slim.json without component-metadata.json', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-slim-only-'));
  const publishedPkg = mkdtempSync(join(tmpdir(), 'lyra-published-pkg-'));
  t.after(() => {
    rmSync(cwd, { recursive: true, force: true });
    rmSync(publishedPkg, { recursive: true, force: true });
  });
  const fullManifest = JSON.parse(readFileSync(join(packageDir, 'custom-elements.json'), 'utf8'));
  writeFileSync(join(publishedPkg, 'custom-elements.slim.json'), renderSlimManifest(fullManifest));
  writeFileSync(join(publishedPkg, 'package.json'), JSON.stringify({ name: '@aceshooting/lyra-ui' }));

  writeFileSync(join(cwd, 'app.html'), '<lr-code-block without-copy-button></lr-code-block>\n');
  writeFileSync(join(cwd, 'app.tsx'), 'export const x = <lr-eval-dataset autoCorrect="on" />;\n');

  const report = checkUsage(['app.html', 'app.tsx'], { cwd, packageRoot: publishedPkg });
  assert.deepEqual(
    report.findings.map((f) => ({ file: f.file, rule: f.rule, tag: f.tag, attribute: f.attribute })),
    [
      { file: 'app.html', rule: 'deprecated-attribute', tag: 'lr-code-block', attribute: 'without-copy-button' },
      { file: 'app.tsx', rule: 'deprecated-attribute', tag: 'lr-eval-dataset', attribute: 'autoCorrect' },
    ],
  );
});

test('supports real component-metadata.json kinds (component, property, event) with object replacement', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-meta-kinds-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const metadataPath = join(cwd, 'component-metadata.json');
  writeFileSync(
    metadataPath,
    JSON.stringify({
      deprecations: [
        {
          tag: 'lr-badge',
          kind: 'component',
          name: 'lr-badge',
          rationale: 'Replaced by tag.',
          replacement: { kind: 'component', name: 'lr-tag', usage: '<lr-tag>' },
        },
        {
          tag: 'lr-button',
          kind: 'event',
          name: 'lr-old-click',
          rationale: 'Renamed event.',
          replacement: { kind: 'event', name: 'click' },
        },
      ],
    }),
  );
  writeFileSync(
    join(cwd, 'app.ts'),
    'export const tpl = html`<lr-badge></lr-badge><lr-button @lr-old-click=${fn}></lr-button>`;\n',
  );
  const report = checkUsage(['app.ts'], { cwd, metadataPath });
  assert.deepEqual(
    report.findings.map((f) => ({ rule: f.rule, tag: f.tag, attribute: f.attribute })),
    [
      { rule: 'deprecated-tag', tag: 'lr-badge', attribute: undefined },
      { rule: 'deprecated-attribute', tag: 'lr-button', attribute: 'lr-old-click' },
    ],
  );
  assert.match(report.findings[0].message, /Use <lr-tag> instead\./u);
  assert.match(report.findings[1].message, /Use click instead\./u);
});

test('--check-imports separates statements in code without semicolons', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-no-semicolons-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'), { recursive: true });
  const file = join(cwd, 'src', 'view.ts');
  const view = 'export const view = html`<lr-button>A</lr-button>`\n';
  const button = "from '@aceshooting/lyra-ui/components/lr-button.js'\n";
  const missing = (source) => {
    writeFileSync(file, source + view);
    return checkUsage(['src'], { cwd, checkImports: true }).findings.map((f) => `${f.rule} ${f.tag}`);
  };
  assert.deepEqual(missing(`export type X = string\nimport { LyraButton } ${button}`), []);
  assert.deepEqual(missing(`import './app.css'\nimport type { LyraButton } ${button}`), ['missing-import lr-button']);
  assert.deepEqual(missing(`import {\n  LyraButton,\n} ${button}`), []);
});

test('--check-imports ignores import type / export type and requires real companion registration subpaths', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-types-companions-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'), { recursive: true });
  mkdirSync(join(cwd, 'node_modules', '@aceshooting'), { recursive: true });
  const packagesRoot = dirname(packageDir);
  for (const pkg of ['lyra-docs', 'lyra-gen', 'lyra-live']) {
    symlinkSync(join(packagesRoot, pkg), join(cwd, 'node_modules', '@aceshooting', pkg), 'dir');
  }

  writeFileSync(
    join(cwd, 'src', 'types-only.ts'),
    [
      "import type { LyraButton } from '@aceshooting/lyra-ui/components/lr-button.js';",
      "import { type LyraCard } from '@aceshooting/lyra-ui/components/lr-card.js';",
      "export type { LyraBadge } from '@aceshooting/lyra-ui/components/lr-badge.js';",
      "export { type LyraAlert } from '@aceshooting/lyra-ui/all.js';",
      "type DynamicBtn = import('@aceshooting/lyra-ui/components/lr-button.js').LyraButton;",
      "import '@aceshooting/lyra-docs';",
      "import { validateView } from '@aceshooting/lyra-gen';",
      "import { defineTool } from '@aceshooting/lyra-live';",
      'export const view = html`',
      '  <lr-button>A</lr-button>',
      '  <lr-card>B</lr-card>',
      '  <lr-badge>C</lr-badge>',
      '  <lr-docx-editor .strings=${strings}></lr-docx-editor>',
      '  <lr-gen-view locale="fr"></lr-gen-view>',
      '  <lr-live-chat .locale=${locale}></lr-live-chat>',
      '`;',
    ].join('\n'),
  );

  const missing = checkUsage(['src'], { cwd, checkImports: true });
  assert.deepEqual(
    missing.findings.map((f) => ({ rule: f.rule, tag: f.tag })),
    [
      { rule: 'missing-import', tag: 'lr-button' },
      { rule: 'missing-import', tag: 'lr-card' },
      { rule: 'missing-import', tag: 'lr-badge' },
      { rule: 'missing-import', tag: 'lr-docx-editor' },
      { rule: 'missing-import', tag: 'lr-gen-view' },
      { rule: 'missing-import', tag: 'lr-live-chat' },
    ],
  );
  const byTag = new Map(missing.findings.map((f) => [f.tag, f.message]));
  assert.match(byTag.get('lr-docx-editor'), /@aceshooting\/lyra-docs\/docx\/editor/u);
  assert.match(byTag.get('lr-gen-view'), /@aceshooting\/lyra-gen\/gen-view\.js/u);
  assert.match(byTag.get('lr-live-chat'), /@aceshooting\/lyra-live\/live-chat\.js/u);

  writeFileSync(
    join(cwd, 'src', 'register.ts'),
    [
      "import { type LyraButton, LyraButton as Btn } from '@aceshooting/lyra-ui/components/lr-button.js';",
      "import '@aceshooting/lyra-ui/components/lr-card.js';",
      "import '@aceshooting/lyra-ui/components/lr-badge.js';",
      "import '@aceshooting/lyra-docs/docx/editor';",
      "import '@aceshooting/lyra-gen/gen-view.js';",
      "import '@aceshooting/lyra-live/live-chat.js';",
      'void Btn;',
    ].join('\n'),
  );
  const ok = checkUsage(['src'], { cwd, checkImports: true });
  assert.equal(ok.summary.findings, 0, JSON.stringify(ok.findings));

  writeFileSync(join(cwd, 'invalid.html'), '<lr-gen-view localee="fr" strings="example"></lr-gen-view>');
  assert.deepEqual(
    checkUsage(['invalid.html'], { cwd }).findings.map(({ rule, attribute }) => [rule, attribute]),
    [['unknown-attribute', 'localee'], ['unknown-attribute', 'strings']],
  );
});

test('strips <script> JS comments in HTML/Vue/Svelte/Astro, preserves Lit markup after //, and exempts SSR/Angular attributes', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-comments-attrs-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'), { recursive: true });

  writeFileSync(
    join(cwd, 'src', 'widget.vue'),
    [
      '<script setup lang="ts">',
      '// <lr-fake-vue-comment bad="1"></lr-fake-vue-comment>',
      '/* <lr-fake-vue-block bad="2"></lr-fake-vue-block> */',
      "// import '@aceshooting/lyra-ui/all.js';",
      '</script>',
      '<template>',
      '  <lr-button defer-hydration hydrate-internals-role="button" _ngcontent-ng-c123="" _nghost-c0="" variant="brand">OK</lr-button>',
      '</template>',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'src', 'widget.svelte'),
    [
      '<script>',
      '// <lr-fake-svelte-comment></lr-fake-svelte-comment>',
      '/* <lr-fake-svelte-block></lr-fake-svelte-block> */',
      '</script>',
      '<lr-button variant="brand">Svelte</lr-button>',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'src', 'page.astro'),
    [
      '---',
      '// <lr-fake-astro-frontmatter></lr-fake-astro-frontmatter>',
      '---',
      '<script>',
      '// <lr-fake-astro-script></lr-fake-astro-script>',
      '</script>',
      '<lr-button defer-hydration hydrate-internals-aria-label="Go" variant="brand">Astro</lr-button>',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'src', 'index.html'),
    [
      '<script>',
      '// <lr-fake-html-script></lr-fake-html-script>',
      '</script>',
      '<lr-button hydrate-internal-role="button" _foo="1">Typos still flagged</lr-button>',
    ].join('\n'),
  );
  writeFileSync(
    join(cwd, 'src', 'lit.ts'),
    [
      'export const tpl = html`',
      '  <p>Protocol-relative //cdn.example.com/lib.js and // text</p><lr-button varint="brand">Caught</lr-button>',
      '  ${/* <lr-ignored-expr-comment></lr-ignored-expr-comment> */ html`<lr-badge>OK</lr-badge>`}',
      '`;',
    ].join('\n'),
  );

  const report = checkUsage(['src'], { cwd });
  assert.deepEqual(
    report.findings.map((f) => ({ file: f.file, rule: f.rule, tag: f.tag, attribute: f.attribute })),
    [
      { file: 'src/index.html', rule: 'unknown-attribute', tag: 'lr-button', attribute: 'hydrate-internal-role' },
      { file: 'src/index.html', rule: 'unknown-attribute', tag: 'lr-button', attribute: '_foo' },
      { file: 'src/lit.ts', rule: 'unknown-attribute', tag: 'lr-button', attribute: 'varint' },
    ],
  );
});

test('--check-peers ignores enhancement-only peers and requires only core peers', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-enhancements-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'), { recursive: true });

  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'consumer-app', dependencies: { '@aceshooting/lyra-ui': '^38.4.0' } }),
  );
  writeFileSync(
    join(cwd, 'src', 'app.html'),
    [
      '<lr-icon-button name="check" label="Approve"></lr-icon-button>',
      '<lr-image-viewer src="/photo.png"></lr-image-viewer>',
      '<lr-video src="/clip.mp4"></lr-video>',
      '<lr-data-view></lr-data-view>',
    ].join('\n'),
  );

  // None of the tags above require an optional peer for core behavior.
  const enhancementsOnly = runCli(cwd, '--check-peers', '--json', 'src');
  assert.equal(enhancementsOnly.status, 0, enhancementsOnly.stdout || enhancementsOnly.stderr);

  // Add components with required core peers plus enhancement-only peers.
  writeFileSync(
    join(cwd, 'src', 'charts-and-maps.html'),
    [
      '<lr-bar-chart></lr-bar-chart>',
      '<lr-geojson-viewer></lr-geojson-viewer>',
      '<lr-map></lr-map>',
      '<lr-markdown></lr-markdown>',
      '<lr-model-viewer></lr-model-viewer>',
    ].join('\n'),
  );

  const missingCore = runCli(cwd, '--check-peers', '--json', 'src');
  assert.equal(missingCore.status, 1, missingCore.stderr);
  const missingFindings = JSON.parse(missingCore.stdout).findings;
  const peersByTag = new Map();
  for (const finding of missingFindings) {
    assert.equal(finding.rule, 'missing-peer');
    const list = peersByTag.get(finding.tag) ?? [];
    list.push(finding.peers);
    peersByTag.set(finding.tag, list);
  }
  assert.deepEqual(peersByTag.get('lr-bar-chart'), [[['chart.js']]]);
  assert.deepEqual(peersByTag.get('lr-geojson-viewer'), [[['maplibre-gl']]]);
  assert.deepEqual(peersByTag.get('lr-model-viewer'), [[['@aceshooting/lyra-3d']]]);
  assert.deepEqual(
    (peersByTag.get('lr-markdown') ?? []).flat(2).sort(),
    ['dompurify', 'marked'],
  );
  assert.equal(peersByTag.get('lr-map')?.length, 1);

  // Installing only the required core peers (no Chart.js plugins, no katex/shiki, no @aceshooting/lyra-map)
  // satisfies every tag cleanly.
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({
      name: 'consumer-app',
      dependencies: {
        '@aceshooting/lyra-3d': '^2.1.0',
        'chart.js': '^4.0.1',
        dompurify: '^3.4.14',
        'maplibre-gl': '^5.0.0',
        marked: '^18.0.11',
      },
    }),
  );
  const coreSatisfied = runCli(cwd, '--check-peers', '--json', 'src');
  assert.equal(coreSatisfied.status, 0, coreSatisfied.stdout || coreSatisfied.stderr);

  // GeoJSON viewer alone requires only maplibre-gl (never @aceshooting/lyra-map or dompurify).
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'consumer-app', dependencies: { 'maplibre-gl': '^5.0.0' } }),
  );
  writeFileSync(join(cwd, 'src', 'geojson.html'), '<lr-geojson-viewer></lr-geojson-viewer>\n');
  const geojsonOk = runCli(cwd, '--check-peers', 'src/geojson.html');
  assert.equal(geojsonOk.status, 0, geojsonOk.stdout || geojsonOk.stderr);
});

test('--check-peers distinguishes feature-only advisories (exit 0) from missing required peers (exit 1)', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-peer-advisories-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'), { recursive: true });

  // Plain lr-combobox + MapLibre lr-map with maplibre-gl installed and NO dompurify:
  // dompurify is feature-only for both, so exit 0 with advisories and zero findings.
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({
      name: 'minimal-map-app',
      dependencies: { '@aceshooting/lyra-ui': '^39.0.0', 'maplibre-gl': '^5.0.0' },
    }),
  );
  writeFileSync(
    join(cwd, 'src', 'app.html'),
    [
      '<lr-combobox label="Region"></lr-combobox>',
      '<lr-map engine="maplibre"></lr-map>',
    ].join('\n'),
  );

  const advisoryJson = runCli(cwd, '--check-peers', '--json', 'src/app.html');
  assert.equal(advisoryJson.status, 0, advisoryJson.stderr);
  const advisoryReport = JSON.parse(advisoryJson.stdout);
  assert.deepEqual(advisoryReport.findings, []);
  assert.equal(advisoryReport.summary.findings, 0);
  assert.equal(advisoryReport.summary.advisories, 2);
  assert.deepEqual(
    advisoryReport.advisories.map((entry) => ({
      rule: entry.rule,
      severity: entry.severity,
      tag: entry.tag,
      peer: entry.peer,
    })),
    [
      { rule: 'optional-peer-advisory', severity: 'advisory', tag: 'lr-combobox', peer: 'dompurify' },
      { rule: 'optional-peer-advisory', severity: 'advisory', tag: 'lr-map', peer: 'dompurify' },
    ],
  );

  const advisoryHuman = runCli(cwd, '--check-peers', 'src/app.html');
  assert.equal(advisoryHuman.status, 0, advisoryHuman.stderr);
  assert.equal(advisoryHuman.stderr, '');
  assert.match(advisoryHuman.stdout, /\[optional-peer-advisory\] <lr-combobox> uses dompurify only for extra features/);
  assert.match(advisoryHuman.stdout, /\[optional-peer-advisory\] <lr-map> uses dompurify only for extra features/);
  assert.match(advisoryHuman.stdout, /found 0 issue\(s\) and 2 advisory\(s\)\./);

  const advisoryQuiet = runCli(cwd, '--check-peers', '--quiet', 'src/app.html');
  assert.equal(advisoryQuiet.status, 0, advisoryQuiet.stderr);
  assert.equal(advisoryQuiet.stdout, '');
  assert.equal(advisoryQuiet.stderr, '');

  // Installing dompurify clears the extra-feature advisories too.
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({
      name: 'minimal-map-app',
      dependencies: { '@aceshooting/lyra-ui': '^39.0.0', 'maplibre-gl': '^5.0.0', dompurify: '^3.4.14' },
    }),
  );
  const withDompurify = runCli(cwd, '--check-peers', '--json', 'src/app.html');
  assert.equal(withDompurify.status, 0, withDompurify.stderr);
  const withDompurifyReport = JSON.parse(withDompurify.stdout);
  assert.deepEqual(withDompurifyReport.findings, []);
  assert.deepEqual(withDompurifyReport.advisories, []);

  // Missing required peers MUST still exit 1 with severity "error":
  // 1) lr-map without maplibre-gl or @aceshooting/lyra-map
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'broken-map-app', dependencies: { '@aceshooting/lyra-ui': '^39.0.0' } }),
  );
  const missingMapEngine = runCli(cwd, '--check-peers', '--json', 'src/app.html');
  assert.equal(missingMapEngine.status, 1, missingMapEngine.stderr);
  const missingMapReport = JSON.parse(missingMapEngine.stdout);
  assert.deepEqual(
    missingMapReport.findings.map((f) => ({ rule: f.rule, severity: f.severity, tag: f.tag })),
    [{ rule: 'missing-peer', severity: 'error', tag: 'lr-map' }],
  );
  assert.equal(missingMapReport.summary.errors, 1);

  // 2) lr-html-viewer without dompurify
  writeFileSync(join(cwd, 'src', 'html-viewer.html'), '<lr-html-viewer src="/doc.html"></lr-html-viewer>\n');
  const missingHtmlSanitizer = runCli(cwd, '--check-peers', '--json', 'src/html-viewer.html');
  assert.equal(missingHtmlSanitizer.status, 1, missingHtmlSanitizer.stderr);
  const missingHtmlReport = JSON.parse(missingHtmlSanitizer.stdout);
  assert.deepEqual(
    missingHtmlReport.findings.map((f) => ({ rule: f.rule, severity: f.severity, tag: f.tag, peers: f.peers })),
    [{ rule: 'missing-peer', severity: 'error', tag: 'lr-html-viewer', peers: [['dompurify']] }],
  );
  assert.deepEqual(missingHtmlReport.advisories, []);

  // Catalog-wide dompurify classification: extra-feature tags exit 0 with advisories; baseline HTML/SVG/Markdown tags exit 1.
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'catalog-check', dependencies: { '@aceshooting/lyra-ui': '^39.0.0', 'maplibre-gl': '^5.0.0' } }),
  );
  writeFileSync(
    join(cwd, 'src', 'extra-dompurify.html'),
    [
      '<lr-combobox></lr-combobox>',
      '<lr-description-list></lr-description-list>',
      '<lr-help></lr-help>',
      '<lr-icon name="check"></lr-icon>',
      '<lr-icon-button name="check" label="OK"></lr-icon-button>',
      '<lr-map></lr-map>',
      '<lr-video></lr-video>',
      '<lr-video-playlist></lr-video-playlist>',
      '<lr-dashboard-grid></lr-dashboard-grid>',
      '<lr-widget-renderer></lr-widget-renderer>',
    ].join('\n'),
  );
  const extraOnly = runCli(cwd, '--check-peers', '--json', 'src/extra-dompurify.html');
  assert.equal(extraOnly.status, 0, extraOnly.stdout || extraOnly.stderr);
  const extraReport = JSON.parse(extraOnly.stdout);
  assert.deepEqual(extraReport.findings, []);
  const dompurifyAdvisedTags = extraReport.advisories
    .filter((entry) => entry.peer === 'dompurify')
    .map((entry) => entry.tag)
    .sort();
  assert.deepEqual(dompurifyAdvisedTags, [
    'lr-combobox',
    'lr-dashboard-grid',
    'lr-description-list',
    'lr-help',
    'lr-icon',
    'lr-icon-button',
    'lr-map',
    'lr-video',
    'lr-video-playlist',
    'lr-widget-renderer',
  ]);

  writeFileSync(
    join(cwd, 'src', 'required-dompurify.html'),
    [
      '<lr-diagram-viewer></lr-diagram-viewer>',
      '<lr-html-viewer></lr-html-viewer>',
      '<lr-include></lr-include>',
      '<lr-svg-viewer></lr-svg-viewer>',
    ].join('\n'),
  );
  const requiredSanitizer = runCli(cwd, '--check-peers', '--json', 'src/required-dompurify.html');
  assert.equal(requiredSanitizer.status, 1, requiredSanitizer.stderr);
  const requiredSanitizerReport = JSON.parse(requiredSanitizer.stdout);
  assert.deepEqual(
    requiredSanitizerReport.findings.map((f) => f.tag).sort(),
    ['lr-diagram-viewer', 'lr-html-viewer', 'lr-include', 'lr-svg-viewer'],
  );
});

test('--check-imports knows what a family entry, a script URL and all.js register', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-coverage-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'src'), { recursive: true });
  mkdirSync(join(cwd, 'node_modules', '@aceshooting'), { recursive: true });
  symlinkSync(join(dirname(packageDir), 'lyra-live'), join(cwd, 'node_modules', '@aceshooting', 'lyra-live'), 'dir');
  const missing = (source, extension = 'ts') => {
    rmSync(join(cwd, 'src'), { recursive: true });
    mkdirSync(join(cwd, 'src'));
    const markup = '<lr-input></lr-input><lr-badge></lr-badge><lr-live-chat></lr-live-chat>';
    writeFileSync(join(cwd, 'src', `app.${extension}`), extension === 'html' ? source + markup : `${source}\nexport const view = html\`${markup}\`;\n`);
    return checkUsage(['src'], { cwd, checkImports: true }).findings.filter((f) => f.rule === 'missing-import').map((f) => f.tag);
  };
  const all = ['lr-input', 'lr-badge', 'lr-live-chat'];
  assert.deepEqual(missing(''), all);
  assert.deepEqual(missing("import '@aceshooting/lyra-ui/components/forms';"), ['lr-badge', 'lr-live-chat']);
  assert.deepEqual(missing("import '@aceshooting/lyra-ui';"), all);
  // The layout entry imports the controls of a filter bar for their registration only.
  const controls = ['input', 'combobox', 'date-input', 'chip', 'chip-group', 'dropdown', 'spinner', 'select', 'option', 'button', 'filter-bar', 'card'];
  const layout = missing(`import '@aceshooting/lyra-ui/components/layout';\nconst bar = html\`${controls.map((name) => `<lr-${name}></lr-${name}>`).join('')}\`;`);
  assert.deepEqual(layout, ['lr-badge', 'lr-live-chat']);
  const workspace = "const page = '<lr-agent-workspace></lr-agent-workspace>';";
  assert.ok(missing(workspace).includes('lr-agent-workspace'));
  assert.ok(!missing(`import '@aceshooting/lyra-ui/components/lr-agent-workspace-core.js';\n${workspace}`).includes('lr-agent-workspace'),
    'the variant entry registers the tag of the entry it replaces');
  assert.deepEqual(missing("import '@aceshooting/lyra-ui/all.js';"), ['lr-live-chat']);
  assert.deepEqual(missing("import '@aceshooting/lyra-ui/autoloader-cdn.js';"), ['lr-live-chat']);
  const autoloader = "'@aceshooting/lyra-ui/autoloader.js'";
  for (const started of [
    `import { start } from ${autoloader};\nawait start(document);`,
    `import { startLoader } from ${autoloader};\nawait startLoader(document);`,
    `import { startLoader as boot, stop } from ${autoloader};\nboot();`,
    `import { discover as scan } from ${autoloader};\nawait scan(document);`,
    `import * as loader from ${autoloader};\nloader.startLoader();`,
    `const loader = await import(${autoloader});\nloader.start();`,
    `const pending = import(${autoloader});\n(await pending).start();`,
    `const { start: boot } = await import(${autoloader});\nboot();`,
    `(await import(${autoloader})).discover(document);`,
    `import(${autoloader}).then(({ start }) => start());`,
    `import(${autoloader}).then((loader) => loader.startLoader());`,
    `export { startLoader } from ${autoloader};`,
    `import { start } from ${autoloader};\nwindow.addEventListener('load', start);`,
    `import { start } from ${autoloader};\nqueueMicrotask(() => start?.(document));`,
    `import { start } from ${autoloader};\nexport { start };`,
    `import { start } from ${autoloader};\nexport const boot = start;`,
    `import { start } from ${autoloader};\nif (ready) start.call(null, document);`,
    `import { start } from ${autoloader};\nready ? start() : stop();`,
    `import { start } from ${autoloader};\nexport const boot = manual ? undefined : start;`,
    `import { start } from ${autoloader};\nexport const lifecycle = { boot: start, other };`,
  ]) assert.deepEqual(missing(started), ['lr-live-chat'], started);
  for (const idle of [
    `import ${autoloader};`,
    `import { AUTOLOADER_PENDING_ATTRIBUTE } from ${autoloader};\nconsole.log(AUTOLOADER_PENDING_ATTRIBUTE);`,
    `import { stop } from ${autoloader};\nstop();`,
    `import { startLoader } from ${autoloader};`,
    `import type { AutoloaderOptions } from ${autoloader};\nplayer.start();`,
    `import * as loader from ${autoloader};\nloader.stop();`,
    `const loader = await import(${autoloader});`,
    `const loader = await import(${autoloader});\nplayer.start();`,
    `await import(${autoloader});`,
    `import { stop as start } from ${autoloader};\nstart();`,
    `const { stop } = await import(${autoloader});\nstop();`,
    `type Options = import(${autoloader}).AutoloaderOptions;`,
    `import { start } from ${autoloader};\nexport const icon = html\`<span slot="start">Press start now</span>\`;`,
    `import { start } from ${autoloader};\nconst styles = css\`p { text-align: start; } b { text-align: start }\`;\nconst side = 'start';`,
    `import { start } from ${autoloader};\nconst range = { start: 1 };\nplayer.start();`,
    `import { start } from ${autoloader};\nclass Player { start(): void { this.on = true; } }\ninterface Playable { start(at: number): void; }`,
    `const { startLoader: start } = await import(${autoloader});\nconst side = "start";`,
  ]) assert.deepEqual(missing(idle), all, idle);
  assert.deepEqual(missing(`<script setup>import { start } from ${autoloader};</script><button @click="start">Load</button>`, 'vue'), ['lr-live-chat']);
  assert.deepEqual(missing("import '@aceshooting/lyra-cdn';"), []);
  assert.deepEqual(missing('<script type="module" src="/lyra-ui/components/lr-badge.js"></script>', 'html'), ['lr-input', 'lr-live-chat']);
  assert.deepEqual(missing('<script type="module" src="/lyra-ui/autoloader.js"></script>', 'html'), all);
  assert.deepEqual(missing('<script type="module" src="/lyra-ui.loader.js"></script>', 'html'), []);
  assert.deepEqual(missing('<script type="module" src="/lyra-ui/dist/lyra.js"></script>', 'html'), all, 'the root entry registers nothing');
  assert.deepEqual(missing('<script type="module" src="/lyra-ui/dist/all.js"></script>', 'html'), ['lr-live-chat']);
  const started = performance.now();
  for (const long of ['import a\n'.repeat(50_000), `import${' '.repeat(50_000)}`, `const { ${'start '.repeat(20_000)}`, 'a:b '.repeat(20_000)]) {
    assert.deepEqual(missing(`import ${autoloader};\n${long};`), all);
  }
  assert.ok(performance.now() - started < 20_000, 'imports are read in linear time');
});

// One page of 38.4.0 per template syntax: a removed event, a renamed event with a modifier or a second syntax,
// a removed property and a deprecated and a removed slot.
const V38_PAGES = {
  'lit.ts': `export const page = html\`
    <lr-dialog @lr-request-close=\${onClose}>\${body}</lr-dialog>
    <lr-switch @lr-switch-toggle-request=\${onToggle}></lr-switch>
    <lr-thread-list .sourcePage=\${0}></lr-thread-list>
    <lr-action-bar .escapeClears=\${false}></lr-action-bar>
    <lr-tree-select><span slot="error-text">Error</span></lr-tree-select>
    <lr-number-input><i slot="show-password-icon"></i></lr-number-input>\`;`,
  'react.tsx': `export const Page = () => <>
    <lr-dialog onlr-request-close={onClose}>{body}</lr-dialog>
    <lr-switch onLrSwitchToggleRequest={onToggle}></lr-switch>
    <lr-thread-list sourcePage={0}></lr-thread-list>
    <lr-action-bar escapeClears={false}></lr-action-bar>
    <lr-tree-select><span slot="error-text">Error</span></lr-tree-select>
    <lr-number-input><i slot="show-password-icon" /></lr-number-input>
  </>;`,
  'page.vue': `<template>
    <lr-dialog v-on:lr-request-close="onClose">{{ body }}</lr-dialog>
    <lr-switch @lr-switch-toggle-request.stop="onToggle"></lr-switch>
    <lr-thread-list :source-page="0"></lr-thread-list>
    <lr-action-bar v-bind:escape-clears="false"></lr-action-bar>
    <lr-tree-select><span slot="error-text">Error</span></lr-tree-select>
    <lr-number-input><i slot="show-password-icon"></i></lr-number-input>
  </template>`,
  'page.svelte': `
    <lr-dialog on:lr-request-close|preventDefault={onClose}>{body}</lr-dialog>
    <lr-switch onlr-switch-toggle-request={onToggle}></lr-switch>
    <lr-thread-list {sourcePage}></lr-thread-list>
    <lr-action-bar bind:escapeClears={off}></lr-action-bar>
    <lr-tree-select><span slot="error-text">Error</span></lr-tree-select>
    <lr-number-input><i slot="show-password-icon"></i></lr-number-input>`,
  'angular.html': `
    <lr-dialog (lr-request-close)="onClose($event)">{{ body }}</lr-dialog>
    <lr-switch (lr-switch-toggle-request)="onToggle($event)"></lr-switch>
    <lr-thread-list [sourcePage]="0"></lr-thread-list>
    <lr-action-bar [attr.escape-clears]="false"></lr-action-bar>
    <lr-tree-select><span slot="error-text">Error</span></lr-tree-select>
    <lr-number-input><i slot="show-password-icon"></i></lr-number-input>`,
};

/** The edits that the messages above ask for. */
const V39_NAMES = [
  ['lr-request-close', 'lr-close-request'], ['lr-switch-toggle-request', 'lr-change-request'],
  ['onLrSwitchToggleRequest', 'onlr-change-request'], ['source-page', 'source-page-number'], ['sourcePage', 'sourcePageNumber'],
  ['escape-clears', 'without-escape-clears'], ['escapeClears', 'withoutEscapeClears'], ['"error-text"', '"error"'],
  [/<i slot="show-password-icon".*?(?=<\/lr-number-input>)/g, ''],
];

const usageOf = (t, pages) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-usage-members-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(pages)) writeFileSync(join(cwd, file), text);
  return checkUsage(Object.keys(pages), { cwd }).findings;
};

for (const [file, page] of Object.entries(V38_PAGES)) {
  test(`reports removed events, properties and slots of 38.4.0 in ${file}, and nothing after the migration`, (t) => {
    const findings = usageOf(t, { [file]: page });
    assert.deepEqual(
      findings.map((f) => [f.line, f.tag, f.rule]),
      [
        [2, 'lr-dialog', 'unknown-event'],
        [3, 'lr-switch', 'unknown-event'],
        [4, 'lr-thread-list', file === 'react.tsx' || file === 'page.svelte' ? 'unknown-attribute' : 'unknown-property'],
        [5, 'lr-action-bar', 'deprecated-attribute'],
        [6, 'lr-tree-select', 'deprecated-slot'],
        [7, 'lr-number-input', 'unknown-slot'],
      ],
    );
    assert.match(findings[0].message, /Unknown event "lr-request-close" on <lr-dialog>\. Use "lr-close-request" instead\./);
    assert.match(findings[1].message, /Use "lr-change-request" instead\./);
    assert.match(findings[2].message, /Counts from 1; the removed sourcePage/);
    assert.match(findings[5].message, /no password toggle/);

    const migrated = V39_NAMES.reduce((text, [from, to]) => text.replaceAll(from, to), page);
    assert.deepEqual(usageOf(t, { [file]: migrated }).map((f) => f.message), []);
  });
}

test('reports every event that 39 removed, on each of its components', (t) => {
  const { retiredEvents } = readRenameLedger().profiles.find(({ origin }) => origin === 'lyra-v38');
  assert.ok(retiredEvents.length >= 68);
  const findings = usageOf(t, {
    'page.vue': retiredEvents.map(({ tag, event }) => `<${tag} @${event}="go"></${tag}>`).join('\n'),
  });
  assert.deepEqual(
    findings.map((f) => [f.tag, f.attribute, f.rule]),
    retiredEvents.map(({ tag, event }) => [tag, event, 'unknown-event']),
  );
  retiredEvents.forEach(({ replacement }, index) => assert.ok(findings[index].message.includes(`"${replacement}"`)));
});

test('follows an event that two majors renamed to its current name', (t) => {
  const [finding] = usageOf(t, { 'a.html': '<lr-line-chart @lr-point-click="go"></lr-line-chart>' });
  assert.match(finding.message, /Use "lr-datum-activate" instead/);
});

test('leaves events alone that come from inside the element or from the application', (t) => {
  assert.deepEqual(usageOf(t, {
    'own.ts': "this.dispatchEvent(new CustomEvent('lr-own-created', { bubbles: true })); this.emit('lr-own-emitted');",
    'a.vue': [
      '<lr-card @lr-own-created="go" @lr-own-emitted="go" @order-placed="go" @[name]="go"></lr-card>',
      '<lr-card @lr-change="go"><lr-input label="Name"></lr-input></lr-card>',
      '<lr-artifact-panel @lr-error="go"><lr-avatar></lr-avatar></lr-artifact-panel>',
      '<lr-artifact-panel @lr-error="go"><my-viewer></my-viewer></lr-artifact-panel>',
      '<lr-card @lr-from-package="go"><my-viewer></my-viewer></lr-card>',
      '<my-panel @lr-request-close="go" :source-page="0"></my-panel>',
    ].join('\n'),
  }), []);
  assert.deepEqual(
    usageOf(t, { 'a.vue': '<lr-card @lr-changed="go"></lr-card>\n<lr-input @lr-changed="go"></lr-input>' }).map((f) => f.message),
    ['Unknown event "lr-changed" on <lr-card>.', 'Unknown event "lr-changed" on <lr-input>. Did you mean "lr-change"?'],
  );
});

test('distinguishes interpolation in an unquoted Svelte value from the next shorthand', (t) => {
  const findings = usageOf(t, {
    'field.svelte': '<lr-input id=field-{rowIndex} {labelx}></lr-input>',
  });
  assert.deepEqual(
    findings.map(({ rule, attribute }) => [rule, attribute]),
    [['unknown-attribute', 'labelx']],
  );
});

test('checks bound properties without reporting what the platform or a framework owns', (t) => {
  assert.deepEqual(usageOf(t, {
    'a.ts': 'html`<lr-card .innerHTML=${a} .className=${b} .hidden=${c} .ariaLabel=${d} .onclick=${e}></lr-card>`',
    'a.vue': '<lr-input :key="1" :class="a" :style="b" :ref="c" :aria-label="d" :data-id="e" :[name]="f" v-bind="g" v-model="h" :value.prop="i"></lr-input>',
    'a.svelte': '<lr-input bind:this={el} bind:clientWidth={w} bind:value class:on={a} style:color={b} use:tip {...rest} {label}></lr-input>',
    'b.svelte': '<lr-pagination pageSize={10}></lr-pagination>',
    'a.html': '<lr-input [class.on]="a" [style.color]="b" [ngClass]="c" [appTooltip]="d" [(ngModel)]="e" [value]="f" (click)="g()"></lr-input>',
  }).map((f) => `${f.file} ${f.message}`), []);
  assert.deepEqual(
    usageOf(t, {
      'a.ts': 'html`<lr-input .labelx=${a}></lr-input>`',
      'b.vue': '<lr-input :labelx="a"></lr-input>',
      'c.html': '<lr-input [attr.labelx]="a"></lr-input>',
      'd.svelte': '<lr-input {labelx}></lr-input>',
    }).map((f) => [f.file, f.rule, /Did you mean "label"\?/.test(f.message)]),
    [['a.ts', 'unknown-property', true], ['b.vue', 'unknown-property', true], ['c.html', 'unknown-attribute', true], ['d.svelte', 'unknown-attribute', true]],
  );
});

test('only active event declarations can explain a listener, even when discovered later', (t) => {
  const findings = usageOf(t, {
    'first.vue': '<lr-dialog @lr-request-close="go" @lr-app="go"></lr-dialog>',
    'last.ts': "// this.emit('lr-request-close');\nthis.dispatchEvent(new CustomEvent('lr-app'));",
  });
  assert.deepEqual(findings.map(({ rule, attribute }) => [rule, attribute]), [['unknown-event', 'lr-request-close']]);
});

test('checks bound slots on direct children and ignores dynamic names and deeper descendants', (t) => {
  const findings = usageOf(t, {
    'a.vue': '<lr-tree-select><template #error-text>A</template><i :slot="chosen"/></lr-tree-select>',
    'b.tsx': '<lr-tree-select><div><i slot="error-text"/></div><span slot={"error-text"}/></lr-tree-select>',
    'c.ts': 'html`<lr-tree-select><i slot=${"error-text"}></i></lr-tree-select>`',
  });
  assert.deepEqual(findings.map(({ file, rule, attribute }) => [file, rule, attribute]),
    ['a.vue', 'b.tsx', 'c.ts'].map(file => [file, 'deprecated-slot', 'error-text']));
});

test('names the new page property and attribute as well as the numbering change', (t) => {
  const findings = usageOf(t, {
    'page.html': '<lr-thread-list source-page="0"></lr-thread-list>\n<lr-thread-list [sourcePage]="i"></lr-thread-list>',
  });
  assert.equal(findings.length, 2);
  assert.match(findings[0].message, /"source-page-number".*Counts from 1/);
  assert.match(findings[1].message, /"sourcePageNumber".*Counts from 1/);
});
