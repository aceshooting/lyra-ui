#!/usr/bin/env node
import { concreteThemeCss, validateLook, readStyleModel, defaultStyleInputs, replaceStyleFallbacks, FALLBACK_OWNED_THEME_INPUT } from './style-axes-model.mjs';
import { isMainModule } from './is-main-module.mjs';
import { buildOptionPresetInterchange, readOptionPresetSources } from './generate-option-presets.mjs';
import {
  DOCUMENT_LAYER_SCOPES,
  DOCUMENT_LAYER_SENTINEL,
  IN_TREE_SCOPE_SELECTOR,
  buildChartHostCss,
  buildDocumentLayerCss,
  buildGlassFocusRingDeclarations,
  buildGraphHostCss,
  buildHostLocalRules,
  buildHostPreferenceCss,
  buildTerminalHostCss,
  classifySharedTokens,
  documentLayerIdOf,
  layerConsumedInputs,
  themeScopeVocabulary,
  validateDocumentLayer,
} from './document-token-layer.mjs';

// Generates every design-tool view from tokens/canonical-tokens.json. The JSON source is authored
// and authoritative; this script never discovers token metadata by scraping TypeScript. Runtime
// styles are read only by `verifyRuntimeTokenParity()` as a fail-closed drift check.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { compareCodeUnits } from './lib/compare-code-units.mjs';

const defaultPackageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MODES = Object.freeze(['light', 'dark', 'forcedColors', 'reducedMotion']);
const TOKEN_TYPES = new Set([
  'color', 'dimension', 'duration', 'fontFamily', 'fontWeight', 'number', 'shadow', 'string',
]);
const VALUE_CLASSIFICATIONS = new Set([
  'semantic-global', 'component-role', 'audited-fixed-geometry',
]);
const RAMP_VARIANTS = Object.freeze(['brand', 'danger', 'neutral', 'success', 'warning']);
const RAMP_STEPS = Object.freeze(['05', '10', '20', '30', '40', '50', '60', '70', '80', '90', '95']);
const TOOLING_RAMP_TOKENS = new Set(RAMP_VARIANTS.flatMap(variant =>
  RAMP_STEPS.map(step => `--lr-ramp-${variant}-${step}`)));

const normalizePath = (value) => value.replaceAll('\\', '/');
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const publishedJson = (value) => `${JSON.stringify(value)}\n`;

export function readCanonicalTokens(packageDir = defaultPackageDir) {
  return JSON.parse(readFileSync(path.join(packageDir, 'tokens', 'canonical-tokens.json'), 'utf8'));
}

export function validateCanonicalTokens(source) {
  const errors = [];
  if (source?.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  if (source?.source?.authority !== 'tokens/canonical-tokens.json') {
    errors.push('source.authority must name tokens/canonical-tokens.json');
  }
  if (source?.source?.cleanRoom !== true) errors.push('source.cleanRoom must be true');
  if (JSON.stringify(source?.modes) !== JSON.stringify(MODES)) {
    errors.push(`modes must be exactly ${MODES.join(', ')}`);
  }
  if (source?.valueNamedTokenPolicy?.growthProhibited !== true) {
    errors.push('valueNamedTokenPolicy.growthProhibited must be true');
  }
  const entries = Object.entries(source?.tokens ?? {});
  if (entries.length === 0) errors.push('tokens must not be empty');
  const sorted = [...entries].map(([name]) => name).sort(compareCodeUnits);
  if (JSON.stringify(entries.map(([name]) => name)) !== JSON.stringify(sorted)) {
    errors.push('tokens must be sorted by CSS custom-property name');
  }

  for (const [name, token] of entries) {
    if (!/^--lr-(?:theme-)?[a-z0-9-]+$/.test(name)) errors.push(`${name}: invalid token name`);
    if (!TOKEN_TYPES.has(token?.type)) errors.push(`${name}: invalid or missing type`);
    if (!/^[a-z][a-z0-9-]*$/.test(token?.group ?? '')) errors.push(`${name}: invalid or missing group`);
    if (!['theme-input', 'shared'].includes(token?.scope)) errors.push(`${name}: invalid or missing scope`);
    if (typeof token?.description !== 'string' || token.description.length < 12) {
      errors.push(`${name}: description must be at least 12 characters`);
    }
    const values = Object.entries(token?.values ?? {});
    if (values.length === 0) errors.push(`${name}: values must not be empty`);
    for (const [mode, value] of values) {
      if (!MODES.includes(mode)) errors.push(`${name}: unsupported mode ${mode}`);
      if (typeof value !== 'string' || value.length === 0) errors.push(`${name}: ${mode} value is empty`);
    }
    if (token?.scope === 'theme-input' && !name.startsWith('--lr-theme-')) {
      errors.push(`${name}: theme-input scope requires a --lr-theme-* name`);
    }
    if (token?.themeInput !== undefined && !/^--lr-theme-[a-z0-9-]+$/.test(token.themeInput)) {
      errors.push(`${name}: invalid themeInput`);
    }

    if (name.startsWith('--lr-size-')) {
      if (!VALUE_CLASSIFICATIONS.has(token?.valueNameClassification)) {
        errors.push(`${name}: missing value-name classification`);
      }
      if (token?.compatibility?.name !== name || token?.compatibility?.status !== 'retained') {
        errors.push(`${name}: compatibility name must be retained`);
      }
      if (!Array.isArray(token?.evidence) || token.evidence.length === 0) {
        errors.push(`${name}: checked-in evidence is required`);
      }
      if (token?.valueNameClassification === 'component-role' && !token?.canonicalRole) {
        errors.push(`${name}: component-role classification requires canonicalRole`);
      }
      if (token?.compatibility?.aliasOf && token.compatibility.aliasOf !== token.canonicalRole) {
        errors.push(`${name}: compatibility.aliasOf must equal canonicalRole`);
      }
    } else if (token?.valueNameClassification || token?.compatibility || token?.canonicalRole) {
      errors.push(`${name}: value-name policy metadata is only valid on --lr-size-* tokens`);
    }
  }

  const valueNamedCount = entries.filter(([name]) => name.startsWith('--lr-size-')).length;
  for (const name of TOOLING_RAMP_TOKENS) {
    if (!source?.tokens?.[name]) errors.push(`${name}: canonical palette input is missing`);
  }
  for (const [name] of entries) {
    if (name.startsWith('--lr-ramp-') && !TOOLING_RAMP_TOKENS.has(name)) {
      errors.push(`${name}: unknown palette input`);
    }
  }
  if (valueNamedCount !== source?.valueNamedTokenPolicy?.frozenCount) {
    errors.push(
      `value-named token count ${valueNamedCount} does not equal frozenCount ` +
        `${source?.valueNamedTokenPolicy?.frozenCount}`,
    );
  }
  if (source?.valueNamedTokenPolicy?.frozenCount > 89) {
    errors.push('value-named token frozenCount may never exceed the v8 ceiling of 89');
  }
  return errors;
}

function declarations(text, start = 0, end = text.length) {
  const result = [];
  for (const match of text.slice(start, end).matchAll(
    /^\s*(--lr-(?:theme-)?[a-z0-9-]+):\s*(.+);\s*$/gm,
  )) {
    result.push([match[1], match[2].trim()]);
  }
  return result;
}

/**
 * Reads the current CSS implementation for parity only. It deliberately knows nothing about
 * descriptions, classifications, groups, or design-tool names; those exist solely in the
 * canonical JSON source.
 */
export function readRuntimeTokenValues(packageDir = defaultPackageDir) {
  const records = new Map();
  const add = (name, mode, value, scope) => {
    let record = records.get(name);
    if (!record) {
      record = { scope, values: {} };
      records.set(name, record);
    }
    // Palette mode selectors repeat for the supported host/ancestor/OS routes. The base token
    // sheet also has a direction-specific safe-area override. Canonical mode metadata records the
    // first declaration; route/direction equivalence stays covered by the rendered token tests.
    if (record.values[mode] === undefined) record.values[mode] = value;
  };

  const tokensPath = path.join(packageDir, 'src', 'internal', 'tokens.styles.ts');
  const tokens = readFileSync(tokensPath, 'utf8');
  const darkMarker = tokens.indexOf('/* @media (prefers-color-scheme: dark) */');
  const auxiliaryMarker = tokens.indexOf('const auxTokens');
  const forcedMarker = tokens.indexOf('@media (forced-colors: active)', auxiliaryMarker);
  if ([darkMarker, auxiliaryMarker, forcedMarker].some((index) => index < 0)) {
    throw new Error('tokens.styles.ts mode markers changed; update the parity reader explicitly');
  }
  for (const [name, value] of declarations(tokens, 0, darkMarker)) add(name, 'light', value, 'shared');
  for (const [name, value] of declarations(tokens, darkMarker, auxiliaryMarker)) add(name, 'dark', value, 'shared');
  for (const [name, value] of declarations(tokens, auxiliaryMarker, forcedMarker)) {
    add(name, 'reducedMotion', value, 'shared');
  }
  for (const [name, value] of declarations(tokens, forcedMarker)) add(name, 'forcedColors', value, 'shared');

  const specialistPath = path.join(packageDir, 'src', 'internal', 'tokens', 'specialist-tokens.styles.ts');
  if (existsSync(specialistPath)) {
    const specialist = readFileSync(specialistPath, 'utf8');
    const specialistDark = specialist.indexOf('const darkSpecialistTokens');
    const specialistForced = specialist.indexOf('const forcedColorSpecialistTokens');
    const specialistExport = specialist.indexOf('export const specialistTokens');
    if ([specialistDark, specialistForced, specialistExport].some((index) => index < 0)) {
      throw new Error('specialist-tokens.styles.ts mode markers changed');
    }
    for (const [name, value] of declarations(specialist, 0, specialistDark)) {
      add(name, 'light', value, 'shared');
    }
    for (const [name, value] of declarations(specialist, specialistDark, specialistForced)) {
      add(name, 'dark', value, 'shared');
    }
    for (const [name, value] of declarations(specialist, specialistForced, specialistExport)) {
      add(name, 'forcedColors', value, 'shared');
    }
  }

  const palettePath = path.join(packageDir, 'src', 'internal', 'tokens', 'palette.styles.ts');
  const palette = readFileSync(palettePath, 'utf8');
  const paletteDark = palette.indexOf(":host([data-lr-theme='dark'])");
  const paletteForced = palette.indexOf('@media (forced-colors: active)');
  if (paletteDark < 0 || paletteForced < paletteDark) throw new Error('palette.styles.ts mode markers changed');
  for (const [name, value] of declarations(palette, 0, paletteDark)) add(name, 'light', value, 'shared');
  // All later dark selectors must repeat the same values, which `add()` checks.
  for (const [name, value] of declarations(palette, paletteDark, paletteForced)) add(name, 'dark', value, 'shared');
  for (const [name, value] of declarations(palette, paletteForced)) add(name, 'forcedColors', value, 'shared');

  const themePath = path.join(packageDir, 'src', 'theme.css');
  const theme = concreteThemeCss(readFileSync(themePath, 'utf8'));
  const themeDark = theme.indexOf('  .lr-dark,');
  if (themeDark < 0) throw new Error('theme.css dark-mode marker changed');
  for (const [name, value] of declarations(theme, 0, themeDark)) {
    if (name.startsWith('--lr-theme-')) add(name, 'light', value, 'theme-input');
  }
  for (const [name, value] of declarations(theme, themeDark)) {
    if (name.startsWith('--lr-theme-')) add(name, 'dark', value, 'theme-input');
  }

  // The form-control size ladder lives in its own shared stylesheet, not tokens.styles.ts, because
  // it is adopted only by form controls rather than by every LyraElement. Read just the base tier
  // (before the first `:host([size=...])` override block) and keep only the knobs that chain to a
  // `--lr-theme-*` input: tier heights, default font size and radius. Padding and gap use the
  // shared spacing scale directly.
  const sizesPath = path.join(packageDir, 'src', 'internal', 'sizes.styles.ts');
  const sizes = readFileSync(sizesPath, 'utf8');
  const sizesTierMarker = sizes.indexOf('${sizeTiersWithDefault}');
  if (sizesTierMarker < 0) {
    throw new Error('sizes.styles.ts base-tier marker changed; update the parity reader explicitly');
  }
  for (const [name, value] of declarations(sizes, 0, sizesTierMarker)) {
    if (value.startsWith('var(--lr-theme-')) add(name, 'light', value, 'shared');
  }

  return records;
}

export function verifyRuntimeTokenParity(source, packageDir = defaultPackageDir) {
  const errors = [];
  const runtime = readRuntimeTokenValues(packageDir);
  const canonical = new Map(Object.entries(source.tokens ?? {}));
  const profileInputs = defaultStyleInputs(readStyleModel(packageDir));
  for (const [name, actual] of runtime) {
    if (TOOLING_RAMP_TOKENS.has(name)) {
      errors.push(`${name}: tooling-only palette input must not be declared at runtime`);
      continue;
    }
    const expected = canonical.get(name);
    if (!expected) {
      errors.push(`${name}: runtime declaration is missing from canonical-tokens.json`);
      continue;
    }
    if (expected.scope !== actual.scope) errors.push(`${name}: scope differs from runtime`);
    for (const mode of MODES) {
      const authoredValue = expected.values?.[mode];
      const expectedValue = ['light', 'dark'].includes(mode) && authoredValue !== undefined
        ? expected.scope === 'theme-input' ? profileInputs[name]?.[mode] ?? profileInputs[name]?.light ?? authoredValue : replaceStyleFallbacks(authoredValue, profileInputs, mode, source.tokens)
        : authoredValue;
      const actualValue = actual.values?.[mode];
      if (expectedValue !== actualValue) {
        errors.push(`${name}: ${mode} is ${JSON.stringify(actualValue)}, expected ${JSON.stringify(expectedValue)}`);
      }
    }
  }
  for (const name of canonical.keys()) {
    if (runtime.has(name) || TOOLING_RAMP_TOKENS.has(name)) continue;
    if (FALLBACK_OWNED_THEME_INPUT.test(name)) {
      const sharedName = name.replace('--lr-theme-', '--lr-');
      const sharedRuntime = runtime.get(sharedName);
      const expected = canonical.get(name);
      if (sharedRuntime) {
        for (const mode of ['light', 'dark']) {
          const authoredValue = expected.values?.[mode];
          if (authoredValue === undefined) continue;
          const expectedValue = profileInputs[name]?.[mode] ?? profileInputs[name]?.light ?? authoredValue;
          const fallbackMatch = sharedRuntime.values?.[mode]?.match(new RegExp(`var\\(${name},\\s*([^)]+)\\)`));
          if (fallbackMatch?.[1]?.trim() !== expectedValue) {
            errors.push(`${name}: ${mode} fallback in ${sharedName} is ${JSON.stringify(fallbackMatch?.[1]?.trim())}, expected ${JSON.stringify(expectedValue)}`);
          }
        }
        continue;
      }
    }
    errors.push(`${name}: canonical token has no runtime declaration`);
  }
  return errors;
}

function cssInputTokens(source) {
  const inputs = new Map();
  for (const [name, token] of Object.entries(source.tokens)) {
    if (token.scope === 'theme-input') inputs.set(name, { ...token, declared: true });
    if (token.themeInput && !inputs.has(token.themeInput)) {
      const fallback = /^var\(--lr-theme-[a-z0-9-]+,\s*(.*)\)$/.exec(token.values.light ?? '')?.[1];
      inputs.set(token.themeInput, {
        type: token.type,
        group: token.group,
        description: `Application input for ${name}; falls back to the shared token default.`,
        values: fallback ? { light: fallback } : {},
        declared: false,
      });
    }
  }
  return [...inputs.entries()].sort(([a], [b]) => compareCodeUnits(a, b));
}

const modeValue = (token, mode) => token.values[mode] ?? token.values.light;

const MODE_SUBLAYER_ORDER = '@layer lr-theme-preset.look, lr-theme-preset.density, lr-theme-preset.surface, lr-theme-preset.accent, lr-theme-preset.mode;';
const EXPLICIT_LYRA_MODE = `:not([data-lr-mode]):not([data-lr-theme='light']):not([data-lr-theme='dark']):not(.lr-light):not(.lr-dark)`;
const fixtureModeSelector = (mode) =>
  `.lr-token-${mode}${EXPLICIT_LYRA_MODE}, [data-lr-design-token-mode='${mode}']${EXPLICIT_LYRA_MODE}`;

function buildCss(source, layerOrder) {
  const inputs = cssInputTokens(source).filter(([, token]) => token.declared);
  const block = (mode) => inputs
    .map(([name, token]) => `    ${name}: ${modeValue(token, mode)};`)
    .join('\n');
  return `/* GENERATED by scripts/generate-design-tokens.mjs from tokens/canonical-tokens.json. */
/* Explicit design-tool/theme-fixture modes. This does not replace theme.css and intentionally has
   no :root default, so importing it cannot change Lyra's OS-following production semantics. */
/* The same cascade-layer order statement theme.css declares. Layer order is fixed by the first
   statement the browser sees and a name missing from it is appended at the end, so were this file
   to load first naming only lr-theme, every other Lyra layer would be ordered after it. */
${layerOrder}

${MODE_SUBLAYER_ORDER}

@layer lr-theme {
  :where(${fixtureModeSelector('light')}) {
${block('light')}
  }

  :where(${fixtureModeSelector('dark')}) {
${block('dark')}
  }
}

/* Each fixture scope is also a mode scope: it sets color-scheme and the two inherited mode switches,
   so light-dark(), native chrome, mode-neutral scopes, specialist palettes and boundaries that
   re-resolve inputs below it keep the fixture's mode. They sit in theme.css's mode sublayer and
   outrank its zero-specificity root and operating-system defaults in either stylesheet order; an
   explicit Lyra mode on the same element (data-lr-mode, data-lr-theme="light|dark", .lr-light,
   .lr-dark) wins over the fixture. */
@layer lr-theme-preset.mode {
  ${fixtureModeSelector('light')} {
    color-scheme: light;
    --_lr-dark-on: initial;
    --_lr-light-on: ;
  }

  ${fixtureModeSelector('dark')} {
    color-scheme: dark;
    --_lr-dark-on: ;
    --_lr-light-on: initial;
  }
}
`;
}

// The curated resolved layer published at document scope by src/styles/tokens-root.css. Adding a
// name here is a permanent public-API decision; the rationale a consumer reads ships as the
// generated file's own header comment below.
const ROOT_TOKEN_SUBSET = Object.freeze([
  // Ambient surfaces, text, borders and the scrim.
  '--lr-color-surface',
  '--lr-color-surface-raised',
  '--lr-color-surface-overlay',
  '--lr-color-overlay',
  '--lr-color-text',
  '--lr-color-text-quiet',
  '--lr-color-border',
  '--lr-color-border-strong',
  // Decorative edges only -- never a control's boundary (WCAG 2.2 SC 1.4.11). Unset, it resolves to
  // --lr-color-border, which is why that name has to sit in this subset too.
  '--lr-color-border-subtle',
  // The semantic grid, whole: its contrast guarantee is per-tier, so a tier is not usable without
  // the matching foreground.
  ...['brand', 'success', 'warning', 'danger', 'neutral'].flatMap((variant) =>
    ['fill', 'border', 'on'].flatMap((role) =>
      ['quiet', 'normal', 'loud'].map((emphasis) => `--lr-color-${variant}-${role}-${emphasis}`),
    ),
  ),
  // The flat aliases into the grid, which read better at a call site.
  '--lr-color-brand',
  '--lr-color-brand-quiet',
  '--lr-color-on-brand',
  '--lr-color-success',
  '--lr-color-success-quiet',
  '--lr-color-on-success',
  '--lr-color-warning',
  '--lr-color-warning-quiet',
  '--lr-color-on-warning',
  '--lr-color-danger',
  '--lr-color-danger-quiet',
  '--lr-color-on-danger',
  '--lr-color-neutral',
  '--lr-color-on-neutral',
  // Geometry.
  '--lr-space-2xs',
  '--lr-space-xs',
  '--lr-space-s',
  '--lr-space-m',
  '--lr-space-l',
  '--lr-space-xl',
  '--lr-space-2xl',
  '--lr-space-3xl',
  '--lr-space-4xl',
  '--lr-radius-xs',
  '--lr-radius',
  '--lr-radius-pill',
  '--lr-border-width-thin',
  '--lr-border-width-medium',
  '--lr-border-width-thick',
  // Elevation, including the colour every step applies its own alpha to.
  '--lr-shadow-color',
  '--lr-shadow-xs',
  '--lr-shadow-s',
  '--lr-shadow-m',
  '--lr-shadow-l',
  '--lr-shadow-xl',
  '--lr-shadow',
  // Typography.
  '--lr-font',
  '--lr-font-mono',
  '--lr-font-size-3xs',
  '--lr-font-size-2xs',
  '--lr-font-size-xs',
  '--lr-font-size-sm',
  '--lr-font-size-md-sm',
  '--lr-font-size-m',
  '--lr-font-size-lg',
  '--lr-font-size-xl',
  '--lr-font-size-2xl',
  '--lr-font-size-3xl',
  '--lr-font-size-4xl',
  '--lr-font-size-5xl',
  '--lr-font-weight-normal',
  '--lr-font-weight-medium',
  '--lr-font-weight-semibold',
  '--lr-font-weight-bold',
  // The focus ring, and the two states an application's own control has to render.
  '--lr-focus-ring',
  '--lr-focus-ring-color',
  '--lr-focus-ring-width',
  '--lr-focus-ring-offset',
  '--lr-opacity-disabled',
  '--lr-opacity-muted',
  // The discrete-transition motion pair, so an application's own transitions share the rhythm.
  '--lr-duration-fast',
  '--lr-duration-base',
  '--lr-easing-standard',
  '--lr-easing-emphasized',
  '--lr-transition-fast',
  '--lr-transition-base',
  // Documented as stable since its introduction; listed so the header and the guide agree.
  '--lr-transition-interactive',
  // The stacking scale, so application chrome can stack with the library's sticky bars and overlays.
  '--lr-layer-base',
  '--lr-layer-content',
  '--lr-layer-sticky',
  '--lr-layer-dropdown',
  '--lr-layer-popover',
  '--lr-layer-modal',
  '--lr-layer-toast',
]);

const ROOT_TOKENS_HEADER = `/* GENERATED by scripts/generate-design-tokens.mjs from tokens/canonical-tokens.json. */

/* @aceshooting/lyra-ui/tokens-root.css -- the document token layer as a static stylesheet.

   WHAT IT IS. Since 28.0.0 the resolved --lr-* output layer (--lr-color-*, --lr-space-*,
   --lr-radius*, --lr-shadow-*, --lr-font*, motion, focus) is declared once per document instead of
   on every component's shadow :host. theme.css ends with this exact layer, so a page that imports
   theme.css needs nothing else; without a static copy, registering the first Lyra element loads
   the same text as a separate script and adopts it as a constructed stylesheet. Link this file
   instead of theme.css (never both) when a page does not use theme.css, so components need no
   script for the layer, and always when it must apply before any Lyra element is registered:
     - server-rendered pages (declarative shadow roots no longer carry the layer), for a correct
       first paint before hydration;
     - application elements that read --lr-* outputs before Lyra loads;
     - an application's own declarative shadow roots that contain theme scopes (document styles,
       theme.css included, do not reach into a shadow root).
   A document whose root already resolves the private sentinel declared below skips the
   constructed copy; the copies are identical either way.

   THEME SCOPES. The layer is declared on :root and re-derived only at these elements:
     ${DOCUMENT_LAYER_SCOPES.join('\n     ')}
   A --lr-theme-* input that the layer consumes, set on an element that is not a scope, no longer
   re-derives the components below it: mark the element with data-lr-theme-scope (any value; it
   follows HTML presence semantics). Mode reaches every scope through two inherited private
   switches, so a scope that sets no mode keeps its ancestor's mode, with or without theme.css.

   STABILITY PROMISE. Every --lr-* output is now visible on :root, but only the names below are
   public API: they will not be renamed or removed outside a major version, and their meaning will
   not change. Their values may change in a minor exactly as they may inside a component. Every other
   name stays internal and may change in any release; ask for one to be added to this list rather
   than reading it from the document.
     ${wrapNames(ROOT_TOKEN_SUBSET, 92).join('\n     ')}

   HOW IT LAYERS. Outputs sit in the lr-theme cascade layer and the fallback mode switches in
   lr-base, so theme.css's mode layer and any unlayered application rule beat them whatever their
   specificity and load order. Pin Lyra's layer order first (import theme.css, or repeat the layer
   statement below) before your own layers. The file declares custom properties and nothing else,
   so importing it paints nothing by itself.

   PREFERENCES. Forced colours, increased contrast and reduced motion apply at every scope and,
   again, on every component host, so an application override cannot defeat them inside a
   component. */`;

function wrapNames(names, width) {
  const lines = [];
  let line = '';
  for (const name of names) {
    if (line && line.length + 1 + name.length > width) {
      lines.push(line);
      line = name;
    } else line = line ? `${line} ${name}` : name;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Fail-closed guard for the documented stable subset: every name must be a shared output that the
 * document layer declares (not a host-local, specialist or form-control token), so the promise can
 * be read off :root.
 */
export function validateRootTokenSubset(source) {
  const errors = [];
  const subset = new Set(ROOT_TOKEN_SUBSET);
  if (subset.size !== ROOT_TOKEN_SUBSET.length) errors.push('the tokens-root subset repeats a name');
  const layer = new Set(classifySharedTokens(source).layer);
  for (const name of ROOT_TOKEN_SUBSET) {
    const token = source.tokens?.[name];
    if (!token) {
      errors.push(`${name}: the tokens-root subset names a token that does not exist`);
      continue;
    }
    if (token.scope !== 'shared') {
      errors.push(`${name}: only resolved (shared) tokens may be published at document scope`);
    }
    if (!layer.has(name)) errors.push(`${name}: the stable subset names a token outside the document layer`);
  }
  return errors;
}

/**
 * theme.css's cascade-layer order statement, which tokens-root.css and design-tokens.css must both
 * repeat verbatim. Layer order is fixed by FIRST appearance: were either to load first naming fewer
 * layers than theme.css, every layer only theme.css names would be appended after the ones it does
 * name rather than in its declared slot. Reading the statement from theme.css keeps the three from
 * drifting, and a change there leaves both generated files stale for `check:design-tokens` to catch.
 */
export function readLayerOrderStatement(packageDir = defaultPackageDir) {
  const theme = readFileSync(path.join(packageDir, 'src', 'theme.css'), 'utf8');
  const code = theme.replace(/\/\*[\s\S]*?\*\//g, '');
  // The optional reservations layer leads the order, below every other Lyra layer.
  const statement = /@layer\s+(?:lr-reservations\s*,\s*)?lr-base\b[^;{]*;/.exec(code)?.[0];
  if (!statement) {
    throw new Error('theme.css no longer declares the Lyra cascade-layer order statement (@layer lr-reservations, lr-base, ...;)');
  }
  return statement.replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ');
}


function buildRootTokensCss(source, layerOrder) {
  return `${ROOT_TOKENS_HEADER}\n\n${buildDocumentLayerCss(source, layerOrder)}`;
}

/** A single-quoted TypeScript string literal (the source policy rejects double quotes). */
const tsString = (value) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n')}'`;
const declarationText = (entries) => entries.map(([name, value]) => `${name}:${value}`).join(';');

/**
 * The runtime half of the document layer: layer identity, glass focus-ring declarations, and the
 * scope vocabulary that adoption and the development diagnostic read. The adopted layer text lives
 * in `document-token-css.generated.ts`, media-conditioned host preference arms live in
 * `host-preference-tokens.generated.ts`, and host-local declarations live in `host-tokens.styles.ts`.
 */
function buildDocumentTokenModule(source, layerOrder) {
  const exports = [
    ['GLASS_FOCUS_RING_DECLARATIONS', 'Focus-ring outputs a glass surface host restates against its qualified colour.', declarationText(buildGlassFocusRingDeclarations(source))],
    ['DOCUMENT_TOKEN_SCOPE_SELECTOR', 'Every theme scope that can match inside a shadow tree, for Element.closest().', IN_TREE_SCOPE_SELECTOR],
    ['DOCUMENT_TOKEN_SENTINEL', 'Private custom property the layer declares on :root.', DOCUMENT_LAYER_SENTINEL],
    ['DOCUMENT_TOKEN_LAYER_ID', 'Content hash the layer declares as the sentinel value.', documentLayerIdOf(buildDocumentLayerCss(source, layerOrder))],
  ];
  const lines = [
    '// GENERATED by scripts/generate-design-tokens.mjs from tokens/canonical-tokens.json. Do not edit.',
    ...exports.flatMap(([name, doc, value]) => [`/** @internal ${doc} */`, `export const ${name} = ${tsString(value)};`]),
    '/** @internal Attributes whose presence makes an element a theme scope (derived from DOCUMENT_TOKEN_SCOPE_SELECTOR). */',
    "export const DOCUMENT_TOKEN_SCOPE_ATTRIBUTES: readonly string[] = /* @__PURE__ */ Array.from(new Set(Array.from(DOCUMENT_TOKEN_SCOPE_SELECTOR.matchAll(/\\[(data-[a-z-]+)\\]/g), (match) => match[1]!)));",
    '/** @internal --lr-theme-* inputs the layer consumes; only these need a theme scope. */',
    `export const LAYER_CONSUMED_INPUTS: readonly string[] = [${layerConsumedInputs(source).map(tsString).join(', ')}];`,
    '',
  ];
  return lines.join('\n');
}

const tsTemplateChunk = (value) => value.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${');

const PALETTE_GRID_SLOTS = Object.freeze([
  'border-loud',
  'border-normal',
  'border-quiet',
  'fill-loud',
  'fill-normal',
  'fill-quiet',
  'on-loud',
  'on-normal',
  'on-quiet',
]);

function matchForcedRole(entries, index) {
  if (index + 9 >= entries.length) return null;
  const [firstName, loud] = entries[index];
  if (!firstName.startsWith('--lr-color-')) return null;
  const role = firstName.slice('--lr-color-'.length);
  if (!/^[a-z]+$/.test(role)) return null;
  const stem = `--lr-color-${role}-`;
  const expectedTail = [
    [`${stem}border-loud`, 'ButtonText'],
    [`${stem}border-normal`, 'ButtonText'],
    [`${stem}border-quiet`, 'ButtonText'],
    [`${stem}fill-loud`, loud],
    [`${stem}fill-normal`, 'Canvas'],
    [`${stem}fill-quiet`, 'Canvas'],
    [`${stem}on-loud`, 'Canvas'],
    [`${stem}on-normal`, 'CanvasText'],
    [`${stem}on-quiet`, 'CanvasText'],
  ];
  for (let offset = 0; offset < expectedTail.length; offset += 1) {
    const [name, value] = entries[index + 1 + offset];
    if (name !== expectedTail[offset][0] || value !== expectedTail[offset][1]) return null;
  }
  const quietEntry = entries[index + 10];
  const hasQuiet = Boolean(quietEntry && quietEntry[0] === `${stem}quiet` && quietEntry[1] === 'Canvas');
  return { role, loud, hasQuiet, length: hasQuiet ? 11 : 10 };
}

/**
 * Media-conditioned host preference arms in their own standalone module: loaded dynamically by
 * `host-preference-runtime.ts` only when `prefers-contrast: more`, `prefers-reduced-motion: reduce`,
 * or `forced-colors: active` matches.
 */
function buildHostPreferenceTokenModule(source) {
  const expected = buildHostPreferenceCss(source);
  const vars = [
    ['c', '--lr-color-'],
    ['p', '--_lr-preference-'],
    ['m', '--_lr-motion-'],
    ['t', '0.001ms linear'],
  ];
  const used = new Set();
  const useVar = (name) => {
    used.add(name);
    return name;
  };
  const exprFor = (text) => {
    for (const [name, literal] of vars) {
      if (text === literal) return useVar(name);
      if (text.startsWith(literal) && text.length > literal.length) {
        return `\`\${${useVar(name)}}${tsTemplateChunk(text.slice(literal.length))}\``;
      }
    }
    return tsString(text);
  };
  const inlineText = (text) => {
    let out = tsTemplateChunk(text);
    for (const [name, literal] of vars) {
      if (out.includes(literal)) out = out.replaceAll(literal, `\${${useVar(name)}}`);
    }
    return out;
  };
  const commonBoundaryPrefix = (names) => {
    let prefix = names[0];
    for (let index = 1; index < names.length; index += 1) {
      const candidate = names[index];
      let shared = 0;
      while (shared < prefix.length && shared < candidate.length && prefix[shared] === candidate[shared]) shared += 1;
      prefix = prefix.slice(0, shared);
    }
    if (prefix.length < 8) return '';
    if (names.every((name) => name === prefix || name.startsWith(`${prefix}-`))) return prefix;
    const dash = prefix.lastIndexOf('-');
    return dash >= 7 ? prefix.slice(0, dash + 1) : '';
  };

  const matchGlassTriple = (entries, index) => {
    if (index + 2 >= entries.length) return null;
    const [origName, origValue] = entries[index];
    const [qualName, qualValue] = entries[index + 1];
    const [pubName, pubValue] = entries[index + 2];
    if (!origName.startsWith('--_lr-glass-original-') || origValue !== 'currentColor') return null;
    const name = origName.slice('--_lr-glass-original-'.length);
    const weightMatch = /^color-mix\(in srgb, currentColor, var\(--lr-color-text\) var\(--_lr-glass-([a-z-]+)-weight\)\)$/.exec(qualValue);
    if (!weightMatch || qualName !== `--_lr-glass-qualified-${name}`) return null;
    if (pubName !== `--lr-color-${name}` || pubValue !== `var(--_lr-glass-qualified-${name}, currentColor)`) return null;
    return { name, weight: weightMatch[1], length: 3 };
  };

  const armTemplates = expected.split('\n').map((line) => {
    const match = /^(@media \([^)]+\)\{:host\{)([\s\S]+)(\}\})$/.exec(line);
    if (!match) throw new Error(`Unexpected host preference arm format: ${line.slice(0, 60)}`);
    const [, open, body, close] = match;
    const entries = body.split(';').map((decl) => {
      const colon = decl.indexOf(':');
      if (colon < 0) throw new Error(`Invalid host preference declaration: ${decl}`);
      return [decl.slice(0, colon), decl.slice(colon + 1)];
    });
    const parts = [];
    for (let index = 0; index < entries.length;) {
      const roleMatch = matchForcedRole(entries, index);
      if (roleMatch) {
        useVar('c');
        useVar('d');
        useVar('r');
        parts.push(`\${r(${tsString(roleMatch.role)}, ${tsString(roleMatch.loud)}${roleMatch.hasQuiet ? ', 1' : ''})}`);
        index += roleMatch.length;
        continue;
      }
      const glassMatch = matchGlassTriple(entries, index);
      if (glassMatch) {
        useVar('c');
        useVar('q');
        parts.push(`\${q(${tsString(glassMatch.name)}, ${tsString(glassMatch.weight)})}`);
        index += glassMatch.length;
        continue;
      }
      let runEnd = index + 1;
      while (runEnd < entries.length && entries[runEnd][1] === entries[index][1]) {
        if (matchForcedRole(entries, runEnd) || matchGlassTriple(entries, runEnd)) break;
        runEnd += 1;
      }
      if (runEnd - index >= 2) {
        const names = entries.slice(index, runEnd).map(([name]) => name);
        const prefix = commonBoundaryPrefix(names);
        if (prefix) {
          useVar('d');
          const suffixes = names.map((name) => name.slice(prefix.length)).join(' ');
          parts.push(`\${d(${exprFor(prefix)}, ${tsString(suffixes)}, ${exprFor(entries[index][1])})}`);
          index = runEnd;
          continue;
        }
      }
      parts.push(`${inlineText(entries[index][0])}:${inlineText(entries[index][1])}`);
      index += 1;
    }
    return `${open}${parts.join(';')}${close}`;
  });

  const bodyLines = [];
  for (const [name, literal] of vars) {
    if (used.has(name)) bodyLines.push(`  const ${name} = ${tsString(literal)};`);
  }
  if (used.has('d')) {
    bodyLines.push("  const d = (prefix: string, names: string, value: string): string => names.split(' ').map((name) => `${prefix}${name}:${value}`).join(';');");
  }
  if (used.has('q')) {
    bodyLines.push('  const q = (name: string, weight: string): string => `--_lr-glass-original-${name}:currentColor;--_lr-glass-qualified-${name}:color-mix(in srgb, currentColor, var(--lr-color-text) var(--_lr-glass-${weight}-weight));${c}${name}:var(--_lr-glass-qualified-${name}, currentColor)`;');
  }
  if (used.has('r')) {
    bodyLines.push("  const r = (role: string, loud: string, quiet?: number): string => { const k = `${c}${role}-`; return `${c}${role}:${loud};${d(`${k}border-`, 'loud normal quiet', 'ButtonText')};${k}fill-loud:${loud};${d(k, 'fill-normal fill-quiet on-loud', 'Canvas')};${d(`${k}on-`, 'normal quiet', 'CanvasText')}${quiet ? `;${k}quiet:Canvas` : ''}`; };");
  }
  bodyLines.push(`  return \`${armTemplates.join('\\n')}\`;`);
  const iife = `/* @__PURE__ */ (() => {\n${bodyLines.join('\n')}\n})()`;
  const jsEval = iife
    .replaceAll(': string', '')
    .replaceAll('?: number', '');
  const roundTrip = runInNewContext(jsEval, Object.create(null));
  if (roundTrip !== expected) {
    throw new Error('Generated HOST_PREFERENCE_TOKEN_CSS expansion diverged from canonical buildHostPreferenceCss()');
  }
  return [
    '// GENERATED by scripts/generate-design-tokens.mjs from tokens/canonical-tokens.json. Do not edit.',
    '/** @internal Media-conditioned preference arms adopted onto shadow roots only when a preference matches. */',
    `export const HOST_PREFERENCE_TOKEN_CSS: string = ${iife};`,
    '',
  ].join('\n');
}

/** Ensures `host-tokens.styles.ts` stays in sync with the generated host-local token rules. */
export function verifyHostLocalTokens(projectedSource, packageDir = defaultPackageDir) {
  const errors = [];
  const glass = JSON.parse(readFileSync(path.join(packageDir, 'tokens', 'surfaces', 'glass.json'), 'utf8'));
  const hostTokensSource = readFileSync(path.join(packageDir, 'src', 'internal', 'host-tokens.styles.ts'), 'utf8');
  for (const rule of buildHostLocalRules(projectedSource, glass)) {
    if (!hostTokensSource.includes(rule)) {
      errors.push(`src/internal/host-tokens.styles.ts is missing generated host-local rule: ${rule}`);
    }
  }
  return errors;
}

/**
 * The adopted layer text alone, in its own physical module: components import it dynamically, only
 * when no static stylesheet (`theme.css`, `tokens-root.css`) provides the layer. Compacts
 * repetitive `--lr-*` declarations, semantic palette grids, glass triples, forced-colors roles,
 * mode-switch pairs and repeated theme-scope selectors while verifying byte-for-byte parity with
 * `buildDocumentLayerCss()`.
 */
function buildDocumentTokenCssModule(source, layerOrder) {
  const expected = buildDocumentLayerCss(source, layerOrder);
  const scopes = DOCUMENT_LAYER_SCOPES.join(',');
  const hasBalancedParens = (value) => {
    let depth = 0;
    for (const char of value) {
      if (char === '(') depth += 1;
      else if (char === ')' && --depth < 0) return false;
    }
    return depth === 0;
  };
  const parseDeclarations = (body) => body.split(';').map((decl) => {
    const colon = decl.indexOf(':');
    if (colon < 0) throw new Error(`Invalid document token declaration: ${decl}`);
    return [decl.slice(0, colon), decl.slice(colon + 1)];
  });

  const canUseSameStem = !expected.includes('~');
  const canUseModePairs = !expected.includes('<') && !expected.includes('>') && !expected.includes('|');
  const canUseLayerShortcut = !/@[a-z]+=\d+/.test(expected);

  let usedScopes = false;
  let usedPalette = false;
  let usedForced = false;
  let usedGlass = false;
  let usedSameStem = false;
  let usedModePairs = false;
  let usedLayerShortcut = false;

  const subModePairs = (value) => {
    if (!canUseModePairs) return value;
    const darkPrefix = 'var(--_lr-dark-on,';
    const lightPrefix = ')var(--_lr-light-on,';
    let out = '';
    let pos = 0;
    while (pos < value.length) {
      const start = value.indexOf(darkPrefix, pos);
      if (start < 0) {
        out += value.slice(pos);
        break;
      }
      const darkStart = start + darkPrefix.length;
      const mid = value.indexOf(lightPrefix, darkStart);
      if (mid < 0) {
        out += value.slice(pos);
        break;
      }
      const dark = value.slice(darkStart, mid);
      if (dark.length === 0 || dark.includes(')') || dark.includes('|') || dark.includes('<') || dark.includes('>')) {
        out += value.slice(pos, darkStart);
        pos = darkStart;
        continue;
      }
      const lightStart = mid + lightPrefix.length;
      let depth = 0;
      let end = lightStart;
      let valid = true;
      while (end < value.length) {
        const ch = value[end];
        if (ch === '|' || ch === '<' || ch === '>') {
          valid = false;
          break;
        }
        if (ch === '(') depth += 1;
        else if (ch === ')') {
          if (depth === 0) break;
          depth -= 1;
        }
        end += 1;
      }
      const light = value.slice(lightStart, end);
      if (!valid || end >= value.length || value[end] !== ')' || light.length === 0) {
        out += value.slice(pos, darkStart);
        pos = darkStart;
        continue;
      }
      out += `${value.slice(pos, start)}<${dark}|${light}>`;
      usedModePairs = true;
      pos = end + 1;
    }
    return out;
  };

  const subSameStem = (value) => {
    if (!canUseSameStem) return value;
    return value.replace(/([;{])--lr-([a-z0-9-]+):var\(--lr-theme-\2, ([^;{}]+)\)(?=[;}])/g, (match, lead, stem, fallback) => {
      if (fallback.includes('=') || !hasBalancedParens(fallback)) return match;
      usedSameStem = true;
      return `${lead}~${stem}=${fallback}`;
    });
  };

  const placeholders = new Map();
  let nextPlaceholder = 0;
  const reserve = (expr) => {
    const token = `\u0001LYRA_DOC_${nextPlaceholder++}\u0002`;
    if (expected.includes(token)) throw new Error('Unexpected control token in document token CSS');
    placeholders.set(token, expr);
    return token;
  };

  let text = expected;
  const lines = expected.split('\n');
  const baseLine = lines.find((line) => line.startsWith(`${scopes}{`) && line.endsWith('}'));
  if (baseLine) {
    const baseEntries = parseDeclarations(baseLine.slice(scopes.length + 1, -1));
    // 1. Contiguous --lr-size-* block whose names are derived directly from their value literal.
    for (let index = 0; index < baseEntries.length;) {
      if (baseEntries[index][0].startsWith('--lr-size-')) {
        const values = [];
        let end = index;
        while (end < baseEntries.length && baseEntries[end][0].startsWith('--lr-size-')) {
          const match = /^var\(--lr-theme-size-([a-z0-9-]+), ([^)]+)\)$/.exec(baseEntries[end][1]);
          if (!match || baseEntries[end][0] !== `--lr-size-${match[1]}` || match[1] !== match[2].replace(/^-/, 'neg-').replace('.', '-')) {
            break;
          }
          values.push(match[2]);
          end += 1;
        }
        if (values.length >= 2 && canUseSameStem) {
          usedSameStem = true;
          const orig = baseEntries.slice(index, end).map(([n, v]) => `${n}:${v}`).join(';');
          text = text.replace(
            orig,
            reserve(`\${${tsString(values.join(' '))}.split(' ').map((w) => \`~size-\${w.replace(/^-/, 'neg-').replace('.', '-')}=\${w}\`).join(';')}`),
          );
          index = end;
          continue;
        }
      }
      // 2. Semantic palette role blocks (alias + 9 grid slots + optional -quiet alias).
      const [firstName, firstVal] = baseEntries[index];
      if (canUseSameStem && firstName.startsWith('--lr-color-') && index + 9 < baseEntries.length) {
        const role = firstName.slice('--lr-color-'.length);
        if (/^[a-z]+$/.test(role) && firstVal === `var(--lr-color-${role}-fill-loud)`) {
          const gridValues = [];
          let matched = true;
          for (let slotIndex = 0; slotIndex < PALETTE_GRID_SLOTS.length; slotIndex += 1) {
            const slot = PALETTE_GRID_SLOTS[slotIndex];
            const [slotName, slotVal] = baseEntries[index + 1 + slotIndex];
            const prefix = `var(--lr-theme-color-${role}-${slot}, `;
            if (slotName !== `--lr-color-${role}-${slot}` || !slotVal.startsWith(prefix) || !slotVal.endsWith(')')) {
              matched = false;
              break;
            }
            const fallback = slotVal.slice(prefix.length, -1);
            if (fallback.includes(';') || fallback.includes('=') || !hasBalancedParens(fallback)) {
              matched = false;
              break;
            }
            gridValues.push(fallback);
          }
          if (matched) {
            const quietEntry = baseEntries[index + 10];
            const hasQuiet = Boolean(
              quietEntry &&
                quietEntry[0] === `--lr-color-${role}-quiet` &&
                quietEntry[1] === `var(--lr-color-${role}-fill-quiet)`,
            );
            const length = hasQuiet ? 11 : 10;
            const orig = baseEntries.slice(index, index + length).map(([n, v]) => `${n}:${v}`).join(';');
            usedPalette = true;
            usedSameStem = true;
            const encodedGrid = gridValues.map(subModePairs).join(';');
            text = text.replace(orig, reserve(`\${p(${tsString(role)}, ${tsString(encodedGrid)}${hasQuiet ? ', 1' : ''})}`));
            index += length;
            continue;
          }
        }
      }
      // 3. Glass qualification triples (--_lr-glass-original-X, --_lr-glass-qualified-X, --lr-color-X).
      if (firstName.startsWith('--_lr-glass-original-') && index + 2 < baseEntries.length) {
        const glassName = firstName.slice('--_lr-glass-original-'.length);
        const [qualName, qualVal] = baseEntries[index + 1];
        const [pubName, pubVal] = baseEntries[index + 2];
        const escapedVal = firstVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const weightMatch = new RegExp(
          `^color-mix\\(in srgb, ${escapedVal}, var\\(--lr-color-text\\) var\\(--_lr-glass-([a-z-]+)-weight\\)\\)$`,
        ).exec(qualVal);
        if (
          weightMatch &&
          qualName === `--_lr-glass-qualified-${glassName}` &&
          pubName === `--lr-color-${glassName}` &&
          pubVal === `var(--_lr-glass-qualified-${glassName}, ${firstVal})`
        ) {
          const orig = baseEntries.slice(index, index + 3).map(([n, v]) => `${n}:${v}`).join(';');
          usedGlass = true;
          text = text.replace(
            orig,
            reserve(`\${g(${tsString(glassName)}, ${tsString(weightMatch[1])}, ${tsString(subModePairs(firstVal))})}`),
          );
          index += 3;
          continue;
        }
      }
      index += 1;
    }
  }

  // 4. Forced-colors semantic role blocks (reuses the same 9-slot table).
  const forcedPrefix = `@media (forced-colors:active){${scopes}{`;
  const forcedLine = lines.find((line) => line.startsWith(forcedPrefix) && line.endsWith('}}'));
  if (forcedLine) {
    const forcedEntries = parseDeclarations(forcedLine.slice(forcedPrefix.length, -2));
    for (let index = 0; index < forcedEntries.length;) {
      const roleMatch = matchForcedRole(forcedEntries, index);
      if (roleMatch) {
        const orig = forcedEntries.slice(index, index + roleMatch.length).map(([n, v]) => `${n}:${v}`).join(';');
        usedForced = true;
        text = text.replace(
          orig,
          reserve(`\${f(${tsString(roleMatch.role)}, ${tsString(roleMatch.loud)}${roleMatch.hasQuiet ? ', 1' : ''})}`),
        );
        index += roleMatch.length;
        continue;
      }
      index += 1;
    }
  }

  if (canUseLayerShortcut) {
    text = text.replace(/--lr-layer-([a-z]+):var\(--lr-theme-z-index-\1, (\d+)\)/g, (_, name, value) => {
      usedLayerShortcut = true;
      return `@${name}=${value}`;
    });
  }
  text = subModePairs(subSameStem(text));
  text = tsTemplateChunk(text).replaceAll('\n', '\\n');

  const escapedScopes = tsTemplateChunk(scopes);
  if (text.split(escapedScopes).length > 2) {
    usedScopes = true;
    text = text.replaceAll(escapedScopes, '${s}');
  }
  for (const [token, expr] of placeholders) {
    text = text.replace(token, expr);
  }

  const bodyLines = [];
  if (usedScopes) bodyLines.push(`  const s = ${tsString(scopes)};`);
  if (usedPalette || usedForced) {
    bodyLines.push(`  const o = ${tsString(PALETTE_GRID_SLOTS.join(' '))}.split(' ');`);
  }
  if (usedPalette) {
    bodyLines.push("  const p = (r: string, v: string, w?: number): string => `--lr-color-${r}:var(--lr-color-${r}-fill-loud);${v.split(';').map((x, i) => `~color-${r}-${o[i]!}=${x}`).join(';')}${w ? `;--lr-color-${r}-quiet:var(--lr-color-${r}-fill-quiet)` : ''}`;");
  }
  if (usedForced) {
    bodyLines.push("  const f = (r: string, v: string, w?: number): string => `--lr-color-${r}:${v};${o.map((k, i) => `--lr-color-${r}-${k}:${i < 3 ? 'ButtonText' : i === 3 ? v : i < 7 ? 'Canvas' : 'CanvasText'}`).join(';')}${w ? `;--lr-color-${r}-quiet:Canvas` : ''}`;");
  }
  if (usedGlass) {
    bodyLines.push("  const g = (k: string, w: string, v: string): string => `--_lr-glass-original-${k}:${v};--_lr-glass-qualified-${k}:color-mix(in srgb, ${v}, var(--lr-color-text) var(--_lr-glass-${w}-weight));--lr-color-${k}:var(--_lr-glass-qualified-${k}, ${v})`;");
  }
  const chains = [];
  if (usedLayerShortcut) chains.push(".replace(/@([a-z]+)=(\\d+)/g, '--lr-layer-$1:var(--lr-theme-z-index-$1, $2)')");
  if (usedSameStem) chains.push(".replace(/~([^=]+)=([^;{}]+)/g, '--lr-$1:var(--lr-theme-$1, $2)')");
  if (usedModePairs) chains.push(".replace(/<([^|]+)\\|([^>]+)>/g, 'var(--_lr-dark-on,$1)var(--_lr-light-on,$2)')");
  bodyLines.push(`  return \`${text}\`${chains.length ? `\n    ${chains.join('\n    ')}` : ''};`);

  const iife = `/* @__PURE__ */ (() => {\n${bodyLines.join('\n')}\n})()`;
  const jsEval = iife
    .replaceAll(': string', '')
    .replaceAll('?: number', '')
    .replaceAll(']!', ']');
  const roundTrip = runInNewContext(jsEval, Object.create(null));
  if (roundTrip !== expected) {
    throw new Error('Generated DOCUMENT_TOKEN_CSS expansion diverged from canonical buildDocumentLayerCss()');
  }
  return [
    '// GENERATED by scripts/generate-design-tokens.mjs from tokens/canonical-tokens.json. Do not edit.',
    '/** @internal The document token layer, adopted once per document and published as tokens-root.css. */',
    `export const DOCUMENT_TOKEN_CSS: string = ${iife};`,
    '',
  ].join('\n');
}

/** Opt-in palettes stay in a separate physical module for native ESM consumers. */
function buildSpecialistTokenModule(source) {
  return [
    '// GENERATED by scripts/generate-design-tokens.mjs from tokens/canonical-tokens.json. Do not edit.',
    '/** @internal The chart palette alone, per host, on the inherited mode switches. */',
    `export const CHART_TOKEN_CSS = ${tsString(buildChartHostCss(source))};`,
    '/** @internal The graph palette alone, per host, on the inherited mode switches. */',
    `export const GRAPH_TOKEN_CSS = ${tsString(buildGraphHostCss(source))};`,
    '/** @internal The terminal ANSI palette alone, per host, on the inherited mode switches. */',
    `export const TERMINAL_TOKEN_CSS = ${tsString(buildTerminalHostCss(source))};`,
    '',
  ].join('\n');
}

/** The data the dependency-free `theme-scopes` migration rule embeds (copied into dist/cli). */
function buildThemeScopeVocabularyModule(source) {
  return `// GENERATED by scripts/generate-design-tokens.mjs from tokens/canonical-tokens.json. Do not edit.
// The document token layer's vocabulary for the theme-scopes migration rule (RFC 0002).
export const THEME_SCOPE_VOCABULARY = Object.freeze(${JSON.stringify(themeScopeVocabulary(source), null, 2).replaceAll('"', "'")});
`;
}

/**
 * The per-mode records (tokens.styles.ts, palette.styles.ts, specialist-tokens.styles.ts) are no
 * longer adopted by components, but they remain the human-readable mirror that the palette, chart,
 * terminal and contrast tooling edit and read. Their public names must partition exactly into the
 * document layer plus the host-local set, and the specialist palettes.
 */
export function verifyRecordPartition(source, packageDir = defaultPackageDir) {
  const errors = [];
  const names = (relative) => new Set([...readFileSync(path.join(packageDir, relative), 'utf8')
    .matchAll(/^\s*(--lr-[a-z0-9-]+):/gm)].map((match) => match[1]).filter((name) => source.tokens[name]));
  const shared = new Set([...names('src/internal/tokens.styles.ts'), ...names('src/internal/tokens/palette.styles.ts')]);
  const specialistRecord = names('src/internal/tokens/specialist-tokens.styles.ts');
  const { layer, hostLocal, specialist } = classifySharedTokens(source);
  const expectShared = new Set([...layer, ...hostLocal]);
  for (const name of shared) if (!expectShared.has(name)) errors.push(`${name}: declared in the shared record but outside the document layer`);
  for (const name of expectShared) if (!shared.has(name)) errors.push(`${name}: layer token missing from the shared record`);
  for (const name of specialist) if (!specialistRecord.has(name)) errors.push(`${name}: specialist token missing from the specialist record`);
  for (const name of specialistRecord) if (!specialist.includes(name)) errors.push(`${name}: specialist record declares a non-specialist token`);
  return errors;
}

function tokenPath(name) {
  const theme = name.startsWith('--lr-theme-');
  const stem = name.replace(/^--lr-(?:theme-)?/, '');
  return [theme ? 'theme' : null, ...stem.split('-')].filter(Boolean);
}

function dtcgValue(type, raw) {
  if (/\b(?:var|env)\(/.test(raw)) return { type: 'string', value: raw };
  const numericUnit = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem|em|ch|vw|vh|ms|s)$/.exec(raw);
  // The DTCG 2025.10 dimension type intentionally admits only px/rem. CSS-relative units remain
  // interoperable string tokens instead of being mislabeled as valid DTCG dimensions.
  if (type === 'dimension' && numericUnit && ['px', 'rem'].includes(numericUnit[2])) {
    return { type, value: { value: Number(numericUnit[1]), unit: numericUnit[2] } };
  }
  if (type === 'duration' && numericUnit && ['ms', 's'].includes(numericUnit[2])) {
    return { type, value: { value: Number(numericUnit[1]), unit: numericUnit[2] } };
  }
  if (type === 'fontWeight' && /^\d+$/.test(raw)) return { type, value: Number(raw) };
  if (type === 'number' && /^-?(?:\d+\.?\d*|\.\d+)$/.test(raw)) return { type, value: Number(raw) };
  const hex = /^#([0-9a-f]{3,8})$/i.exec(raw)?.[1];
  if (type === 'color' && hex) {
    const expanded = hex.length === 3 || hex.length === 4
      ? Array.from(hex, (character) => character + character).join('')
      : hex;
    if (expanded.length === 6 || expanded.length === 8) {
      const channels = [0, 2, 4].map((offset) => parseInt(expanded.slice(offset, offset + 2), 16));
      const alpha = expanded.length === 8 ? parseInt(expanded.slice(6, 8), 16) / 255 : 1;
      return {
        type,
        value: {
          colorSpace: 'srgb',
          components: channels.map((channel) => Number((channel / 255).toFixed(6))),
          alpha: Number(alpha.toFixed(6)),
          hex: `#${expanded.slice(0, 6).toLowerCase()}`,
        },
      };
    }
  }
  const rgb = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+)(%?))?\s*\)$/i.exec(raw);
  if (type === 'color' && rgb) {
    const alphaNumber = rgb[4] === undefined ? 1 : Number(rgb[4]) / (rgb[5] === '%' ? 100 : 1);
    const channels = [rgb[1], rgb[2], rgb[3]].map(Number);
    return {
      type,
      value: {
        colorSpace: 'srgb',
        components: channels.map((channel) => Number((channel / 255).toFixed(6))),
        alpha: Number(alphaNumber.toFixed(6)),
        hex: `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`,
      },
    };
  }
  if (type === 'fontFamily') return { type, value: raw.split(',').map((part) => part.trim()) };
  return { type: 'string', value: raw };
}

function assignDtcg(root, segments, token) {
  let cursor = root;
  for (const segment of segments) {
    const existing = cursor[segment];
    if (existing?.$value !== undefined) cursor[segment] = { $root: existing };
    cursor = (cursor[segment] ??= {});
  }
  if (Object.keys(cursor).length) cursor.$root = token;
  else Object.assign(cursor, token);
}

/** Portable look definitions remain sparse; omitted inputs resolve from the document's base tokens. */
export function buildLookInterchange(looks) {
  const definitions = new Map([['lyra', { id: 'lyra', tokens: {} }]]);
  for (const look of [...looks].sort((left, right) => compareCodeUnits(String(left?.id), String(right?.id)))) {
    validateLook(look);
    if (definitions.has(look.id)) throw new Error(`Duplicate or reserved look id: ${look.id}`);
    const tokens = Object.fromEntries(Object.entries(look.tokens)
      .sort(([left], [right]) => compareCodeUnits(left, right))
      .map(([name, value]) => [name, typeof value === 'string' ? value : Object.fromEntries(
        ['light', 'dark'].filter(mode => Object.hasOwn(value, mode)).map(mode => [mode, value[mode]]),
      )]));
    definitions.set(look.id, { id: look.id, tokens });
  }
  return { schemaVersion: 1, base: 'lyra', definitions: Object.fromEntries(definitions) };
}

function readLookInterchange(packageDir) {
  const directory = path.join(packageDir, 'tokens', 'looks');
  const looks = readdirSync(directory).filter(file => file.endsWith('.json')).sort().map(file => {
    const look = JSON.parse(readFileSync(path.join(directory, file), 'utf8'));
    if (look?.id !== file.slice(0, -'.json'.length)) throw new Error(`Look id must match its source filename: tokens/looks/${file}`);
    return look;
  });
  return buildLookInterchange(looks);
}

/**
 * Public custom properties outside the token tree and the component manifests: every name a shipped
 * stylesheet declares (style-axis inputs such as the Glass surface opacity), every input it reads
 * through `var()` without declaring (the surface chrome fill, native element and layout utility
 * inputs), every `--lr-theme-*` hook a TypeScript module reads (such as the icon stroke width a
 * component custom property falls back to), and every `@cssprop` a non-component module documents
 * (shared treatments such as the gemstone selection halo).
 */
// Documented cross-cutting public CSS custom properties owned by shared internal sheets or
// runtime coordinators rather than a single component manifest entry or canonical token record.
const SHARED_DOCUMENTED_PUBLIC_PROPERTIES = Object.freeze([
  '--lr-color-fill-quiet',
  '--lr-color-fill-normal',
  '--lr-color-fill-loud',
  '--lr-color-border-quiet',
  '--lr-color-border-normal',
  '--lr-color-border-loud',
  '--lr-color-on-quiet',
  '--lr-color-on-normal',
  '--lr-color-on-loud',
  '--lr-overlay-stack-base',
  '--lr-app-rail-inline-footprint',
  '--lr-form-control-gap',
]);

export function readPublicProperties(packageDir, tokenNames) {
  const sourceDir = path.join(packageDir, 'src');
  const names = new Set(SHARED_DOCUMENTED_PUBLIC_PROPERTIES);
  const inputs = new Set();
  // Component @cssprop names reach consumers through the component manifests already.
  const componentProperties = new Set();
  for (const file of readdirSync(sourceDir, { recursive: true }).map(String).sort()) {
    if (/(?:^|[\\/])[^\\/]+\.(?:test|property\.test|stories)\.[^\\/]+$/.test(file)) continue;
    if (file.endsWith('.css')) {
      const text = readFileSync(path.join(sourceDir, file), 'utf8');
      for (const match of text.matchAll(/(?<![\w-])(--lr-[\w-]+)\s*:/g)) names.add(match[1]);
      for (const match of text.matchAll(/var\(\s*(--lr-[\w-]+)/g)) inputs.add(match[1]);
    } else if (file.endsWith('.ts') && !file.endsWith('.d.ts')) {
      const documented = file.startsWith(`components${path.sep}`) ? componentProperties : names;
      const text = readFileSync(path.join(sourceDir, file), 'utf8');
      for (const match of text.matchAll(/@cssprop\s+\[?(--lr-[\w-]+)/g)) documented.add(match[1]);
      // Every --lr-theme-* hook the code reads is an application input, even when only one
      // component custom property consumes it. Comments and template-built names do not count.
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
      for (const match of code.matchAll(/var\(\s*(--lr-theme-[\w-]*\w)(?![\w-]|\$\{)/g)) inputs.add(match[1]);
    }
  }
  for (const name of inputs) if (!componentProperties.has(name)) names.add(name);
  return [...names].filter(name => !tokenNames.has(name)).sort();
}

function buildDtcg(source, looks, options, publicProperties) {
  const root = {
    $schema: 'https://www.designtokens.org/schemas/2025.10/format.json',
    $extensions: {
      'com.aceshooting.lyra': {
        schemaVersion: source.schemaVersion,
        authority: source.source.authority,
        cleanRoom: source.source.cleanRoom,
      },
      'com.aceshooting.lyra.looks': looks,
      'com.aceshooting.lyra.options': options,
      'com.aceshooting.lyra.publicProperties': publicProperties,
    },
  };
  for (const [name, token] of Object.entries(source.tokens)) {
    const converted = dtcgValue(token.type, token.values.light);
    const modes = Object.fromEntries(
      Object.entries(token.values)
        .filter(([mode]) => mode !== 'light')
        .map(([mode, value]) => [mode, dtcgValue(token.type, value).value]),
    );
    assignDtcg(root, tokenPath(name), {
      $type: converted.type,
      $value: converted.value,
      $description: token.description,
      $extensions: {
        'com.aceshooting.lyra': {
          cssCustomProperty: name,
          cssType: token.type,
          scope: token.scope,
          group: token.group,
          ...(token.themeInput ? { themeInput: token.themeInput } : {}),
          ...(token.valueNameClassification
            ? {
                valueNameClassification: token.valueNameClassification,
                compatibility: token.compatibility,
                evidence: token.evidence,
              }
            : {}),
        },
        ...(Object.keys(modes).length ? { 'com.aceshooting.lyra.modes': modes } : {}),
      },
    });
  }
  return root;
}

function buildPreview(source) {
  const groups = new Map();
  for (const [name, token] of Object.entries(source.tokens)) {
    if (!groups.has(token.group)) groups.set(token.group, []);
    groups.get(token.group).push({ name, type: token.type, scope: token.scope, values: token.values });
  }
  const output = [...groups.entries()]
    .sort(([a], [b]) => compareCodeUnits(a, b))
    .map(([group, tokens]) => ({ group, tokens }));
  return `// GENERATED by packages/lyra-ui/scripts/generate-design-tokens.mjs. Do not edit.\n` +
    `export const LYRA_TOKEN_PREVIEW_GROUPS = Object.freeze(${JSON.stringify(output, null, 2)});\n`;
}

/**
 * llms/tokens.md (scripts/build-llms.mjs's buildTokens()) reads only name/scope/themeInput/values,
 * never `description` -- most of it is boilerplate ("Canonical shared component token for <name>.")
 * restating the name anyway, so it is dropped here rather than duplicated into an unread fixture.
 */
function buildDocsInput(source) {
  return {
    schemaVersion: 1,
    authority: source.source.authority,
    tokens: Object.entries(source.tokens).map(([name, { description: _description, ...rest }]) => ({
      name,
      ...rest,
    })),
  };
}

function buildEditorInput(source) {
  const properties = new Map();
  for (const [name, token] of Object.entries(source.tokens)) {
    properties.set(name, {
      name,
      description: token.description,
      references: token.themeInput ? [token.themeInput] : [],
    });
  }
  for (const [name, token] of cssInputTokens(source)) {
    if (!properties.has(name)) {
      properties.set(name, { name, description: token.description, references: [] });
    }
  }
  properties.set('--lr-surface-background', { name: '--lr-surface-background', description: 'Base fill for the opt-in lr-surface-chrome native utility; falls back to the local semantic overlay surface.', references: [] });
  return { schemaVersion: 1, properties: [...properties.values()].sort((a, b) => compareCodeUnits(a.name, b.name)) };
}

/** CSS, editor and preview exports carry the effective default profile; design-tokens.json keeps the authored Lyra tree and names the default in `defaultStyle`. */
export function projectDefaultTokenSource(source, packageDir = defaultPackageDir) {
  const projected = structuredClone(source);
  const inputs = defaultStyleInputs(readStyleModel(packageDir));
  for (const [name, token] of Object.entries(projected.tokens)) {
    for (const mode of ['light', 'dark']) {
      const value = token.values[mode];
      if (value === undefined) continue;
      token.values[mode] = token.scope === 'theme-input' ? inputs[name]?.[mode] ?? inputs[name]?.light ?? value : replaceStyleFallbacks(value, inputs, mode, source.tokens);
    }
  }
  return projected;
}

export function buildDesignTokenArtifacts(source, packageDir = defaultPackageDir) {
  const canonicalSource = source;
  source = projectDefaultTokenSource(source, packageDir);
  const repoDir = path.resolve(packageDir, '..', '..');
  const layerOrder = readLayerOrderStatement(packageDir);
  const looks = readLookInterchange(packageDir);
  const profile = readStyleModel(packageDir).defaults;
  looks.defaultStyle = profile;
  const options = buildOptionPresetInterchange(readOptionPresetSources(packageDir));
  return [
    [path.join(packageDir, 'design-tokens.json'), publishedJson(buildDtcg(canonicalSource, looks, options, readPublicProperties(packageDir, new Set(Object.entries(canonicalSource.tokens).flatMap(([name, token]) => [name, token.themeInput].filter(Boolean))))))],
    [path.join(packageDir, 'src', 'styles', 'design-tokens.css'), buildCss(source, layerOrder)],
    [path.join(packageDir, 'src', 'styles', 'tokens-root.css'), buildRootTokensCss(source, layerOrder)],
    [path.join(packageDir, 'src', 'internal', 'document-tokens.generated.ts'), buildDocumentTokenModule(source, layerOrder)],
    [path.join(packageDir, 'src', 'internal', 'document-token-css.generated.ts'), buildDocumentTokenCssModule(source, layerOrder)],
    [path.join(packageDir, 'src', 'internal', 'host-preference-tokens.generated.ts'), buildHostPreferenceTokenModule(source)],
    [path.join(packageDir, 'src', 'internal', 'specialist-tokens.generated.ts'), buildSpecialistTokenModule(source)],
    [path.join(packageDir, 'scripts', 'theme-scope-vocabulary.generated.mjs'), buildThemeScopeVocabularyModule(source)],
    [path.join(repoDir, '.storybook', 'token-preview.generated.js'), buildPreview(source)],
    [path.join(packageDir, 'scripts', 'fixtures', 'token-docs.generated.json'), json(buildDocsInput(source))],
    [path.join(packageDir, 'scripts', 'fixtures', 'token-editor.generated.json'), json(buildEditorInput(source))],
  ];
}

export function generateDesignTokenArtifacts({ packageDir = defaultPackageDir, check = false } = {}) {
  const source = readCanonicalTokens(packageDir);
  const projectedSource = projectDefaultTokenSource(source, packageDir);
  const errors = [
    ...validateCanonicalTokens(source),
    ...validateRootTokenSubset(source),
    ...verifyRuntimeTokenParity(source, packageDir),
    ...verifyRecordPartition(source, packageDir),
    ...validateDocumentLayer(projectedSource),
    ...verifyHostLocalTokens(projectedSource, packageDir),
  ];
  if (errors.length) throw new Error(`Design-token validation failed:\n- ${errors.join('\n- ')}`);
  const stale = [];
  for (const [file, content] of buildDesignTokenArtifacts(source, packageDir)) {
    const fresh = existsSync(file) && readFileSync(file, 'utf8') === content;
    if (check) {
      if (!fresh) stale.push(normalizePath(path.relative(packageDir, file)));
    } else if (!fresh) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
  }
  if (stale.length) throw new Error(`Generated design-token artifacts are stale:\n- ${stale.join('\n- ')}`);
  return stale;
}

if (isMainModule(import.meta.url)) {
  const check = process.argv.includes('--check');
  try {
    generateDesignTokenArtifacts({ check });
    console.log(check ? 'Canonical design-token artifacts are fresh.' : 'Canonical design-token artifacts generated.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
