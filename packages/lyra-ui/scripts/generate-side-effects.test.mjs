import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverComponentSideEffectModules } from './generate-side-effects.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = mkdtempSync(join(tmpdir(), 'lyra-side-effects-'));

try {
  // The fixture tree lives outside this package (a mkdtemp'd /tmp directory), so a bare-specifier
  // import inside the COPIED generate-side-effects.mjs below (it now parses with `oxc-parser` for
  // behavior-based discovery) would otherwise fail to resolve: Node's ESM resolver walks up from
  // the importing file's own location, which is nowhere near this repo's node_modules once copied.
  // Symlinking this package's own node_modules into the fixture root puts it back on that walk.
  symlinkSync(join(scriptDir, '..', 'node_modules'), join(fixtureRoot, 'node_modules'), 'dir');
  const fixtureScripts = join(fixtureRoot, 'scripts');
  const fixtureInventory = join(fixtureScripts, 'fixtures');
  const componentDir = join(fixtureRoot, 'src', 'components', 'forms', 'test-control');
  const familyDir = join(fixtureRoot, 'src', 'components', 'forms');
  const stylesDir = join(fixtureRoot, 'src', 'styles');
  const translationsDir = join(fixtureRoot, 'src', 'translations');
  mkdirSync(fixtureScripts, { recursive: true });
  mkdirSync(fixtureInventory, { recursive: true });
  mkdirSync(componentDir, { recursive: true });
  mkdirSync(stylesDir, { recursive: true });
  mkdirSync(translationsDir, { recursive: true });

  mkdirSync(join(fixtureScripts, 'lib'), { recursive: true });
  for (const script of [
    'generate-side-effects.mjs',
    'generate-theme-bootstrap.mjs',
    'is-main-module.mjs',
    'lib/fs-walk.mjs',
    'lib/ssr-component-registration.mjs',
  ]) {
    copyFileSync(join(scriptDir, script), join(fixtureScripts, script));
  }
  // A bare top-level call in a `.class.ts` module must NOT, by itself, pull the file into
  // discovery: its class export is always referenced by its sibling registration entry's
  // `defineElement()` call, so it is never independently tree-shaken away in practice -- the
  // codebase deliberately keeps such modules OUT of sideEffects (see
  // `installFormControlLabelSupport`'s own doc comment in src/internal/form-control-labels.ts).
  writeFileSync(
    join(componentDir, 'test-control.class.ts'),
    'installInternalHook();\nexport class TestControl {}\n',
  );
  writeFileSync(join(componentDir, 'test-control.ts'), 'defineElement();\n');
  writeFileSync(
    join(fixtureRoot, 'src', 'components', 'lr-test-control.ts'),
    "export * from './forms/test-control/test-control.js';\n",
  );
  writeFileSync(
    join(fixtureInventory, 'component-inventory.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        components: [
          {
            tag: 'lr-test-control',
            classModule: 'src/components/forms/test-control/test-control.class.ts',
            registrationModule: 'src/components/forms/test-control/test-control.ts',
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(join(familyDir, 'index.ts'), "export * from './test-control/test-control.js';\n");
  // A bare `-peer.ts` and a QUALIFIED `-peer-bulk.ts`. Both exist purely for their import-time
  // side effect, so both must survive production tree shaking. The qualified form is the one that
  // shipped broken: `flag-peer-bulk.js` was 11.2.0's headline <lr-flag> entry point and the
  // bare-suffix regex could not see it, so a bundler honouring `sideEffects` dropped the module
  // outright -- an import that compiled and then silently did nothing at runtime.
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-peer.ts'),
    "setResolver(load());\n",
  );
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-peer-bulk.ts'),
    "setResolver(loadBulk());\n",
  );
  // A side-effect-only module whose filename matches NONE of the three old shape tests (no
  // `-register`/`-peer` suffix, not literally `index.ts`, not a top-level `lr-*.ts` alias) -- the
  // exact shape a hypothetical `flag-loader.ts` / `flag-bootstrap.ts` would be. Discovery must find
  // it from its actual top-level side-effecting call, not its name.
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-bootstrap.ts'),
    'bootstrapTestControl();\n',
  );
  // Setup of a class the module itself declares is dead once that class is unused; the same call
  // aimed at another module's class, or fed by a further call, still counts.
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-shared.ts'),
    'export abstract class Shared {}\ninstallAliases(Shared.prototype);\n' +
      'installAccessors(Shared.prototype, (host) => host.input(), { methods: false });\n',
  );
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-foreign.ts'),
    "import { Shared } from './test-control-shared.js';\ninstallAliases(Shared.prototype);\nexport const x = 1;\n",
  );
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-fed.ts'),
    'export class Fed {}\ninstallAliases(Fed.prototype, register());\n',
  );
  // Import-time effects behind a guard, and a module whose only content is a bare import of one.
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-guarded.ts'),
    "if (typeof document !== 'undefined') {\n  try { bootstrapTestControl(); } catch {}\n}\n",
  );
  writeFileSync(join(familyDir, 'test-control', 'test-control-loader.ts'), "import './test-control-guarded.js';\n");
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-adapter.ts'),
    "import './test-control-guarded.js';\nexport const adapter = {};\n",
  );
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-helper.ts'),
    "import { x } from './test-control-guarded.js';\nexport function help() { if (x) x(); }\n",
  );
  // `verbatimModuleSyntax` emits `export { type X } from` as `export {} from`, which still evaluates
  // the target; only a statement-level `export type` disappears.
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-inline-types.ts'),
    "export { type Guarded } from './test-control-guarded.js';\n",
  );
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-statement-types.ts'),
    "export type { Guarded } from './test-control-guarded.js';\n",
  );
  // Inline type exports give a bare-importing module no value that could keep it.
  writeFileSync(
    join(familyDir, 'test-control', 'test-control-typed-loader.ts'),
    "import './test-control-guarded.js';\ninterface Options { on: boolean }\nexport { type Options };\n",
  );
  writeFileSync(join(fixtureRoot, 'src', 'lyra.ts'), "export * from './components/forms/test-control/test-control.class.js';\n");
  writeFileSync(join(fixtureRoot, 'src', 'all.ts'), "import './components/forms/index.js';\n");
  mkdirSync(join(fixtureRoot, 'src', 'ssr'), { recursive: true });
  writeFileSync(join(fixtureRoot, 'src', 'ssr', 'all.ts'), "import '../components/forms/index.js';\n");
  writeFileSync(join(fixtureRoot, 'src', 'autoloader.ts'), 'export function discover() {}\n');
  writeFileSync(join(fixtureRoot, 'src', 'autoloader-cdn.ts'), "start(document);\n");
  writeFileSync(join(fixtureRoot, 'src', 'hydration.ts'), "installHydrationSupport();\n");
  writeFileSync(join(stylesDir, 'native.css'), '.lr-native button { color: var(--lr-color-text); }\n');
  writeFileSync(join(stylesDir, 'utilities.css'), '.lr-stack { display: flex; }\n');
  writeFileSync(join(fixtureRoot, 'src', 'theme.css'), ':root { --lr-test: 1; }\n');
  writeFileSync(join(translationsDir, 'fr.ts'), "registerLyraLocale('fr', {});\n");
  writeFileSync(
    join(fixtureRoot, 'package.json'),
    `${JSON.stringify(
      {
        name: 'side-effects-fixture',
        exports: {
          './autoloader-cdn.js': {
            types: './dist/autoloader-cdn.d.ts',
            default: './dist/autoloader-cdn.js',
          },
          './hydration.js': {
            types: './dist/hydration.d.ts',
            default: './dist/hydration.js',
          },
          './theme-bootstrap.js': './dist/theme/theme-bootstrap.js',
          './theme-color-bootstrap.js': './dist/theme/theme-color-bootstrap.js',
        },
        sideEffects: ['./stale.js'],
      },
      null,
      2,
    )}\n`,
  );

  execFileSync(process.execPath, [join(fixtureScripts, 'generate-side-effects.mjs')], {
    cwd: fixtureRoot,
    stdio: 'pipe',
  });

  const first = readFileSync(join(fixtureRoot, 'package.json'), 'utf8');
  const generated = JSON.parse(first).sideEffects;
  assert.deepEqual(generated, [...generated].sort(), 'generated entries must be deterministic and sorted');
  assert.deepEqual(generated, [
    './dist/all.js',
    './dist/autoloader-cdn.js',
    './dist/components/forms/index.js',
    './dist/components/forms/test-control/test-control-bootstrap.js',
    './dist/components/forms/test-control/test-control-fed.js',
    './dist/components/forms/test-control/test-control-foreign.js',
    './dist/components/forms/test-control/test-control-guarded.js',
    './dist/components/forms/test-control/test-control-inline-types.js',
    './dist/components/forms/test-control/test-control-loader.js',
    './dist/components/forms/test-control/test-control-peer-bulk.js',
    './dist/components/forms/test-control/test-control-peer.js',
    './dist/components/forms/test-control/test-control-typed-loader.js',
    './dist/components/forms/test-control/test-control.js',
    './dist/components/lr-test-control.js',
    './dist/hydration.js',
    './dist/ssr/all.js',
    './dist/styles/native.css',
    './dist/styles/utilities.css',
    './dist/theme.css',
    './dist/theme/theme-bootstrap.js',
    './dist/theme/theme-color-bootstrap.js',
    './src/all.ts',
    './src/autoloader-cdn.ts',
    './src/components/forms/index.ts',
    './src/components/forms/test-control/test-control-bootstrap.ts',
    './src/components/forms/test-control/test-control-fed.ts',
    './src/components/forms/test-control/test-control-foreign.ts',
    './src/components/forms/test-control/test-control-guarded.ts',
    './src/components/forms/test-control/test-control-inline-types.ts',
    './src/components/forms/test-control/test-control-loader.ts',
    './src/components/forms/test-control/test-control-peer-bulk.ts',
    './src/components/forms/test-control/test-control-peer.ts',
    './src/components/forms/test-control/test-control-typed-loader.ts',
    './src/components/forms/test-control/test-control.ts',
    './src/components/lr-test-control.ts',
    './src/hydration.ts',
    './src/ssr/all.ts',
    './src/styles/native.css',
    './src/styles/utilities.css',
    './src/theme.css',
    './src/translations/fr.ts',
  ]);
  assert.equal(
    generated.includes('./src/lyra.ts'),
    false,
    'the registration-free package root must stay tree-shakeable',
  );
  assert.equal(
    generated.includes('./dist/lyra.js'),
    false,
    'the compiled registration-free package root must stay tree-shakeable',
  );
  assert.equal(generated.includes('./src/autoloader.ts'), false, 'manual autoloader must stay tree-shakeable');
  assert.equal(generated.includes('./dist/autoloader.js'), false, 'compiled manual autoloader must stay tree-shakeable');
  assert.equal(
    generated.includes('./src/components/forms/test-control/test-control.class.ts'),
    false,
    'a bare top-level call inside a .class.ts module must not pull it into discovery',
  );
  assert.equal(
    generated.includes('./dist/components/forms/test-control/test-control.class.js'),
    false,
    'the compiled .class.ts module must stay tree-shakeable too',
  );

  execFileSync(process.execPath, [join(fixtureScripts, 'generate-side-effects.mjs')], {
    cwd: fixtureRoot,
    stdio: 'pipe',
  });
  assert.equal(
    readFileSync(join(fixtureRoot, 'package.json'), 'utf8'),
    first,
    'regeneration must be byte-for-byte idempotent',
  );

  // The authored optional-look script needs both its route and its retention entry.
  const run = () => execFileSync(process.execPath, [join(fixtureScripts, 'generate-side-effects.mjs')], { cwd: fixtureRoot, stdio: 'pipe' });
  const lookScript = join(fixtureRoot, 'src', 'theme', 'optional-look-bootstrap.mjs');
  mkdirSync(dirname(lookScript), { recursive: true });
  writeFileSync(lookScript, '(() => {})();\n');
  assert.throws(run, /optional-look-bootstrap\.mjs must export script/);
  const routed = JSON.parse(first);
  routed.exports['./theme/optional-look-bootstrap.mjs'] = './dist/theme/optional-look-bootstrap.mjs';
  writeFileSync(join(fixtureRoot, 'package.json'), `${JSON.stringify(routed, null, 2)}\n`);
  run();
  const retained = JSON.parse(readFileSync(join(fixtureRoot, 'package.json'), 'utf8')).sideEffects;
  assert.ok(retained.includes('./dist/theme/optional-look-bootstrap.mjs'));
  assert.ok(retained.includes('./src/theme/optional-look-bootstrap.mjs'));
  unlinkSync(lookScript);
  assert.throws(run, /public side-effect script is missing/);
  writeFileSync(join(fixtureRoot, 'package.json'), first);

  unlinkSync(join(fixtureScripts, 'generate-theme-bootstrap.mjs'));
  assert.throws(
    () => execFileSync(process.execPath, [join(fixtureScripts, 'generate-side-effects.mjs')], {
      cwd: fixtureRoot,
      stdio: 'pipe',
    }),
    /public side-effect generator is missing/,
  );
  copyFileSync(join(scriptDir, 'generate-theme-bootstrap.mjs'), join(fixtureScripts, 'generate-theme-bootstrap.mjs'));

  writeFileSync(
    join(fixtureInventory, 'component-inventory.json'),
    `${JSON.stringify({ schemaVersion: 999, components: [] }, null, 2)}\n`,
  );
  assert.throws(
    () =>
      execFileSync(process.execPath, [join(fixtureScripts, 'generate-side-effects.mjs')], {
        cwd: fixtureRoot,
        stdio: 'pipe',
      }),
    /Command failed/,
    'an unknown inventory schema must fail closed instead of deleting component side effects',
  );

  writeFileSync(
    join(fixtureInventory, 'component-inventory.json'),
    `${JSON.stringify({ schemaVersion: 1, components: [] }, null, 2)}\n`,
  );
  unlinkSync(join(fixtureRoot, 'src', 'autoloader-cdn.ts'));
  assert.throws(
    () =>
      execFileSync(process.execPath, [join(fixtureScripts, 'generate-side-effects.mjs')], {
        cwd: fixtureRoot,
        stdio: 'pipe',
      }),
    /Command failed/,
    'deleting a curated side-effect source must fail closed',
  );
  writeFileSync(join(fixtureRoot, 'src', 'autoloader-cdn.ts'), "start(document);\n");

  const stalePackage = JSON.parse(readFileSync(join(fixtureRoot, 'package.json'), 'utf8'));
  delete stalePackage.exports['./hydration.js'];
  writeFileSync(join(fixtureRoot, 'package.json'), `${JSON.stringify(stalePackage, null, 2)}\n`);
  assert.throws(
    () =>
      execFileSync(process.execPath, [join(fixtureScripts, 'generate-side-effects.mjs')], {
        cwd: fixtureRoot,
        stdio: 'pipe',
      }),
    /Command failed/,
    'a curated side-effect source without its matching public export must fail closed',
  );
} finally {
  rmSync(fixtureRoot, { recursive: true, force: true });
}

// A call runs at import time whichever statement holds it. The register entries that serve two file
// formats make their only call inside a `for...of`.
const callStatements = {
  'block': '{ install(); }',
  'conditional': 'ready ? install() : undefined;',
  'do-while': 'do { install(); } while (false);',
  'for': 'for (let i = 0; i < 2; i++) { install(i); }',
  'for-in': 'for (const key in kinds) { install(key); }',
  'for-of': 'for (const kind of kinds) { install(kind); }',
  'for-of-guarded': 'for (const kind of kinds) if (kind) { try { install(kind); } catch {} }',
  'for-of-unbraced': 'for (const kind of kinds) install(kind);',
  'if-for-of': 'if (kinds.length) { for (const kind of kinds) void install(kind); }',
  'labelled': 'outer: for (const kind of kinds) { for (const other of kinds) { if (other) continue outer; install(kind); } }',
  'logical': 'ready && install();',
  'logical-left': 'install() && ready;',
  'conditional-test': 'install() ? ready : undefined;',
  'optional-call': 'registry.install?.();',
  'sequence': '(prepare, install());',
  'switch': "switch (mode) { case 'a': break; default: install(); }",
  'while': 'while (pending()) { install(); }',
};
const inertStatements = {
  'loop-of-assignments': 'for (let i = 0; i < 2; i++) { table[i] = i; }',
  'loop-of-local-setup': 'export class Shared {}\nfor (const names of lists) installAliases(Shared.prototype, names);',
  'logical-without-call': 'ready && (globalReady = true);',
  'loop-in-function': 'export function installAll() { for (const kind of kinds) install(kind); }',
};
const statementsRoot = mkdtempSync(join(tmpdir(), 'lyra-side-effect-statements-'));
try {
  for (const [name, source] of Object.entries({ ...callStatements, ...inertStatements })) {
    writeFileSync(join(statementsRoot, `${name}.ts`), `${source}\nexport const marker = 1;\n`);
  }
  assert.deepEqual(
    discoverComponentSideEffectModules(statementsRoot),
    Object.keys(callStatements).map((name) => `${name}.ts`).sort(),
  );
} finally {
  rmSync(statementsRoot, { recursive: true, force: true });
}

console.log('sideEffects generator retention and determinism tests passed.');
