import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  DOCUMENT_LAYER_SCOPES,
  DOCUMENT_LAYER_SCOPE_ATTRIBUTES,
  DOCUMENT_LAYER_SENTINEL,
  HOST_LOCAL_TOKENS,
  IN_TREE_SCOPE_SELECTOR,
  buildDocumentLayerCss,
  buildHostLocalRules,
  buildHostPreferenceCss,
  classifySharedTokens,
  derivedClosure,
  documentLayerIdOf,
  layerConsumedInputs,
  layerDeclarations,
  hostReadInputs,
  pairModes,
  validateDocumentLayer,
} from './document-token-layer.mjs';
import { projectDefaultTokenSource, readCanonicalTokens, readLayerOrderStatement } from './generate-design-tokens.mjs';
import { readDeclarations } from './css-declarations.mjs';
import { THEME_SCOPE_VOCABULARY } from './theme-scope-vocabulary.generated.mjs';
import { migrateThemeScopes } from './migration-theme-scopes.mjs';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const requireFromPackage = createRequire(path.join(packageDir, 'package.json'));
const esbuild = createRequire(requireFromPackage.resolve('@web/dev-server-esbuild'))('esbuild');
const source = projectDefaultTokenSource(readCanonicalTokens(packageDir), packageDir);
const layerOrder = readLayerOrderStatement(packageDir);
const layerCss = buildDocumentLayerCss(source, layerOrder);
const read = (relative) => readFileSync(path.join(packageDir, relative), 'utf8');

test('the adopted layer and tokens-root.css are byte-identical, and the runtime module carries it', async () => {
  const tokensRoot = read('src/styles/tokens-root.css');
  assert.ok(tokensRoot.endsWith(`\n\n${layerCss}`), 'tokens-root.css ends with the generated layer text');
  const module = read('src/internal/document-tokens.generated.ts');
  const textModule = read('src/internal/document-token-css.generated.ts');
  const textJs = esbuild.transformSync(textModule, { loader: 'ts', format: 'esm' }).code;
  const { DOCUMENT_TOKEN_CSS } = await import(
    `data:text/javascript;base64,${Buffer.from(textJs).toString('base64')}`,
  );
  assert.equal(DOCUMENT_TOKEN_CSS, layerCss,
    'document-token-css.generated.ts matches buildDocumentLayerCss(source, layerOrder) byte for byte');
  assert.doesNotMatch(textModule, /^(?:import\b|export .* from )/m, 'the text module stands alone, so its dynamic import adds nothing else');
  // Components import the identity statically and the text/preference arms only dynamically: keep them apart.
  assert.ok(!module.includes('DOCUMENT_TOKEN_CSS'), 'the statically imported module never carries the layer text');
  assert.ok(!module.includes('HOST_TOKEN_CSS'), 'the statically imported module drops unused HOST_TOKEN_CSS');
  assert.ok(!module.includes('HOST_PREFERENCE_TOKEN_CSS'), 'the statically imported module never carries preference arms');
  assert.ok(module.includes(`export const DOCUMENT_TOKEN_LAYER_ID = '${documentLayerIdOf(layerCss)}';`));
});

test('DOCUMENT_LAYER_SCOPE_ATTRIBUTES is derived directly from IN_TREE_SCOPE_SELECTOR with no hand-maintained drift', () => {
  const derived = [...new Set(Array.from(IN_TREE_SCOPE_SELECTOR.matchAll(/\[(data-[a-z-]+)\]/g), (match) => match[1]))];
  assert.deepEqual([...DOCUMENT_LAYER_SCOPE_ATTRIBUTES], derived);
  assert.deepEqual(THEME_SCOPE_VOCABULARY.scopeAttributes, derived);
  assert.ok(DOCUMENT_LAYER_SCOPE_ATTRIBUTES.includes('data-lr-theme-scope'));
  assert.ok(DOCUMENT_LAYER_SCOPE_ATTRIBUTES.includes('data-lr-design-token-mode'));
});

test('host preference arms live in a standalone lazy module and host-tokens.styles.ts carries only host-local rules', async () => {
  const prefCss = buildHostPreferenceCss(source);
  const prefModule = read('src/internal/host-preference-tokens.generated.ts');
  const prefJs = esbuild.transformSync(prefModule, { loader: 'ts', format: 'esm' }).code;
  const { HOST_PREFERENCE_TOKEN_CSS } = await import(
    `data:text/javascript;base64,${Buffer.from(prefJs).toString('base64')}`,
  );
  assert.equal(HOST_PREFERENCE_TOKEN_CSS, prefCss,
    'host-preference-tokens.generated.ts matches buildHostPreferenceCss(source) byte for byte');
  assert.doesNotMatch(prefModule, /^(?:import\b|export .* from )/m,
    'host-preference-tokens.generated.ts stands alone so dynamic import pulls nothing else');

  const glass = JSON.parse(read('tokens/surfaces/glass.json'));
  const expectedLocalRules = buildHostLocalRules(source, glass);
  const hostTokensSource = read('src/internal/host-tokens.styles.ts');
  assert.equal(hostTokensSource.includes('HOST_TOKEN_CSS'), false,
    'host-tokens.styles.ts does not eagerly import HOST_TOKEN_CSS');
  for (const rule of expectedLocalRules) {
    assert.ok(hostTokensSource.includes(rule), `host-tokens.styles.ts includes generated host-local rule: ${rule}`);
  }
});

/** Resolves every mode-switch pair in `value` as the cascade does in `mode`. */
function resolveMode(value, mode) {
  let out = '';
  let index = 0;
  for (;;) {
    const start = value.indexOf('var(--_lr-', index);
    const match = start === -1 ? null : /^var\((--_lr-(?:dark|light)-on),/.exec(value.slice(start));
    if (start === -1) return out + value.slice(index);
    if (!match) {
      out += value.slice(index, start + 1);
      index = start + 1;
      continue;
    }
    let depth = 0;
    let end = start;
    for (; end < value.length; end++) {
      if (value[end] === '(') depth++;
      else if (value[end] === ')' && --depth === 0) break;
    }
    const fallback = value.slice(start + match[0].length, end);
    const applies = (match[1] === '--_lr-dark-on') === (mode === 'light');
    out += value.slice(index, start) + (applies ? resolveMode(fallback, mode) : '');
    index = end + 1;
  }
}

test('mode pairs share their common wrappers and pair only the tokens that differ', () => {
  assert.equal(pairModes({ light: 'red', dark: 'red' }), 'red');
  assert.equal(
    pairModes({ light: 'var(--lr-theme-color-surface, #ffffff)', dark: 'var(--lr-theme-color-surface, #0a0a0a)' }),
    'var(--lr-theme-color-surface, var(--_lr-dark-on,#ffffff)var(--_lr-light-on,#0a0a0a))',
  );
  assert.equal(
    pairModes({ light: 'color-mix(in srgb, #e5e5e5 50%, white)', dark: 'color-mix(in srgb, rgb(255 255 255 / 0.1) 50%, white)' }),
    'color-mix(in srgb, var(--_lr-dark-on,#e5e5e5)var(--_lr-light-on,rgb(255 255 255 / 0.1)) 50%, white)',
  );
  // Never in the name argument of var(): the whole var() differs.
  assert.equal(
    pairModes({ light: 'var(--lr-theme-a, red)', dark: 'var(--lr-theme-b, red)' }),
    'var(--_lr-dark-on,var(--lr-theme-a, red))var(--_lr-light-on,var(--lr-theme-b, red))',
  );
  // Two differing literals: one balanced run from the first difference to the last.
  assert.equal(
    pairModes({ light: '0 1px 2px rgb(0 0 0 / 0.1)', dark: '0 1px 2px rgb(0 0 0 / 0.4)' }),
    '0 1px 2px rgb(0 0 0 / var(--_lr-dark-on,0.1)var(--_lr-light-on,0.4))',
  );
  assert.equal(
    pairModes({ light: '0 1px rgb(0 0 0 / 0.1), 0 2px rgb(0 0 0 / 0.1)', dark: '0 1px rgb(0 0 0 / 0.4), 0 2px rgb(0 0 0 / 0.5)' }),
    '0 1px var(--_lr-dark-on,rgb(0 0 0 / 0.1), 0 2px rgb(0 0 0 / 0.1))var(--_lr-light-on,rgb(0 0 0 / 0.4), 0 2px rgb(0 0 0 / 0.5))',
  );
  assert.equal(pairModes({ light: 'a b', dark: 'a' }), 'var(--_lr-dark-on,a b)var(--_lr-light-on,a)');
});

test('every hoisted mode pair resolves to exactly the light and dark values it replaces', () => {
  const declarations = layerDeclarations(source);
  let pairs = 0;
  for (const [name, values] of declarations) {
    if (values.light === values.dark) continue;
    pairs++;
    const value = pairModes(values);
    assert.equal(resolveMode(value, 'light'), resolveMode(values.light, 'light'), `${name} (light)`);
    assert.equal(resolveMode(value, 'dark'), resolveMode(values.dark, 'dark'), `${name} (dark)`);
    assert.ok(value.length < `var(--_lr-dark-on,${values.light})var(--_lr-light-on,${values.dark})`.length || !values.light.startsWith('var(--lr-theme-'),
      `${name}: a shared input wrapper is written once`);
  }
  assert.ok(pairs > 50, `the layer has its mode pairs (${pairs})`);
});

test('the layer validates: every name it reads is declared, an input, or an allowed private switch', () => {
  assert.deepEqual(validateDocumentLayer(source), []);
});

test('a layer output that reads a host-declared token must be host-local', () => {
  const broken = structuredClone(source);
  broken.tokens['--lr-zz-probe'] = {
    type: 'dimension', group: 'control', scope: 'shared', description: 'probe token for the guard test',
    values: { light: 'var(--lr-form-control-radius)' },
  };
  assert.match(validateDocumentLayer(broken).join('\n'), /--lr-zz-probe: reads host-declared --lr-form-control-radius/);
});

test('the shared tokens partition into layer, host-local, specialist and form-control families', () => {
  const { layer, hostLocal, specialist, formControl } = classifySharedTokens(source);
  assert.deepEqual([...hostLocal].sort(), [...HOST_LOCAL_TOKENS].sort());
  assert.ok(layer.length > 200);
  assert.ok(specialist.every((name) => /^--lr-(?:color-chart-|graph-|terminal-)/.test(name)));
  assert.ok(formControl.every((name) => name.startsWith('--lr-form-control-')));
  for (const name of layer) assert.ok(!hostLocal.includes(name) && !specialist.includes(name));
});

test('the glass companions equal the per-mode record they replace', () => {
  const record = read('src/internal/tokens.styles.ts');
  const darkAt = record.indexOf('/* @media (prefers-color-scheme: dark) */');
  const light = new Map([...record.slice(0, darkAt).matchAll(/^\s*(--_lr-glass-[a-z-]+):\s*(.+);\s*$/gm)].map((match) => [match[1], match[2]]));
  const declarations = layerDeclarations(source);
  for (const [name, value] of light) {
    if (name === '--_lr-glass-dark-anchor') continue;
    // A glass host derives its qualified focus colour itself; a scope-level declaration would be
    // guaranteed-invalid there and would beat the host's own :host rule from the outer tree.
    if (name === '--_lr-glass-qualified-focus-ring-color') {
      assert.equal(declarations.has(name), false, name);
      continue;
    }
    assert.equal(declarations.get(name)?.light, value, name);
  }
});

test('every media-conditioned arm is emitted at the scopes and on the host, with its derived set', () => {
  const scopeArms = new Map();
  for (const declaration of readDeclarations(layerCss)) {
    const media = declaration.atRules.find((prelude) => prelude.startsWith('@media'));
    if (!media || media.includes('prefers-color-scheme')) continue;
    if (!scopeArms.has(media)) scopeArms.set(media, new Set());
    scopeArms.get(media).add(declaration.property);
  }
  const hostArms = new Map();
  for (const declaration of readDeclarations(buildHostPreferenceCss(source))) {
    assert.equal(declaration.selector, ':host');
    const media = declaration.atRules.find((prelude) => prelude.startsWith('@media'));
    if (!hostArms.has(media)) hostArms.set(media, new Set());
    hostArms.get(media).add(declaration.property);
  }
  assert.deepEqual([...scopeArms.keys()].sort(), [...hostArms.keys()].sort());
  const declarations = layerDeclarations(source);
  for (const [media, names] of scopeArms) {
    const host = hostArms.get(media);
    for (const name of names) assert.ok(host.has(name), `${media}: ${name} is missing from the host arm`);
    for (const name of derivedClosure(declarations, [...names])) assert.ok(host.has(name), `${media}: derived ${name} is missing from the host arm`);
  }
  assert.ok(hostArms.get('@media (prefers-reduced-motion:reduce)').has('--lr-transition-interactive'));
  assert.ok(hostArms.get('@media (forced-colors:active)').has('--lr-focus-ring'));
});

test('every scope rule uses the full closed scope list so non-color inputs re-derive at every boundary', () => {
  const selectors = new Set(
    readDeclarations(layerCss)
      .filter((declaration) => declaration.property.startsWith('--lr-') && !declaration.atRules.some((r) => r.startsWith('@media')))
      .map((declaration) => declaration.selector),
  );
  assert.deepEqual([...selectors], [DOCUMENT_LAYER_SCOPES.join(',')]);
  for (const scope of ['.lr-light', '.lr-dark', '[data-lr-mode]', '[data-lr-theme]', '[data-lr-accent]', '[data-lr-contrast]', '[data-lr-elevation]']) {
    assert.equal(DOCUMENT_LAYER_SCOPES.includes(scope), true, `scope list includes ${scope}`);
  }
  const byProp = new Map(
    readDeclarations(layerCss)
      .filter((declaration) => declaration.property.startsWith('--lr-') && !declaration.atRules.some((r) => r.startsWith('@media')))
      .map((declaration) => [declaration.property, declaration.selector]),
  );
  assert.equal(byProp.get('--lr-color-surface'), DOCUMENT_LAYER_SCOPES.join(','));
  assert.equal(byProp.get('--lr-shadow-m'), DOCUMENT_LAYER_SCOPES.join(','));
  assert.equal(byProp.get('--lr-size-1rem'), DOCUMENT_LAYER_SCOPES.join(','));
  assert.equal(byProp.get('--lr-space-m'), DOCUMENT_LAYER_SCOPES.join(','));
  assert.equal(byProp.get('--lr-font'), DOCUMENT_LAYER_SCOPES.join(','));
});

test('explicit mode attributes override legacy mode classes across tokens-root, theme-core, and theme.css', () => {
  for (const relative of ['src/styles/tokens-root.css', 'src/theme-core.css', 'src/theme.css']) {
    const css = read(relative);
    assert.ok(css.includes(".lr-dark:not([data-lr-mode='light']):not([data-lr-theme='light'])"), `${relative}: .lr-dark yields to explicit light mode`);
    assert.ok(css.includes(".lr-light:not([data-lr-mode='dark']):not([data-lr-theme='dark'])"), `${relative}: .lr-light yields to explicit dark mode`);
    assert.ok(css.includes("[data-lr-theme='dark']:not([data-lr-mode='light'])"), `${relative}: data-lr-theme=dark yields to data-lr-mode=light`);
    assert.ok(css.includes("[data-lr-theme='light']:not([data-lr-mode='dark'])"), `${relative}: data-lr-theme=light yields to data-lr-mode=dark`);
  }
});

test('document layer includes explicit contrast and motion switches and forced-colors mappings for all 45 palette slots', () => {
  for (const selector of [
    ":where([data-lr-contrast='system'])",
    ":where([data-lr-contrast='more'])",
    ":where([data-lr-motion='system'])",
    ":where([data-lr-motion='reduce'])",
  ]) {
    assert.ok(layerCss.includes(`${selector}{`), `layer includes ${selector}`);
  }
  const hostCss = buildHostPreferenceCss(source);
  const forcedScope = new Set(
    readDeclarations(layerCss)
      .filter((d) => d.atRules.includes('@media (forced-colors:active)'))
      .map((d) => d.property),
  );
  const forcedHost = new Set(
    readDeclarations(hostCss)
      .filter((d) => d.atRules.includes('@media (forced-colors:active)'))
      .map((d) => d.property),
  );
  for (const variant of ['brand', 'success', 'warning', 'danger', 'neutral']) {
    for (const role of ['fill', 'border', 'on']) {
      for (const emphasis of ['quiet', 'normal', 'loud']) {
        const name = `--lr-color-${variant}-${role}-${emphasis}`;
        assert.ok(forcedScope.has(name), `document layer forced-colors maps ${name}`);
        assert.ok(forcedHost.has(name), `host arm forced-colors maps ${name}`);
      }
    }
  }
  // Host preference arms simplify unconditional switch fallbacks and omit shadowed glass intermediates.
  assert.equal(hostCss.includes('var(--_lr-motion-transition,'), false, 'reduced-motion host arm strips dead transition fallbacks');
  assert.equal(hostCss.includes('var(--_lr-preference-quiet-color,'), false, 'increased-contrast host arm strips dead quiet-color fallbacks');
  assert.equal(forcedHost.has('--_lr-glass-qualified-border'), false, 'forced-colors host arm omits shadowed glass border');
  assert.equal(forcedHost.has('--_lr-glass-qualified-border-strong'), false, 'forced-colors host arm omits shadowed glass strong border');
  assert.equal(forcedHost.has('--_lr-glass-qualified-text-quiet'), false, 'forced-colors host arm omits shadowed glass quiet text');
});

test('the input split is generated and disjoint', () => {
  const consumed = layerConsumedInputs(source);
  const hostRead = hostReadInputs(source);
  assert.deepEqual(THEME_SCOPE_VOCABULARY.consumedInputs, consumed);
  assert.deepEqual(hostRead.filter((name) => consumed.includes(name)), []);
  assert.ok(hostRead.includes('--lr-theme-color-chart-1') && hostRead.includes('--lr-theme-icon-button-size'));
});

test('the theme-scopes rule marks inline inputs and feeding outputs, and reports the rest', () => {
  const lit = [
    'html`<div style="--lr-theme-space-m: 1rem"></div>',
    '<section class="lr-dark" style="--lr-theme-space-m: 1rem"></section>',
    '<lr-button style="--lr-transition-fast: 0s"></lr-button>',
    '<span style="--lr-theme-color-chart-1: red"></span>',
    '${rows.map((row) => html`<li style=${styleMap({ "--lr-theme-color-text-normal": row })}></li>`)}`;',
    "el.style.setProperty('--lr-theme-space-m', '1px');",
    'css`.card { --lr-theme-space-m: 1px } :root { --lr-theme-space-l: 1px } .x { --lr-color-border: red }`;',
  ].join('\n');
  const result = migrateThemeScopes(lit, { file: 'fixture.ts' });
  assert.equal(result.changes.length, 3);
  assert.match(result.content, /<div data-lr-theme-scope style=/);
  assert.match(result.content, /<section class="lr-dark" style=/);
  assert.match(result.content, /<lr-button data-lr-theme-scope style="--lr-transition-fast: 0s">/);
  assert.match(result.content, /<span style="--lr-theme-color-chart-1: red">/);
  assert.deepEqual(result.warnings.map((warning) => warning.warningCode).sort(), [
    'THEME_SCOPE_CSS_INPUT_REVIEW',
    'THEME_SCOPE_DYNAMIC_INPUT_REVIEW',
    'THEME_SCOPE_OUTPUT_REVIEW',
    'THEME_SCOPE_REPEATED_REVIEW',
  ]);
  assert.match(migrateThemeScopes('<div style={{ "--lr-theme-space-m": "1rem" }} />', { file: 'a.tsx' }).content, /data-lr-theme-scope=""/);
  assert.equal(migrateThemeScopes(result.content, { file: 'fixture.ts' }).changes.length, 0, 'idempotent');
  const double = migrateThemeScopes('@import "@aceshooting/lyra-ui/theme.css";\n@import "@aceshooting/lyra-ui/tokens-root.css";\n', { file: 'app.css' });
  assert.deepEqual(double.warnings.map((warning) => [warning.warningCode, warning.line]), [['THEME_SCOPE_DOUBLE_LAYER_REVIEW', 2]]);
  assert.deepEqual(migrateThemeScopes('@import "@aceshooting/lyra-ui/tokens-root.css";\n', { file: 'app.css' }).warnings, []);
});

test('theme.css ends with the same layer, so importing it makes the constructed copy unnecessary', () => {
  const theme = read('src/theme.css');
  const body = layerCss.slice(layerCss.indexOf('\n') + 1);
  assert.equal(theme.endsWith(body), true);
  assert.equal(theme.split(DOCUMENT_LAYER_SENTINEL).length, 2, 'one sentinel declaration');
});

test('custom-property cardinality stays within budget on :root and at a neutral scope', async () => {
  const { customPropertyCardinality } = await import('./theme-boundary-lint.mjs');
  const counts = customPropertyCardinality(read('src/theme.css'));
  // Reduced via axis-partitioning and dropping redundant size/specialist/unused-follow root vars.
  const BUDGET = { root: 700, marker: 265 };
  assert.ok(counts.root <= BUDGET.root, `:root declares ${counts.root} custom properties (budget ${BUDGET.root})`);
  assert.ok(counts.marker <= BUDGET.marker, `a neutral scope declares ${counts.marker} custom properties (budget ${BUDGET.marker})`);
  assert.equal(counts.marker, layerDeclarations(source).size, 'a neutral scope re-derives the document layer and nothing else');
});
