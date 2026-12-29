import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./lyra-ui.mjs', import.meta.url));

test('checks component, global and retained token names within the requested source paths', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-tokens-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const run = (...args) => spawnSync(process.execPath, [cli, 'check-tokens', ...args], { cwd, encoding: 'utf8' });
  const put = (path, content) => writeFileSync(join(cwd, path), content);
  mkdirSync(join(cwd, 'app', 'nested'), { recursive: true });
  mkdirSync(join(cwd, 'app', 'node_modules'));
  put('app/good.css', `:root {
    --lr-activity-feed-bg: var(--lr-theme-color-brand-fill-loud);
    padding: var(--lr-size-0-02em);
    color: var(--lr-color-text, var(--_lr-private));
    /* --lr-ignored-comment: var(--lr-unknown); */
  }`);
  put('app/nested/style.ts', 'const sheet = css`p { color: var(\n  --lr-color-texts, red); }`;');
  put('app/view.html', '<p style="--lr-typo: transparent"></p>');
  put('app/notes.md', 'var(--lr-unscanned)');
  put('app/node_modules/vendor.css', 'x { color: var(--lr-vendor); }');
  put('outside.css', 'x { color: var(--lr-outside); }');
  const clean = run('app/**/*.css');
  assert.equal(clean.status, 0, clean.stderr);
  const selected = run('app/**/*.{ts,html}');
  assert.equal(selected.status, 1, selected.stderr);
  assert.match(selected.stderr, /style\.ts:2:3: Unknown token --lr-color-texts\. Did you mean --lr-color-text\?/);
  put('own.css', 'x { width: var(--lr-my-app-sidebar-width); }');
  const distant = run('own.css');
  assert.equal(distant.status, 1, distant.stderr);
  assert.match(distant.stderr, /Unknown token --lr-my-app-sidebar-width\.\n/);
  assert.match(selected.stderr, /view\.html:1:11: Unknown token --lr-typo/);
  const directory = run('app', 'app/good.css');
  assert.match(directory.stdout, /Checked 3 file\(s\), found 2 unknown/);
  assert.doesNotMatch(directory.stderr, /vendor|outside|unscanned/);
  assert.equal(run('app/missing*.ts').status, 2);
  assert.equal(run('app/good.css', 'missing').status, 2);
  assert.equal(run('--help').status, 0);
});

test('scans the current directory by default and handles static CSSOM operations and object declarations', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-cssom-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, 'widget.tsx'), [
    "style.setProperty('--lr-color-text', 'red');",
    "const sheet = { '--lr-color-texts': 'red' };",
    "style.getPropertyValue('--lr-color-texts');",
    "style.removeProperty('--lr-color-texts');",
    "// style.setProperty('--lr-ignored', 'red');",
  ].join('\n'));
  const scan = spawnSync(process.execPath, [cli, 'check-tokens'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 1, scan.stderr);
  assert.match(scan.stdout, /Checked 1 file\(s\), found 3 unknown/);
  assert.deepEqual([...scan.stderr.matchAll(/widget\.tsx:(\d+):\d+: Unknown token --lr-color-texts/g)].map(match => Number(match[1])), [2, 3, 4]);
  assert.doesNotMatch(scan.stderr, /--lr-ignored/);
  const option = spawnSync(process.execPath, [cli, 'check-tokens', '--unknown'], { cwd, encoding: 'utf8' });
  assert.equal(option.status, 2);
  assert.match(option.stderr, /Unknown option --unknown/);
});

test('checks tokens in module extensions and reports empty targets without skipping other paths', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-module-files-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const run = (...args) => spawnSync(process.execPath, [cli, 'check-tokens', ...args], { cwd, encoding: 'utf8' });
  mkdirSync(join(cwd, 'src'));
  mkdirSync(join(cwd, 'empty'));
  const files = ['cjs', 'cts', 'mjs', 'mts'].map(extension => `view.${extension}`);
  for (const file of files) {
    writeFileSync(join(cwd, 'src', file), "// style.setProperty('--lr-commented', 'red');\nstyle.setProperty('--lr-color-texts', 'red');\n");
  }

  const result = run('empty', 'src');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /note: No source files matched empty/);
  assert.match(result.stdout, /Checked 4 file\(s\), found 4 unknown/);
  for (const file of files) assert.ok(result.stderr.includes(`${file}:2:20: Unknown token --lr-color-texts`));
  assert.doesNotMatch(result.stderr, /--lr-commented/);
  assert.equal(run('empty').status, 2);
  assert.equal(run('src', 'missing').status, 2);
  assert.equal(run('src', 'empty/*.ts').status, 2);
});

test('knows every documented theme input and the tokens installed companion packages declare', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-companions-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const run = () => spawnSync(process.execPath, [cli, 'check-tokens', 'app'], { cwd, encoding: 'utf8' });
  mkdirSync(join(cwd, 'app'));
  writeFileSync(join(cwd, 'app', 'theme.css'), `:root {
    --lr-theme-border-radius-container: 1rem;
    --lr-theme-form-control-radius: 0.5rem;
    --lr-theme-table-row-height: 2rem;
    --lr-theme-font-family-heading: serif;
    --lr-theme-space-xs: 0.2rem;
    --lr-companion-heading-size: var(--lr-font-size-lg);
  }`);
  const before = run();
  assert.equal(before.status, 1, before.stderr);
  assert.doesNotMatch(before.stderr, /--lr-theme-/);
  assert.match(before.stderr, /Unknown token --lr-companion-heading-size/);
  const companion = join(cwd, 'node_modules', '@aceshooting', 'lyra-gen');
  mkdirSync(companion, { recursive: true });
  writeFileSync(join(companion, 'package.json'), JSON.stringify({ name: '@aceshooting/lyra-gen', customElements: 'custom-elements.json', exports: { './package.json': './package.json', './custom-elements.json': './custom-elements.json' } }));
  writeFileSync(join(companion, 'custom-elements.json'), JSON.stringify({ modules: [{ declarations: [{ cssProperties: [{ name: '--lr-companion-heading-size' }] }] }] }));
  const after = run();
  assert.equal(after.status, 0, after.stderr);
  assert.match(after.stdout, /Checked 1 file\(s\), found 0 unknown/);
});

test('accepts every custom property the manifest documents and every input a documented token reads', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-documented-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const read = name => JSON.parse(readFileSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), 'utf8'));
  const names = new Set();
  for (const module of read('custom-elements.json').modules ?? []) {
    for (const declaration of module.declarations ?? []) for (const property of declaration.cssProperties ?? []) names.add(property.name);
  }
  const visit = group => {
    if (typeof group.$value === 'string') for (const match of group.$value.matchAll(/var\(\s*(--lr-[\w-]+)/g)) names.add(match[1]);
    for (const [key, value] of Object.entries(group)) if (key !== '$extensions' && value && typeof value === 'object') visit(value);
  };
  visit(read('design-tokens.json'));
  // The subtree lever the shared icon-button token reads; documented, but declared by no element.
  assert.ok(names.has('--lr-icon-button-size-scope'));
  writeFileSync(join(cwd, 'documented.css'), `:root {\n${[...names].sort().map(name => `  ${name}: initial;`).join('\n')}\n}`);
  const scan = spawnSync(process.execPath, [cli, 'check-tokens', 'documented.css'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 0, scan.stderr);
  assert.match(scan.stdout, /found 0 unknown/);
});

test('accepts custom properties that theme modules document and that shipped stylesheets declare', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-theme-modules-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, 'theme.css'), `:root {
  --lr-gemstone-selected-color: var(--lr-color-brand);
  --lr-gemstone-selected-blur: 0.25rem;
  --lr-gemstone-selected-shine-duration: 2s;
  --lr-theme-surface-opacity: 0.72;
  --lr-theme-surface-opacityy: 0.72;
}`);
  const scan = spawnSync(process.execPath, [cli, 'check-tokens', 'theme.css'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 1, scan.stderr);
  assert.match(scan.stdout, /found 1 unknown/);
  assert.match(scan.stderr, /theme\.css:6:3: Unknown token --lr-theme-surface-opacityy\. Did you mean --lr-theme-surface-opacity\?/);
});

test('accepts the documented surface chrome fill and opacity inputs', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-surface-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, 'surface.css'), `.lr-surface-chrome {
  --lr-surface-background: white;
  --lr-theme-surface-opacity: 1;
}`);
  const scan = spawnSync(process.execPath, [cli, 'check-tokens', 'surface.css'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 0, scan.stderr);
  assert.match(scan.stdout, /found 0 unknown/);
});

test('accepts every public input a shipped stylesheet reads, not only those it declares', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-stylesheet-inputs-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const source = fileURLToPath(new URL('../src/', import.meta.url));
  const names = new Set();
  for (const file of readdirSync(source, { recursive: true }).map(String)) {
    if (!file.endsWith('.css')) continue;
    for (const match of readFileSync(join(source, file), 'utf8').matchAll(/var\(\s*(--lr-[\w-]+)/g)) names.add(match[1]);
  }
  // Inputs the native styles, layout utilities and surface chrome read with a fallback but never declare.
  for (const name of ['--lr-surface-background', '--lr-native-dialog-padding', '--lr-prose-max-inline-size']) assert.ok(names.has(name), name);
  writeFileSync(join(cwd, 'inputs.css'), `:root {\n${[...names].sort().map(name => `  ${name}: initial;`).join('\n')}\n}`);
  const scan = spawnSync(process.execPath, [cli, 'check-tokens', 'inputs.css'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 0, scan.stderr);
  assert.match(scan.stdout, /found 0 unknown/);
});

test('scans a symlinked target and keeps reading after a comment opener inside a string', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-tokens-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const run = (...args) => spawnSync(process.execPath, [cli, 'check-tokens', ...args], { cwd, encoding: 'utf8' });
  mkdirSync(join(cwd, 'real'));
  writeFileSync(join(cwd, 'real', 'a.css'), '.x { content: "/*"; color: var(--lr-typo); }\n/* don\'t: var(--lr-ignored) */\n');
  writeFileSync(join(cwd, 'real', 'b.html'), '<p style="color: red; /* var(--lr-inline-note) */" title="<!-- var(--lr-bang-note) --!>">Don\'t <!-- var(--lr-hidden) --!> can\'t var(--lr-after-bang)</p><!--> var(--lr-after-empty) <!---> var(--lr-after-dash)' + '<!--'.repeat(200_000) + `<i title="${'/*'.repeat(200_000)}"></i>`);
  symlinkSync(join(cwd, 'real'), join(cwd, 'linked'), 'dir');
  symlinkSync(join(cwd, 'real', 'a.css'), join(cwd, 'linked.css'));
  for (const target of ['linked', 'linked.css']) {
    const result = run(target);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Unknown token --lr-typo/);
    if (target === 'linked') for (const live of ['after-bang', 'after-empty', 'after-dash']) assert.match(result.stderr, new RegExp(`Unknown token --lr-${live}`));
    assert.doesNotMatch(result.stderr, /ignored|inline-note|bang-note|hidden/);
  }
});

test('accepts every --lr-theme-* hook a shipped stylesheet reads', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-theme-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, 'theme.css'), `:root {
    --lr-theme-icon-stroke-width: 2;
    --lr-theme-progress-ring-track-width: 3px;
    --lr-theme-swatch-picker-fill-size: 1rem;
  }`);
  const scan = spawnSync(process.execPath, [cli, 'check-tokens'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 0, scan.stderr);
});

test('keeps scanning TS/TSX after // comments containing /* or <!-- and strings containing //', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-ts-comments-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, 'block-in-line.ts'), [
    '// TODO: strip /* comments',
    'export const styles = css`:host { color: var(--lr-after-block-opener); }`;',
    '// strip <!-- markers',
    'export const more = css`:host { background: var(--lr-after-html-opener); }`;',
    'const url = css`:host { background: url(https://example.com/a.png); color: var(--lr-after-url); }`;',
    'const s = "a // b"; const t = { \'--lr-after-string-slashes\': \'1\' };',
    'const x = 1;// var(--lr-trailing-ignored)',
  ].join('\n'));
  const scan = spawnSync(process.execPath, [cli, 'check-tokens', 'block-in-line.ts'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 1, scan.stderr);
  assert.match(scan.stdout, /Checked 1 file\(s\), found 4 unknown/);
  for (const name of [
    '--lr-after-block-opener',
    '--lr-after-html-opener',
    '--lr-after-url',
    '--lr-after-string-slashes',
  ]) {
    assert.match(scan.stderr, new RegExp(`Unknown token ${name}\\.`));
  }
  assert.doesNotMatch(scan.stderr, /--lr-trailing-ignored/);
});

test('scans dot-prefixed glob targets consistently with dot-prefixed directory arguments', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-dot-glob-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  mkdirSync(join(cwd, '.storybook', 'nested'), { recursive: true });
  mkdirSync(join(cwd, '.storybook', '.hidden'), { recursive: true });
  mkdirSync(join(cwd, '.storybook', 'node_modules'), { recursive: true });
  writeFileSync(join(cwd, '.storybook', 'preview.ts'), 'const s = css`:host { color: var(--lr-storybook-typo); }`;\n');
  writeFileSync(join(cwd, '.storybook', '.hidden', 'skip.ts'), 'const s = css`:host { color: var(--lr-hidden-skip); }`;\n');
  writeFileSync(join(cwd, '.storybook', 'node_modules', 'vendor.ts'), 'const s = css`:host { color: var(--lr-vendor-skip); }`;\n');

  const dirScan = spawnSync(process.execPath, [cli, 'check-tokens', '.storybook'], { cwd, encoding: 'utf8' });
  const globScan = spawnSync(process.execPath, [cli, 'check-tokens', '.storybook/**/*.ts'], { cwd, encoding: 'utf8' });
  assert.equal(dirScan.status, 1, dirScan.stderr);
  assert.equal(globScan.status, 1, globScan.stderr);
  assert.match(globScan.stdout, /Checked 1 file\(s\), found 1 unknown/);
  assert.match(globScan.stderr, /Unknown token --lr-storybook-typo/);
  assert.doesNotMatch(globScan.stderr, /--lr-hidden-skip|--lr-vendor-skip/);
});

test('accepts all documented shared public tokens without false rejections', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-shared-public-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, 'shared.css'), `:root {
    background: var(--lr-color-fill-quiet);
    background: var(--lr-color-fill-normal);
    background: var(--lr-color-fill-loud);
    border-color: var(--lr-color-border-quiet);
    border-color: var(--lr-color-border-normal);
    border-color: var(--lr-color-border-loud);
    color: var(--lr-color-on-quiet);
    color: var(--lr-color-on-normal);
    color: var(--lr-color-on-loud);
    z-index: var(--lr-overlay-stack-base);
    inline-size: var(--lr-app-rail-inline-footprint);
    gap: var(--lr-form-control-gap);
  }`);
  const scan = spawnSync(process.execPath, [cli, 'check-tokens', 'shared.css'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 0, scan.stderr);
  assert.match(scan.stdout, /Checked 1 file\(s\), found 0 unknown/);
});

test('scans js, jsx, mjs, cjs, vue, svelte, scss, and astro files and strips line comments cleanly', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-extensions-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const files = {
    'a.js': "// var(--lr-js-ignored)\nconst ok = 'var(--lr-color-text)';\nstyle.setProperty('--lr-js-bad', '1');\n",
    'b.jsx': "export const C = () => <div style={{ '--lr-jsx-bad': '1', '--lr-color-surface': '#fff' }} />;\n",
    'c.mjs': "export const s = { '--lr-mjs-bad': '1' };\n",
    'd.cjs': "module.exports = { '--lr-cjs-bad': '1' };\n",
    'e.vue': '<template><div :style="\'--lr-color-text: red\'"></div></template>\n<style>.x { color: var(--lr-vue-bad); }</style>\n',
    'f.svelte': '<style>/* var(--lr-svelte-ignored) */ .x { color: var(--lr-svelte-bad); }</style>\n',
    'g.scss': "// var(--lr-scss-ignored)\n$x: var(--lr-color-text);\n.y { background: url(https://example.com/bg.png); color: var(--lr-scss-bad); }\n",
    'h.astro': '<style>.x { color: var(--lr-astro-bad); }</style>\n',
  };
  for (const [name, content] of Object.entries(files)) writeFileSync(join(cwd, name), content);
  const scan = spawnSync(process.execPath, [cli, 'check-tokens'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 1, scan.stderr);
  assert.match(scan.stdout, /Checked 8 file\(s\), found 8 unknown/);
  for (const ext of ['js', 'jsx', 'mjs', 'cjs', 'vue', 'svelte', 'scss', 'astro']) {
    assert.match(scan.stderr, new RegExp(`Unknown token --lr-${ext}-bad\\.`));
  }
  assert.doesNotMatch(scan.stderr, /ignored/);
});

test('accepts component-published runtime properties while still rejecting misspellings with suggestions', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-published-runtime-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, 'layout.css'), `.workspace {
    padding-inline-start: var(--lr-app-rail-inline-footprint, 0px);
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-popover));
  }\n`);
  writeFileSync(join(cwd, 'measure.ts'), [
    "const width = getComputedStyle(el).getPropertyValue('--lr-app-rail-inline-footprint');",
    "const layer = getComputedStyle(el).getPropertyValue('--lr-overlay-stack-index');",
    'void width; void layer;',
  ].join('\n'));
  const clean = spawnSync(process.execPath, [cli, 'check-tokens', 'layout.css', 'measure.ts'], { cwd, encoding: 'utf8' });
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /Checked 2 file\(s\), found 0 unknown/);

  const misspelled = '--lr-app-rail-inline-' + 'footprnt';
  writeFileSync(join(cwd, 'typo.css'), `.workspace {\n  padding-inline-start: var(${misspelled}, 0px);\n}\n`);
  const rejected = spawnSync(process.execPath, [cli, 'check-tokens', 'typo.css'], { cwd, encoding: 'utf8' });
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stdout, /Checked 1 file\(s\), found 1 unknown/);
  assert.match(
    rejected.stderr,
    new RegExp(`typo\\.css:2:29: Unknown token ${misspelled}\\. Did you mean --lr-app-rail-inline-footprint\\?`),
  );
});
