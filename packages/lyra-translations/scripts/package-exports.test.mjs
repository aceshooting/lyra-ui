import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stageScripts } from '../../../scripts/lib/coverage/staged-script.mjs';
import { shippedLocales, translationExports } from './package-exports.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const uiDir = join(packageDir, '..', 'lyra-ui');
const NAME = '@aceshooting/lyra-translations';
const entry = (locale, families, scope = NAME, name = locale) => ({ locale, aggregateImport: `${scope}/${name}.js`,
  familyImports: Object.fromEntries(families.map((family) => [family, `${scope}/${name}/${family}.js`])) });
// A complete locale, a regional one with fewer slices, the source language and a pseudo-locale.
const LIST = { locales: [entry('fr', ['forms', 'charts']), entry('en-GB', ['forms']), { locale: 'en', familyImports: {} },
  entry('ar-XB', [], '@aceshooting/lyra-ui/translations/pseudo')] };

test('names each shipped locale and every slice of an incomplete one', () => {
  assert.deepEqual(shippedLocales(LIST).map(({ name }) => name), ['fr', 'en-GB']);
  // A catalog keeps its file name when the locale tag is the canonical form of another one.
  assert.deepEqual(Object.keys(translationExports({ locales: [entry('fil', ['forms'], NAME, 'tl')] })), ['./tl.js', './tl/*.js', './package.json']);
  assert.deepEqual(Object.keys(translationExports(LIST)), ['./fr.js', './fr/*.js', './en-GB.js', './en-GB/forms.js', './package.json']);
});

test('every specifier locales.json lists resolves through the committed exports', () => {
  const { exports } = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  const listed = [...readFileSync(join(uiDir, 'locales.json'), 'utf8').matchAll(/@aceshooting\/lyra-translations\/([^"]+)\.js/gu)].map(([, path]) => path);
  assert.ok(listed.length > 1000);
  for (const path of listed) {
    assert.ok(exports[`./${path}.js`] ?? exports[`./${path.split('/')[0]}/*.js`], path);
  }
});

test('the CLI writes the derived exports into the manifest', (context) => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-translations-exports-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const own = join(root, 'packages/lyra-translations'), ui = join(root, 'packages/lyra-ui');
  const [script] = stageScripts({ from: packageDir, to: own, files: ['scripts/package-exports.mjs'] });
  stageScripts({ from: uiDir, to: ui, files: ['scripts/is-main-module.mjs'] });
  writeFileSync(join(own, 'package.json'), JSON.stringify({ name: NAME, exports: { './*.js': './dist/*.js' } }));
  writeFileSync(join(ui, 'locales.json'), JSON.stringify(LIST));
  assert.equal(execFileSync(process.execPath, [script], { encoding: 'utf8' }), 'lyra-translations exports written: 5 entries.\n');
  assert.deepEqual(JSON.parse(readFileSync(join(own, 'package.json'), 'utf8')), { name: NAME, exports: translationExports(LIST) });
});

test('TypeScript and Node refuse locales and slices that are not shipped', (context) => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-translations-types-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const installed = join(root, 'node_modules', NAME);
  const files = { 'package.json': JSON.stringify({ name: NAME, type: 'module', exports: translationExports(LIST) }) };
  for (const file of ['fr.js', 'fr/forms.js', 'fr/charts.js', 'en-GB.js', 'en-GB/forms.js']) files[`dist/${file}`] = '';
  for (const file of ['side-effect-only.d.ts', 'fr.d.ts', 'types/forms.d.ts', 'types/charts.d.ts']) files[`dist/${file}`] = 'export {};\n';
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(installed, file)), { recursive: true });
    writeFileSync(join(installed, file), content);
  }
  const shipped = ['fr.js', 'fr/forms.js', 'fr/charts.js', 'en-GB.js', 'en-GB/forms.js'];
  const refused = ['fil.js', 'en-GB/charts.js', 'fr/nope.js', 'en.js', 'ar-XB.js'];
  writeFileSync(join(root, 'package.json'), '{"type":"module"}');
  writeFileSync(join(root, 'valid.ts'), shipped.map((file) => `import '${NAME}/${file}';\nvoid import('${NAME}/${file}');\n`).join(''));
  writeFileSync(join(root, 'refused.ts'), refused.map((file) => `// @ts-expect-error not shipped\nimport '${NAME}/${file}';\n// @ts-expect-error not shipped\nvoid import('${NAME}/${file}');\n`).join(''));
  const manifest = createRequire(join(uiDir, 'package.json')).resolve('typescript/package.json');
  const tsc = join(dirname(manifest), JSON.parse(readFileSync(manifest, 'utf8')).bin.tsc);
  for (const [module, moduleResolution] of [['nodenext', 'nodenext'], ['esnext', 'bundler']]) {
    const result = spawnSync(process.execPath, [tsc, '--noEmit', '--strict', '--noUncheckedSideEffectImports', '--target', 'es2022', '--module', module,
      '--moduleResolution', moduleResolution, '--types', '', 'valid.ts', 'refused.ts'], { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, `${moduleResolution}: ${result.stdout}${result.stderr}`);
  }
  const resolves = (file) => spawnSync(process.execPath, ['--input-type=module', '-e', `await import('${NAME}/${file}')`], { cwd: root }).status === 0;
  assert.deepEqual([...shipped, ...refused, 'fr.d.ts'].filter(resolves), shipped);
});
