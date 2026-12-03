import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import { measureThemeBootstrap } from './generate-theme-bootstrap.mjs';

const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve('@web/dev-server-esbuild'))('esbuild');
// Compile only this source entry in memory: exercise the actual serialized bootstrap,
// independently of a potentially stale package build or a hand-written algorithm mirror.
const compiled = await esbuild.build({
  entryPoints: [fileURLToPath(new URL('../src/theme/theme.ts', import.meta.url))],
  bundle: true, write: false, format: 'iife', globalName: 'theme', platform: 'browser', minify: true,
});
const api = vm.runInNewContext(`${compiled.outputFiles[0].text}\ntheme;`);
const fixed = { 'data-lr-look': 'lyra', 'data-lr-surface': 'solid', 'data-lr-density': 'compact', 'data-lr-accent': 'none' };
function execute({ cookie = '', saved = null, dark = false, script = {}, factory = {}, blocked = false, bootstrap, before } = {}) {
  const attrs = new Map(Object.entries(fixed));
  const scriptAttrs = new Map(Object.entries(script ?? {}));
  const properties = new Map([['--lr-theme-color-brand-fill-loud', 'purple']]);
  const root = {
    getAttribute: (name) => attrs.get(name) ?? null,
    setAttribute: (name, value) => attrs.set(name, String(value)),
    removeAttribute: (name) => attrs.delete(name),
    style: {
      getPropertyValue: (name) => properties.get(name) ?? '', getPropertyPriority: () => '',
      setProperty: (name, value) => properties.set(name, value), removeProperty: (name) => properties.delete(name),
    },
  };
  const reads = [];
  let computedReads = 0;
  const sandbox = {
    document: { cookie, documentElement: root, currentScript: script === null ? null : {
      getAttribute: (name) => scriptAttrs.get(name) ?? null,
      hasAttribute: (name) => scriptAttrs.has(name),
      setAttribute: (name, value) => scriptAttrs.set(name, String(value)),
    },
      createElement: () => { throw new Error('Mode-only restoration must not create a canvas'); } },
    localStorage: { getItem: (key) => { reads.push(key); if (blocked) throw new Error('blocked'); return typeof saved === 'string' ? saved : JSON.stringify(saved); },
      setItem: () => { throw new Error('Bootstrap must not change persistence'); } },
    CSS: { supports: () => true },
    matchMedia: () => ({ matches: dark }), getComputedStyle: () => { computedReads++; return { getPropertyValue: () => '1' }; },
  };
  before?.(root, attrs, properties);
  vm.runInNewContext(bootstrap ?? api.createLyraThemeBootstrap(factory), sandbox);
  return { attrs, scriptAttrs, properties, reads, root, computedReads };
}

for (const saved of [null, '{broken', {}, { version: 3, mode: 'dark' }, { mode: 'invalid' }]) {
  for (const dark of [false, true]) test(`mode-only fallback ${JSON.stringify(saved)} / dark=${dark}`, () => {
    const result = execute({ saved, dark, script: { 'data-lr-theme-restore': 'mode' } });
    for (const [name, value] of Object.entries(fixed)) assert.equal(result.attrs.get(name), value);
    assert.equal(result.computedReads, 0, 'mode-only restoration needs no style flush');
    assert.equal(result.attrs.get('data-lr-mode'), 'system');
    assert.equal(result.attrs.get('data-theme'), dark ? 'dark' : 'light');
    assert.deepEqual([...result.properties], [['--lr-theme-color-brand-fill-loud', 'purple']]);
  });
}
for (const mode of ['light', 'dark', 'system', 'auto', 'unset']) test(`restores only saved ${mode}`, () => {
  const result = execute({ saved: { version: 2, mode, look: 'material', treatment: 'glass', density: 'touch', accentName: 'ruby',
    tokens: { '--lr-theme-color-brand-fill-loud': '#000000' }, overrides: { '--lr-theme-radius': '9px' } }, dark: true, factory: { restore: 'mode' } });
  for (const [name, value] of Object.entries(fixed)) assert.equal(result.attrs.get(name), value);
  assert.equal(result.attrs.get('data-lr-mode'), mode === 'unset' ? undefined : mode === 'auto' ? 'system' : mode);
  assert.equal(result.attrs.get('data-theme'), mode === 'unset' ? undefined : mode === 'light' ? 'light' : 'dark');
  assert.deepEqual([...result.properties], [['--lr-theme-color-brand-fill-loud', 'purple']]);
});
test('restores the mode of an explicit v1 record like a version-less one', () => {
  for (const [saved, expected] of [[{ version: 1, mode: 'dark', accent: 'aquamarine', surface: '#0b0f1a' }, 'dark'], [{ version: 1, mode: 'auto' }, 'system']]) {
    const result = execute({ saved, factory: { restore: 'mode' } });
    assert.equal(result.attrs.get('data-lr-mode'), expected);
    assert.equal(result.attrs.get('data-theme'), expected === 'dark' ? 'dark' : 'light');
  }
});
test('blocked storage and null currentScript retain factory policy', () => {
  const result = execute({ blocked: true, dark: true, script: null, factory: { restore: 'mode' } });
  assert.equal(result.attrs.get('data-lr-surface'), 'solid');
  assert.equal(result.attrs.get('data-theme'), 'dark');
});
test('invalid script policy retains factory mode policy and custom configuration', () => {
  const result = execute({ saved: { mode: 'dark' }, factory: { restore: 'mode', storageKey: 'app-style' },
    script: { 'data-lr-theme-restore': 'MODE', 'data-lr-theme-attributes': 'data-app-mode' } });
  assert.equal(result.attrs.get('data-app-mode'), 'dark');
  assert.equal(result.attrs.get('data-theme'), undefined);
  assert.equal(result.attrs.get('data-lr-surface'), 'solid');
  assert.deepEqual(result.reads, ['app-style']);
});
test('valid script all overrides factory mode and default all remains unchanged', () => {
  for (const options of [{}, { factory: { restore: 'mode' }, script: { 'data-lr-theme-restore': 'all' } }]) {
    const result = execute(options);
    assert.equal(result.attrs.get('data-lr-look'), 'shadcn');
    assert.equal(result.attrs.get('data-lr-surface'), 'glass');
    assert.equal(result.attrs.get('data-lr-accent'), 'emerald');
  }
});
test('mode-only leaves previously owned axes and properties untouched', () => {
  const result = execute({ factory: { restore: 'mode' }, saved: { mode: 'dark' }, before: (root) => {
    root[Symbol.for('@aceshooting/lyra-ui.style-ownership.v1')] = {
      attributes: new Map([['data-lr-look', { before: 'material', priority: '', written: 'lyra' }]]),
      properties: new Map([['--lr-theme-color-brand-fill-loud', { before: 'red', priority: '', written: 'purple' }]]),
    };
  } });
  assert.equal(result.attrs.get('data-lr-look'), 'lyra');
  assert.equal(result.properties.get('--lr-theme-color-brand-fill-loud'), 'purple');
});
const profile = { version: 2, mode: 'dark', look: 'material', treatment: 'glass', density: 'touch', accentName: 'ruby',
  tokens: { '--lr-theme-radius': '12px' }, overrides: { '--lr-theme-radius': '9px' }, surfaceOpacity: 0.3 };
test('marks a runtime look only for an opted-in loader', () => {
  const script = { 'data-lr-look-styles-base': '/looks/' };
  const runtime = execute({ saved: profile, script });
  assert.equal(runtime.attrs.get('data-lr-look'), 'material');
  assert.equal(runtime.scriptAttrs.get('data-lr-look-runtime'), '');
  assert.equal(execute({ saved: profile }).scriptAttrs.has('data-lr-look-runtime'), false);
  const { tokens: _tokens, ...stylesheetProfile } = profile;
  assert.equal(execute({ saved: stylesheetProfile, script }).scriptAttrs.has('data-lr-look-runtime'), false);
});
for (const [label, options] of [
  ['factory list', { factory: { restore: ['mode', 'accent'] } }],
  ['script list', { script: { 'data-lr-theme-restore': ' mode   accent ' } }],
  ['script list over factory mode', { factory: { restore: 'mode' }, script: { 'data-lr-theme-restore': 'accent mode' } }],
]) test(`per-axis ${label} restores mode and accent while host axes stay untouched`, () => {
  const result = execute({ saved: profile, dark: true, ...options });
  assert.equal(result.attrs.get('data-lr-look'), 'lyra');
  assert.equal(result.attrs.get('data-lr-surface'), 'solid');
  assert.equal(result.attrs.get('data-lr-density'), 'compact');
  assert.equal(result.attrs.get('data-lr-accent'), 'ruby');
  assert.equal(result.attrs.get('data-lr-mode'), 'dark');
  assert.equal(result.attrs.get('data-theme'), 'dark');
  assert.deepEqual([...result.properties], [['--lr-theme-color-brand-fill-loud', 'purple']]);
});
test('unlisted mode is host-owned: no mode or resolved-mode attributes are written', () => {
  const result = execute({ saved: profile, dark: true, factory: { restore: ['look'] } });
  assert.equal(result.attrs.get('data-lr-look'), 'material');
  assert.equal(result.attrs.get('data-lr-mode'), undefined);
  assert.equal(result.attrs.get('data-theme'), undefined);
  assert.equal(result.attrs.get('data-lr-surface'), 'solid');
  assert.equal(result.attrs.get('data-lr-accent'), 'none');
  assert.equal(result.properties.get('--lr-theme-surface-opacity'), undefined, 'surface opacity belongs to the surface axis');
});
test('a clean profile writes nothing for host-owned axes', () => {
  for (const saved of [null, '{broken', {}]) {
    const result = execute({ saved, factory: { restore: ['density'] } });
    assert.deepEqual(Object.fromEntries(result.attrs), { ...fixed, 'data-lr-density': 'comfortable' });
    assert.deepEqual([...result.properties], [['--lr-theme-color-brand-fill-loud', 'purple']]);
  }
});
test('invalid restore tokens are ignored and fail safe to the configured default', () => {
  const modeOnly = execute({ saved: profile, script: { 'data-lr-theme-restore': 'mode bogus' } });
  assert.equal(modeOnly.attrs.get('data-lr-look'), 'lyra');
  assert.equal(modeOnly.attrs.get('data-lr-mode'), 'dark');
  for (const options of [{ factory: { restore: ['bogus'] } }, { script: { 'data-lr-theme-restore': 'Accent' } }, { factory: { restore: ['all', 'mode'] } }]) {
    const result = execute({ saved: profile, ...options });
    assert.equal(result.attrs.get('data-lr-look'), 'material');
    assert.equal(result.attrs.get('data-lr-surface'), 'glass');
  }
  const fallback = execute({ saved: profile, factory: { restore: ['mode', 'accent'] }, script: { 'data-lr-theme-restore': 'bogus' } });
  assert.equal(fallback.attrs.get('data-lr-look'), 'lyra');
  assert.equal(fallback.attrs.get('data-lr-accent'), 'ruby');
});
test('per-axis restoration leaves previously owned host-axis attributes and properties untouched', () => {
  const result = execute({ factory: { restore: ['mode', 'accent'] }, saved: { mode: 'dark', accentName: 'ruby' }, before: (root) => {
    root[Symbol.for('@aceshooting/lyra-ui.style-ownership.v1')] = {
      attributes: new Map([['data-lr-look', { before: 'material', priority: '', written: 'lyra' }]]),
      properties: new Map([['--lr-theme-color-brand-fill-loud', { before: 'red', priority: '', written: 'purple' }]]),
    };
  } });
  assert.equal(result.attrs.get('data-lr-look'), 'lyra');
  assert.equal(result.properties.get('--lr-theme-color-brand-fill-loud'), 'purple');
});
test('a complete axis list is the whole-profile policy', () => {
  assert.equal(api.createLyraThemeBootstrap({ restore: ['accent', 'density', 'mode', 'surface', 'look', 'shape', 'elevation', 'contrast', 'motion', 'typography', 'chartPalette'] }), api.lyraThemeBootstrap);
  assert.equal(api.createLyraThemeBootstrap({ restore: 'all' }), api.lyraThemeBootstrap);
});
test('selective option restore follows the same validated profile on the server and before paint', () => {
  const saved = { version: 2, motion: 'reduce', contrast: 'invalid', shape: 'square', typography: 'automatic', chartPalette: 'material' };
  const result = execute({ saved, factory: { defaults: { contrast: 'more' }, restore: ['motion', 'contrast', 'chartPalette'] } });
  assert.equal(result.attrs.get('data-lr-motion'), 'reduce');
  assert.equal(result.attrs.get('data-lr-contrast'), 'more');
  assert.equal(result.attrs.get('data-lr-chart-palette'), 'material');
  assert.equal(result.attrs.has('data-lr-shape'), false);
  const attrs = api.lyraStyleAttributes(api.parseLyraStyleRecord(saved));
  assert.equal(attrs['data-lr-typography'], 'automatic');
  assert.equal(attrs['data-lr-shape'], 'square');
  assert.equal(attrs['data-lr-contrast'], undefined);
  assert.equal(result.computedReads, 0);
});
test('restores Glass profile opacity from factory or classic-script configuration and respects saved fields and restore ownership', () => {
  const token = '--lr-theme-surface-opacity';
  const factory = { defaults: { surfaceOpacity: 0.72 } };
  const script = { 'data-lr-theme-defaults': '{"surfaceOpacity":0.41}' };
  for (const [options, expected] of [
    [{ factory }, '0.72'], [{ factory, blocked: true }, '0.72'], [{ factory, script }, '0.41'],
    [{ factory, script, saved: { version: 2, surfaceOpacity: 'invalid' } }, '0.41'],
    [{ factory, script, saved: { version: 2, surfaceOpacity: 0 } }, '0'],
    [{ factory, saved: { version: 2, surfaceOpacity: 0.6 } }, undefined],
    [{ factory: { defaults: { surfaceOpacity: 1.5 } } }, '1'],
    [{ script: { 'data-lr-theme-defaults': '{"surfaceOpacity":-0.8}' } }, '0'],
    [{ script: { 'data-lr-theme-defaults': '{"surfaceOpacity":"0.4"}' } }, undefined],
  ]) assert.equal(execute(options).properties.get(token), expected);
  const host = execute({ factory: { ...factory, restore: 'mode' }, before: (_root, _attrs, properties) => properties.set(token, '0.93') });
  assert.equal(host.properties.get(token), '0.93');
  assert.equal(api.startLyraStyle(factory).surfaceOpacity, 0.72);
  assert.equal(api.startLyraStyle().surfaceOpacity, 0.6);
});
test('factory policy serialization stays script-safe', () => {
  const script = api.createLyraThemeBootstrap({ restore: 'mode', storageKey: '</script>\u2028\u2029' });
  assert.doesNotMatch(script, /<\/|<!--|<script|\u2028|\u2029/i);
  assert.doesNotThrow(() => new vm.Script(script));
});
console.log('In-memory standalone bootstrap bytes:', measureThemeBootstrap(api.lyraThemeBootstrap));

const testing = await esbuild.build({
  entryPoints: [fileURLToPath(new URL('../src/testing/index.ts', import.meta.url))],
  bundle: true, write: false, format: 'iife', globalName: 'testing', platform: 'browser', minify: true,
});
const loadTesting = (globals = {}) => vm.runInNewContext(`${testing.outputFiles[0].text}\ntesting;`, globals);
const runBootstrap = loadTesting({ process }).runLyraThemeBootstrap;
const lightDefaults = {
  'data-lr-look': 'shadcn', 'data-lr-density': 'comfortable', 'data-lr-surface': 'glass',
  'data-lr-accent': 'emerald', 'data-lr-mode': 'system', 'data-lr-theme': 'light', 'data-theme': 'light',
};

test('the testing bundle reports the helper requirement only when called without the Node loader', () => {
  for (const globals of [{}, { process: {} }]) {
    const unsupportedTesting = loadTesting(globals);
    assert.equal(typeof unsupportedTesting.installJsdomShims, 'function');
    assert.throws(() => unsupportedTesting.runLyraThemeBootstrap(), /requires Node\.js 22\.3 or later/);
  }
});

test('the testing helper paints independent light and dark defaults after absent, malformed or denied reads', () => {
  for (const options of [{}, { stored: null }, { stored: '{broken' }, { stored: '{"version":999,"mode":"dark"}' },
    { storageDenied: true, stored: { mode: 'dark', look: 'material' } },
    { readStorage() { throw new Error('denied'); } }]) {
    assert.deepEqual({ ...runBootstrap(options) }, lightDefaults);
    assert.deepEqual({ ...runBootstrap({ ...options, systemDark: true }) }, {
      ...lightDefaults, 'data-lr-theme': 'dark', 'data-theme': 'dark',
    });
  }
});

test('the testing helper paints v1, legacy auto and v2 attributes from actual records', () => {
  assert.deepEqual({ ...runBootstrap({ stored: { version: 1, mode: 'dark', accent: null } }) }, {
    ...lightDefaults, 'data-lr-mode': 'dark', 'data-lr-theme': 'dark', 'data-theme': 'dark', 'data-lr-accent': 'none',
  });
  assert.deepEqual({ ...runBootstrap({ stored: { mode: 'auto', look: 'terminal' }, systemDark: true }) }, {
    ...lightDefaults, 'data-lr-look': 'terminal', 'data-lr-theme': 'dark', 'data-theme': 'dark',
  });
  const saved = { version: 2, look: 'material', treatment: 'solid', density: 'touch',
    mode: 'light', surfaceOpacity: 0.3, accent: { brand: '#123456', success: '#abcdef' } };
  const defaults = { surfaceOpacity: 0.8, look: 'terminal' };
  const result = runBootstrap({ stored: saved, systemDark: true, defaults });
  assert.equal(result['data-lr-look'], 'material');
  assert.equal(result['data-lr-surface'], 'solid');
  assert.equal(result['data-lr-density'], 'touch');
  assert.equal(result['data-lr-theme'], 'light');
  assert.equal(result['data-lr-accent'], 'custom');
  assert.equal(execute({ saved, factory: { defaults } }).properties.get('--lr-theme-surface-opacity'), '0.3');
});

test('the testing helper reads the configured key and each result starts with a fresh root', () => {
  const records = new Map([
    ['lyra-theme', '{"mode":"dark"}'],
    ['app-theme', '{"version":2,"mode":"light","accentName":"ruby"}'],
  ]);
  const keys = [];
  const readStorage = (key) => { keys.push(key); return records.get(key) ?? null; };
  const full = runBootstrap({ readStorage, storageKey: 'app-theme' });
  assert.equal(full['data-lr-accent'], 'ruby');
  full['data-lr-mode'] = 'unset';
  assert.deepEqual({ ...runBootstrap({ readStorage, restore: 'mode' }) }, {
    'data-lr-mode': 'dark', 'data-lr-theme': 'dark', 'data-theme': 'dark',
  });
  assert.deepEqual({ ...runBootstrap({ stored: { mode: 'unset' }, restore: 'mode' }) }, {});
  assert.deepEqual({ ...runBootstrap({ readStorage, storageDenied: true }) }, lightDefaults);
  assert.deepEqual(keys, ['app-theme', 'lyra-theme']);
});


test('the classic asset restores an encoded cookie without touching localStorage', () => {
  const script = { 'data-lr-theme-storage': 'cookie', 'data-lr-theme-storage-key': 'shared theme', 'data-lr-theme-restore': 'mode' };
  const cookie = 'other=value; shared%20theme=' + encodeURIComponent('{"version":1,"mode":"dark"}');
  const result = execute({ script, cookie });
  assert.equal(result.attrs.get('data-lr-mode'), 'dark');
  assert.deepEqual(result.reads, []);
  const options = { storage: { type: 'cookie' }, storageKey: 'shared theme', stored: { mode: 'dark' } };
  assert.equal(runBootstrap(options)['data-lr-mode'], 'dark');
  assert.equal(runBootstrap({ ...options, storageDenied: true })['data-lr-mode'], 'system');
  assert.equal(execute({ script, cookie: 'shared%20theme=%ZZ' }).attrs.get('data-lr-mode'), 'system');
});

test('server starts and explicit setters isolate per-request adapters', () => {
  const records = new Map([['site', '{"version":2,"mode":"dark"}']]);
  const storage = { get: key => records.get(key) ?? null, set: (key, value) => records.set(key, value) };
  assert.equal(api.startLyraStyle({ storageKey: 'site', storage }).mode, 'dark');
  assert.equal(api.setLyraStyle({ mode: 'light' }, { storageKey: 'site', storage }).mode, 'light');
  assert.equal(JSON.parse(records.get('site')).mode, 'light');
  assert.equal(api.startLyraStyle({ storageKey: 'site', storage: { get: () => null } }).mode, 'system');
});
