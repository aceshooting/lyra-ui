import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isLyraThemeTokenName, unsafeValueReason } from './theme-token-grammar.mjs';
import { SERIES, solveAccentRamp } from './chart-palette-solver.mjs';

const LAYERS = '@layer lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides;\n@layer lr-theme-preset.look, lr-theme-preset.density, lr-theme-preset.surface, lr-theme-preset.accent, lr-theme-preset.mode;\n';
// Standalone styles establish the order; aggregate composition retains its own prelude.
function layerBody(css) {
  if (!css.startsWith(LAYERS)) throw new Error('Missing generated layer prelude');
  return css.slice(LAYERS.length);
}

export const STYLE_VERSION = '1';
/**
 * Semantic roles a `data-lr-accent-<role>` attribute remaps to a named gemstone ramp. Brand keeps
 * its own `data-lr-accent` attribute, which also owns the focus colour.
 */
export const ACCENT_ROLES = Object.freeze(['neutral', 'success', 'warning', 'danger']);
const ACCENT_ROLE_ATTRIBUTES = ACCENT_ROLES.map(role => `[data-lr-accent-${role}]`);
/** A marked element carrying inline private slots: what applyLyraStyleScope() writes (any copy). */
const RUNTIME_SLOT_SCOPE = `[data-lr-theme-scope][style*='--_lr-']`;
const short = name => name.slice('--lr-theme-'.length);
const slot = (name, mode, kind = 'l') => `--_lr-${kind}${mode === 'light' ? 'l' : 'd'}-${short(name)}`;
const accentOwned = name => /^--lr-theme-color-(?:brand|success|warning|danger|neutral)-(?:fill|border|on)-(?:quiet|normal|loud)$/.test(name) || name === '--lr-theme-color-focus';
/** A region whose chart series the app chose: a palette attribute, or chart inputs written at runtime. */
const CHART_CHOICE = `:is([data-lr-chart-palette], [data-lr-theme-scope][style*='-color-chart-'])`;
const followTarget = (name, value) => {
  const channel = name.match(/^--lr-theme-color-(?:success|warning|danger|neutral)-((?:fill|border|on)-(?:quiet|normal|loud))$/)?.[1];
  return channel && value === `var(--lr-theme-color-brand-${channel})` ? `--lr-theme-color-brand-${channel}` : null;
};
const branchValue = (value, mode) => typeof value === 'string' ? value : value?.[mode] ?? null;
export const quote = value => value === null ? 'null' : `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n').replaceAll('\r', '\\r')}'`;
/**
 * Theme inputs whose canonical light/dark defaults already live directly in the document layer
 * (`--lr-size-*`) or specialist host sheets (`--lr-terminal-*`, `--lr-graph-*`) as `var()`
 * fallbacks, and that no built-in look overrides. Omitting them from `:root` and mode boundaries
 * in `theme.css` avoids 200+ dead inherited custom properties while consumer overrides keep working.
 */
export const FALLBACK_OWNED_THEME_INPUT = /^--lr-theme-(?:size-|terminal-|graph-)/;

const densityNames = [
  ...['2xs', 'xs', 's', 'm', 'l', '2xl'].map(size => `--lr-theme-space-${size}`),
  ...['2xs', 'xs', 's', 'm', 'l', 'xl'].map(size => `--lr-theme-form-control-height-${size}`),
  '--lr-theme-icon-button-size',
];

export function validateLook(look) {
  if (!look || typeof look.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(look.id) || look.id.length > 64 || look.id === 'custom') throw new Error('Invalid look id');
  if (!look.tokens || typeof look.tokens !== 'object' || Array.isArray(look.tokens)) throw new Error(`${look.id}: invalid look tokens`);
  const entries = Object.entries(look.tokens);
  if (entries.length > 512) throw new Error(`${look.id}: too many inputs`);
  for (const [name, value] of entries) {
    if (!isLyraThemeTokenName(name) || name.startsWith('--lr-theme-surface-')) throw new Error(`${look.id}: invalid look input ${name}`);
    if (typeof value !== 'string' && (!value || Array.isArray(value) || typeof value !== 'object' || !Object.keys(value).length || Object.keys(value).some(key => !['light', 'dark'].includes(key)))) throw new Error(`${name}: invalid mode pair`);
    if (branchValue(value, 'light') === null && branchValue(value, 'dark') === null) throw new Error(`${name}: empty mode pair`);
    if (name === '--lr-theme-shadow-color' && branchValue(value, 'light') !== branchValue(value, 'dark')) throw new Error(`${look.id}: shadow color must be mode-independent`);
    for (const mode of ['light', 'dark']) {
      const input = branchValue(value, mode);
      if (input === null) continue;
      if (unsafeValueReason(input)) throw new Error(`${look.id}: invalid ${mode} value for ${name}`);
      for (const reference of input.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (reference[1] !== '--lr-theme-shadow-color' && !followTarget(name, input)) throw new Error(`${look.id}: unresolved cross-axis reference ${reference[1]}`);
      }
    }
  }
}

export function readStyleModel(packageDir) {
  const defaults = JSON.parse(readFileSync(join(packageDir, 'tokens/default-style.json'), 'utf8'));
  if (Object.keys(defaults).sort().join(',') !== 'accent,density,look,mode,surface' || !['solid', 'glass'].includes(defaults.surface) || !['comfortable', 'compact', 'touch'].includes(defaults.density) || !['light', 'dark', 'system'].includes(defaults.mode)) throw new Error('Invalid built-in style profile');
  const canonical = JSON.parse(readFileSync(join(packageDir, 'tokens/canonical-tokens.json'), 'utf8'));
  const base = Object.fromEntries(Object.entries(canonical.tokens).filter(([, value]) => value.scope === 'theme-input').map(([name, value]) => [name, value.values]));
  const looks = readdirSync(join(packageDir, 'tokens/looks')).filter(file => file.endsWith('.json')).sort().map(file => JSON.parse(readFileSync(join(packageDir, 'tokens/looks', file), 'utf8')));
  looks.forEach(validateLook);
  const gemstones = [...readFileSync(join(packageDir, 'src/theme/gemstones-data.ts'), 'utf8').matchAll(/(\w+): \{ key: '\w+', fill: '([^']+)'/g)].map(match => match[1]);
  if (!looks.some(look => look.id === defaults.look) || !gemstones.includes(defaults.accent)) throw new Error('Unknown built-in profile look or accent');
  const names = [...new Set([...Object.keys(base), ...looks.flatMap(look => Object.keys(look.tokens))])].sort();
  const paired = names.filter(name => base[name]?.dark !== undefined || looks.some(look => typeof look.tokens[name] === 'object'));
  const density = densityNames.filter(name => names.includes(name));
  const slotted = [...new Set([...paired, ...density])].sort();
  const follow = names.filter(name => /^--lr-theme-color-(?:success|warning|danger|neutral)-(?:fill|border|on)-(?:quiet|normal|loud)$/.test(name));
  const builtInFollow = follow.filter(name =>
    looks.some(look => ['light', 'dark'].some(mode => Boolean(followTarget(name, branchValue(look.tokens[name], mode))))),
  );
  for (const look of looks) {
    for (const name of Object.keys(look.tokens)) {
      if (FALLBACK_OWNED_THEME_INPUT.test(name)) {
        throw new Error(`${look.id}: built-in look overrides fallback-owned input ${name}`);
      }
    }
  }
  return { base, looks, names, paired, density, slotted, follow, builtInFollow, defaults, canonical, packageDir, version: STYLE_VERSION };
}

/** The built-in profile is projected into fallback values without changing the selectable Lyra palette. */
export function defaultStyleInputs(model) {
  const look = model.looks.find(entry => entry.id === model.defaults.look);
  const result = Object.fromEntries(Object.entries(model.base).map(([name, values]) => [name, { ...values }]));
  for (const [name, value] of Object.entries(look.tokens)) {
    result[name] = typeof value === 'string' ? { light: value, ...(model.paired.includes(name) ? { dark: value } : {}) } : { ...result[name], ...value };
  }
  const gemstones = Object.fromEntries([...readFileSync(join(model.packageDir, 'src/theme/gemstones-data.ts'), 'utf8').matchAll(/(\w+): \{ key: '\w+', fill: '([^']+)'/g)].map(match => [match[1], match[2]]));
  const accent = renderAccents(model, { [model.defaults.accent]: gemstones[model.defaults.accent] });
  for (const match of accent.matchAll(/--_lr-a([ld])-([a-z0-9-]+): ([^;]+);/g)) {
    const [, mode, suffix, value] = match;
    (result[`--lr-theme-${suffix}`] ??= {})[mode === 'l' ? 'light' : 'dark'] = value;
  }
  const authored = structuredClone(result);
  for (const mode of ['light', 'dark']) {
    const resolve = (name, seen = new Set()) => {
      const value = authored[name]?.[mode] ?? authored[name]?.light;
      const reference = typeof value === 'string' && value.match(/^var\((--lr-theme-[a-z0-9-]+)\)$/)?.[1];
      if (!reference) return value;
      if (seen.has(name)) throw new Error(`Cyclic built-in fallback ${name}`);
      return resolve(reference, new Set([...seen, name]));
    };
    for (const name of Object.keys(result)) if (result[name][mode] !== undefined) result[name][mode] = resolve(name);
  }
  return result;
}

/** Project theme-input fallbacks without losing the optional local decorative-border alias. */
export function replaceStyleFallbacks(source, inputs, mode, canonicalTokens) {
  const expression = /var\((--lr-theme-[a-z0-9-]+),\s*/g;
  let output = '', previous = 0, match;
  while ((match = expression.exec(source))) {
    let value = inputs[match[1]]?.[mode] ?? inputs[match[1]]?.light;
    if (match[1] === '--lr-theme-color-surface-border-subtle') {
      const canonical = canonicalTokens?.['--lr-color-border-subtle']?.values?.[mode];
      const alias = canonical?.match(/var\(--lr-theme-color-surface-border-subtle,\s*(var\(--lr-color-border\))\)/)?.[1];
      if (!alias) throw new Error('Missing canonical optional decorative-border alias');
      value = value && value !== 'initial'
        ? `color-mix(in srgb, ${value} var(--_lr-subtle-mix,100%), ${alias})`
        : alias;
    } else if (!value || value === 'initial') continue;
    let end = expression.lastIndex, depth = 1;
    while (end < source.length && depth) {
      if (source[end] === '(') depth++;
      else if (source[end] === ')') depth--;
      end++;
    }
    if (depth) throw new Error(`Unclosed theme fallback ${match[1]}`);
    output += source.slice(previous, expression.lastIndex) + value + ')';
    previous = end;
    expression.lastIndex = end;
  }
  return output + source.slice(previous);
}

function branch(model, name, mode, followNames = model.builtInFollow) {
  let result = `var(${slot(name, mode)})`;
  if (followNames.includes(name)) {
    const suffix = short(name);
    const key = mode === 'light' ? 'l' : 'd';
    const target = name.replace(/color-(?:success|warning|danger|neutral)-/, 'color-brand-');
    // The follower reads brand's input as resolved on this same element (accent slot, then look
    // slot, or a brand input written on the element itself), so it can never disagree with brand
    // on any boundary.
    result = `var(--_lr-f${key}-${suffix},${result})var(--_lr-o${key}-${suffix},var(${target}))`;
  }
  return accentOwned(name) ? `var(${slot(name, mode, 'a')},${result})` : result;
}

function resolvedInput(model, name, followNames = model.builtInFollow) {
  const value = model.paired.includes(name)
    ? `var(--_lr-dark-on,${branch(model, name, 'light', followNames)})var(--_lr-light-on,${branch(model, name, 'dark', followNames)})`
    : `var(${slot(name, 'light')})`;
  if (!model.density.includes(name)) return value;
  const spacing = name.startsWith('--lr-theme-space-');
  return `var(--_lr-dense-on,${value})var(--_lr-dense-off,max(calc((${value}) * var(--_lr-density-${spacing ? 'space' : 'control'},1)),${spacing ? '0px' : 'var(--_lr-density-target-min,0px)'}))`;
}

const declarations = entries => entries.map(([name, value, annotation]) => `    ${name}: ${value};${annotation ? ` /* ${annotation} */` : ''}`).join('\n');
const rule = (selector, entries) => `  ${selector} {\n${declarations(entries)}\n  }\n`;
function lookDeclarations(model, tokens, followNames = model.builtInFollow) {
  const result = [];
  for (const [name, value] of Object.entries(tokens)) {
    if (!model.slotted.includes(name)) {
      result.push([name, branchValue(value, 'light') ?? 'initial']);
      continue;
    }
    if (!model.paired.includes(name)) {
      const input = branchValue(value, 'light');
      if (input !== null) result.push([slot(name, 'light'), input]);
      continue;
    }
    for (const mode of ['light', 'dark']) {
      const input = branchValue(value, mode);
      if (input === null) continue;
      if (followTarget(name, input)) {
        const key = mode === 'light' ? 'l' : 'd';
        result.push([`--_lr-f${key}-${short(name)}`, ''], [`--_lr-o${key}-${short(name)}`, 'initial']);
      } else {
        result.push([slot(name, mode), input]);
        if (followNames.includes(name)) {
          const key = mode === 'light' ? 'l' : 'd';
          result.push([`--_lr-f${key}-${short(name)}`, 'initial'], [`--_lr-o${key}-${short(name)}`, '']);
        }
      }
    }
  }
  return result;
}

const modeRule = dark => [['color-scheme', dark ? 'dark' : 'light'], ['--_lr-dark-on', dark ? '' : 'initial'], ['--_lr-light-on', dark ? 'initial' : '']];
function modeAliasSelector(id, mode) {
  const explicit = ':not(:where([data-lr-mode], [data-lr-theme], .lr-light, .lr-dark))';
  return `:where([data-lr-look='${id}']).${mode}${explicit}, :where([data-lr-look='${id}']) .${mode}${explicit}`;
}
// The focus-ring composite (--lr-focus-ring*) is a document-layer output since 28.0.0: every
// boundary that resolves inputs here is also a theme scope that re-derives it, so the resolver no
// longer declares it and no output name has two Lyra owners.
export function modeResolverDeclarations(model, { includeAllFollow = false, includeFallbackOwned = false } = {}) {
  const followNames = includeAllFollow ? model.follow : model.builtInFollow;
  return model.paired
    .filter(name => includeFallbackOwned || !FALLBACK_OWNED_THEME_INPUT.test(name))
    .map(name => [name, resolvedInput(model, name, followNames)]);
}
export function renderLook(model, look, { modeAliases = false } = {}) {
  const selector = `[data-lr-look='${look.id}']`;
  let css = LAYERS + '@layer lr-theme-preset.look {\n' + rule(selector, [['--_lr-look-installed', `${look.id}-${STYLE_VERSION}`], ...lookDeclarations(model, look.tokens, model.follow)]) + '}\n';
  if (modeAliases) {
    const light = modeAliasSelector(look.id, 'light');
    const dark = modeAliasSelector(look.id, 'dark');
    css += '@layer lr-theme {\n' + rule(`${light}, ${dark}`, modeResolverDeclarations(model)) + '}\n';
    css += '@layer lr-theme-preset.mode {\n' + rule(light, modeRule(false)) + rule(dark, modeRule(true)) + '}\n';
  }
  return css;
}

export function renderRuntimeLook(look) {
  const lines = Object.entries(look.tokens).map(([name, value]) => {
    const source = typeof value === 'string' ? quote(value) : `{ ${Object.entries(value).map(([mode, branch]) => `${mode}: ${quote(branch)}`).join(', ')} }`;
    return `    ${quote(name)}: ${source},`;
  });
  return `// GENERATED by scripts/generate-style-axes.mjs; edit tokens/looks/${look.id}.json.\nimport { defineLyraLook } from '../theme.js';\n\n/** The ${look.id} look as a portable, immutable runtime definition. */\nexport const LYRA_${look.id.toUpperCase().replaceAll('-', '_')}_LOOK = defineLyraLook({\n  id: '${look.id}',\n  tokens: {\n${lines.join('\n')}\n  },\n});\n`;
}

export function referenceSurfaces(model, full = false) {
  const names = (full ? ['default', 'raised'] : ['default']).map(surface => `--lr-theme-color-surface-${surface}`);
  if (full) names.push('--lr-theme-color-text-normal', '--lr-theme-color-overlay-strong');
  return Object.fromEntries([{ id: 'lyra', tokens: {} }, ...model.looks].map(look => [look.id,
    Object.fromEntries(['light', 'dark'].map(mode => {
      const values = names.map(name => branchValue(look.tokens[name], mode) ?? model.base[name]?.[mode] ?? model.base[name]?.light);
      return [mode, full ? values : values[0]];
    })),
  ]));
}

export function contrastSurfaces(model) {
  return Object.fromEntries(['light', 'dark'].map(mode => [mode, [...new Set(
    [{ tokens: {} }, ...model.looks].flatMap(look => ['default', 'raised', 'overlay'].map(surface => {
      const name = `--lr-theme-color-surface-${surface}`;
      return branchValue(look.tokens[name], mode) ?? model.base[name]?.[mode] ?? model.base[name]?.light;
    }).concat(Object.entries(look.tokens).filter(([name]) => /^--lr-theme-color-surface-container(?:-lowest|-low|-high|-highest)?$/.test(name)).map(([, value]) => branchValue(value, mode)).filter(Boolean))),
  )]]));
}

/**
 * The theme stylesheet. `core` renders the lean entry: the same inputs, resolvers, mode rules and
 * Lyra-look marker, resolving to Lyra, Solid and no accent, without the built-in Shadcn, Glass and
 * Emerald profile. Those stay opt-in through their standalone looks/, surfaces/ and accents sheets.
 */
const SCRIPT_LANGUAGES = {
  arabic: ['ar', 'fa', 'ps', 'sd', '*-Arab'], urdu: ['ur', 'lah'],
  hebrew: ['he', 'yi', '*-Hebr'], devanagari: ['hi', 'mr', 'ne', '*-Deva'],
  thai: ['th', '*-Thai'], japanese: ['ja', '*-Jpan'], korean: ['ko', '*-Kore'],
  'simplified-chinese': ['zh', '*-Hans'],
  'traditional-chinese': ['zh-TW', 'zh-HK', 'zh-MO', '*-Hant'],
};

/** Render option attributes in CSS so the bootstrap only restores compact selections. */
function renderStyleOptions(model) {
  let css = '@layer lr-theme-preset {\n';
  const optionDeclarations = tokens => [
    ...lookDeclarations(model, tokens),
    ...Object.keys(tokens).filter(name => model.slotted.includes(name)).map(name => [name, resolvedInput(model, name)]),
  ];
  for (const kind of ['shape', 'elevation', 'typography']) {
    const { presets } = JSON.parse(readFileSync(join(model.packageDir, 'tokens/options', kind + '.json'), 'utf8'));
    const names = kind === 'typography' ? ['system', ...Object.keys(SCRIPT_LANGUAGES)] : Object.keys(presets);
    for (const name of names) {
      let selector = `[data-lr-${kind}='${name}']`;
      const languages = kind === 'typography' && SCRIPT_LANGUAGES[name];
      if (languages) {
        const language = languages.map(value => value.startsWith('*-') ? `[lang*="${value.slice(1)}" i]` : `:lang(${value})`).join(', ');
        selector += `, [data-lr-typography='automatic']:is(${language}):not([lang*="-Latn" i])`;
      }
      css += rule(selector, optionDeclarations(presets[name]));
    }
  }
  // Palette values are mutually exclusive. Emit declarations shared by multiple palettes once.
  const palettesByDeclaration = new Map();
  for (const id of ['lyra', 'shadcn', 'material']) {
    const inputs = { ...model.base, ...model.looks.find(look => look.id === id)?.tokens };
    const tokens = Object.fromEntries(Object.entries(inputs).filter(([name]) => name.startsWith('--lr-theme-color-chart-')));
    for (const declaration of optionDeclarations(tokens)) {
      const key = JSON.stringify(declaration);
      if (!palettesByDeclaration.has(key)) palettesByDeclaration.set(key, { declaration, selectors: [] });
      palettesByDeclaration.get(key).selectors.push(`[data-lr-chart-palette='${id}']`);
    }
  }
  const declarationsBySelector = new Map();
  for (const { declaration, selectors } of palettesByDeclaration.values()) {
    const selector = selectors.join(', ');
    if (!declarationsBySelector.has(selector)) declarationsBySelector.set(selector, []);
    declarationsBySelector.get(selector).push(declaration);
  }
  for (const [selector, declarations] of declarationsBySelector) {
    css += rule(selector, declarations);
  }
  return css + '}\n';
}

export function renderTheme(model, { core = false } = {}) {
  const base = [];
  const defaultLook = model.looks.find(look => look.id === model.defaults.look);
  const lookBase = { ...model.base, ...Object.fromEntries(Object.entries(defaultLook.tokens).map(([name, value]) => [name, typeof value === 'string' ? { light: value, ...(model.paired.includes(name) ? { dark: value } : {}) } : { ...model.base[name], ...value }])) };
  const rootDefaults = [];
  for (const name of model.names) {
    if (FALLBACK_OWNED_THEME_INPUT.test(name)) continue;
    const value = model.base[name];
    const projected = lookBase[name];
    if (model.slotted.includes(name)) {
      if (!model.paired.includes(name)) {
        base.push([slot(name, 'light'), value?.light ?? 'initial', value?.light === 'initial' ? 'declared optional input' : undefined]);
        const input = projected?.light ?? 'initial';
        const original = value?.light ?? 'initial';
        const annotation = projected?.light === 'initial' ? 'declared optional input' : undefined;
        const originalAnnotation = value?.light === 'initial' ? 'declared optional input' : undefined;
        if (input !== original || annotation !== originalAnnotation) rootDefaults.push([slot(name, 'light'), input, annotation]);
        continue;
      }
      base.push(
        [slot(name, 'light'), value?.light ?? 'initial', value?.light === 'initial' ? 'declared optional input' : undefined],
        [slot(name, 'dark'), value?.dark ?? value?.light ?? 'initial', value?.dark === 'initial' ? 'declared optional input' : value?.dark === undefined && value?.light !== undefined ? 'mode-independent fallback' : undefined],
      );
      for (const mode of ['light', 'dark']) {
        const input = projected?.[mode] ?? projected?.light ?? 'initial';
        const original = value?.[mode] ?? value?.light ?? 'initial';
        // A default-look value that follows brand compiles to the same private follow switch as an
        // explicit look (lookDeclarations), so the role re-reads brand's accent-then-look chain on
        // every boundary. A raw var() in the root slot would instead be resolved once at :root and
        // inherited, so a brand input written on :root would leak into every scope below it.
        if (followTarget(name, input)) {
          const key = mode === 'light' ? 'l' : 'd';
          rootDefaults.push([`--_lr-f${key}-${short(name)}`, ''], [`--_lr-o${key}-${short(name)}`, 'initial']);
          continue;
        }
        const annotation = projected?.[mode] === 'initial' ? 'declared optional input' : mode === 'dark' && projected?.dark === undefined && projected?.light !== undefined ? 'mode-independent fallback' : undefined;
        const originalAnnotation = value?.[mode] === 'initial' ? 'declared optional input' : mode === 'dark' && value?.dark === undefined && value?.light !== undefined ? 'mode-independent fallback' : undefined;
        if (input !== original || annotation !== originalAnnotation) rootDefaults.push([slot(name, mode), input, annotation]);
      }
    } else {
      base.push([name, value?.light ?? 'initial', value?.light === 'initial' ? 'declared optional input' : undefined]);
      if (projected?.light !== value?.light) rootDefaults.push([name, projected?.light ?? 'initial', projected?.light === 'initial' ? 'declared optional input' : undefined]);
    }
  }
  for (const name of model.builtInFollow) for (const key of ['l', 'd']) base.push([`--_lr-f${key}-${short(name)}`, 'initial'], [`--_lr-o${key}-${short(name)}`, '']);
  // A resolver supplies optional look inputs; clearing one restores its live local alias.
  base.push(['--_lr-subtle-mix', '0%'], ['--_lr-look-installed', `lyra-${STYLE_VERSION}`]);
  rootDefaults.push(['--_lr-look-installed', `${model.defaults.look}-${STYLE_VERSION}`]);
  // Input boundaries re-resolve --lr-theme-* inputs from the inherited slots. The neutral marker
  // data-lr-theme-scope is an output scope only (RFC 0002): it re-derives the document layer from
  // the inputs it inherits, so an input set on :root or on an outer scope reaches a marked region
  // exactly as it reaches an unmarked one. applyLyraStyleScope() writes inline private slots next to
  // the marker; such an element (and only such an element) needs the resolver, hence RUNTIME_SLOT_SCOPE.
  const boundaries = `:root, .lr-light, .lr-dark, [data-lr-theme], [data-lr-mode], [data-lr-look], [data-lr-accent], ${ACCENT_ROLE_ATTRIBUTES.join(', ')}, ${RUNTIME_SLOT_SCOPE}`;
  let css = `/* GENERATED by scripts/generate-style-axes.mjs; edit tokens/canonical-tokens.json and tokens/looks/. */\n${LAYERS}@layer lr-theme {\n`;
  css += rule(':root, [data-lr-look]', base);
  // The default delta keeps the base rule's specificity and layer; explicit looks start at Lyra.
  if (!core) css += rule(':root:where(:not([data-lr-look]))', rootDefaults);
  css += rule(':root', [['--_lr-dense-on', 'initial'], ['--_lr-dense-off', ''], ['--_lr-style-resolver', STYLE_VERSION]]);
  css += rule("[data-lr-accent]", model.names.filter(accentOwned).flatMap(name => [[slot(name, 'light', 'a'), 'initial'], [slot(name, 'dark', 'a'), 'initial']]).concat([['--lr-theme-accent', 'initial']]));
  css += rule(boundaries, modeResolverDeclarations(model));
  css += rule(`:root, [data-lr-look], [data-lr-density], ${RUNTIME_SLOT_SCOPE}`, model.density.map(name => [name, resolvedInput(model, name)]));
  css += '}\n@layer lr-theme-preset.mode {\n';
  css += rule(":where(:root), [data-lr-mode='system']", modeRule(false));
  css += "  @media (prefers-color-scheme: dark) {\n" + rule(":where(:root:not([data-lr-mode]):not([data-lr-theme]):not(.lr-light):not(.lr-dark)), [data-lr-mode='system']", modeRule(true)) + '  }\n';
  css += rule(".lr-light:not([data-lr-mode='dark']):not([data-lr-theme='dark']), [data-lr-theme='light']:not([data-lr-mode='dark'])", modeRule(false));
  css += rule(".lr-dark:not([data-lr-mode='light']):not([data-lr-theme='light']), [data-lr-theme='dark']:not([data-lr-mode='light'])", modeRule(true));
  css += rule("[data-lr-mode='light']", modeRule(false));
  css += rule("[data-lr-mode='dark']", modeRule(true));
  css += '}\n';
  if (!core) css += layerBody(renderLook(model, defaultLook));
  css += layerBody(renderLook(model, { id: 'lyra', tokens: {} }));
  const glass = JSON.parse(readFileSync(join(model.packageDir, 'tokens/surfaces/glass.json'), 'utf8'));
  css += renderStyleOptions(model);
  if (core) return css + layerBody(renderSolidSurface(glass));
  const gemstoneFill = readFileSync(join(model.packageDir, 'src/theme/gemstones-data.ts'), 'utf8').match(new RegExp(`${model.defaults.accent}: \\{ key: '[^']+', fill: '([^']+)'`))?.[1];
  const defaultAccentCss = renderAccents(model, { [model.defaults.accent]: gemstoneFill });
  const defaultAccent = [...defaultAccentCss.matchAll(/(--[_a-z0-9-]+): ([^;]+);/g)].map(match => [match[1], match[2]]);
  css += '@layer lr-theme {\n' + rule(':root:not([data-lr-accent])', defaultAccent) + '}\n';
  css += layerBody(defaultAccentCss);
  return css + layerBody(renderGlass(glass, { defaults: true }));
}

export function renderDensity(data) {
  let css = LAYERS + '@layer lr-theme-preset.density {\n';
  for (const [id, value] of Object.entries(data)) {
    if (!['compact', 'comfortable', 'touch'].includes(id) || !Number.isFinite(value.spacing) || value.spacing <= 0 || !Number.isFinite(value.control) || value.control <= 0 || unsafeValueReason(value.target)) throw new Error(`Invalid density: ${id}`);
    css += rule(`[data-lr-density='${id}']`, [['--_lr-density-installed', STYLE_VERSION], ['--_lr-dense-on', id === 'comfortable' ? 'initial' : ''], ['--_lr-dense-off', id === 'comfortable' ? '' : 'initial'], ['--_lr-density-space', value.spacing], ['--_lr-density-control', value.control], ['--_lr-density-target-min', value.target]]);
  }
  return css + '}\n';
}

/** The native utility consumes the same protected material template as shadow chrome. */
export function renderNativeChrome(data = JSON.parse(readFileSync(new URL('../tokens/surfaces/glass.json', import.meta.url), 'utf8'))) {
  return `\n@layer lr-theme-preset.surface {\n${renderNativeChromeBody(data)}}\n`;
}

function renderNativeChromeBody(data) {
  const helper = readFileSync(new URL('../src/internal/glass-surface.styles.ts', import.meta.url), 'utf8');
  const hostTemplate = helper.split('export const glassHostStyles: CSSResult = css`')[1]?.split('\n`;')[0];
  const surfaceTemplate = helper.split('return css`')[1]?.split('\n  `;\n}')[0];
  if (!hostTemplate || !surfaceTemplate) throw new Error('Shared glass template boundary changed');
  const focusColorExpr = '--_lr-glass-qualified-focus-ring-color: color-mix(\n          in srgb,\n          var(--_lr-glass-original-focus-ring-color, var(--lr-color-text)),\n          var(--lr-color-text) calc(var(--_lr-surface-foreground-weight, 99%) * var(--_lr-surface-enabled, 1) * (1 - var(--_lr-glass-parent-opacity, 0)) * (1 - var(--_lr-preference-glass-opacity, 0)))\n        );';
  if (
    !hostTemplate.includes(focusColorExpr)
    || !hostTemplate.includes('${glassFocusRing};')
    || !hostTemplate.includes('--_lr-glass-qualified-focus-ring-color: initial;')
  ) {
    throw new Error('Shared glass host focus-ring template changed');
  }
  const selector = ':where(.lr-surface-chrome)';
  const fill = 'var(--lr-surface-background, var(--lr-theme-color-surface-container-high, var(--lr-theme-color-surface-overlay, Canvas)))';
  // The glass host restates the focus ring against its qualified colour, inheriting --lr-focus-ring-width
  // and --_lr-glass-original-focus-ring-color from the document token layer with Shadcn fallbacks.
  const glassFocusRing = '--lr-focus-ring-color: var(--_lr-glass-qualified-focus-ring-color, var(--_lr-glass-original-focus-ring-color, var(--lr-theme-color-focus, Highlight))); --lr-focus-ring: var(--lr-focus-ring-width, max(var(--lr-theme-focus-ring-width, 3px), var(--_lr-preference-focus-min, 0px))) solid var(--lr-focus-ring-color)';
  const placeholders = new Map([
    ['surface', selector], ['children', ':where(.lr-surface-chrome > *)'], ['layer', `${selector}::before`],
    ['captureSurface', selector], ['captureScope', ":where(.lr-surface-chrome[data-lr-surface='glass'])"],
    ['captureChildren', ":where(.lr-surface-chrome[data-lr-surface='glass'] > *)"],
    ['fill', fill], ['restingFill', fill],
    ['resetRestingFill', ''],
    ['scrollLayerSize', ''],
    ["scrolling === true ? css`var(--_lr-glass-viewport-width, 100%)` : css`auto`", 'auto'],
    ["scrolling === true ? css`var(--_lr-glass-viewport-height, 100%)` : css`auto`", 'auto'],
  ]);
  const replaceOnce = (source, target, replacement, label) => {
    if (!source.includes(target)) throw new Error(`Shared glass surface template anchor changed: ${label}`);
    return source.replace(target, replacement);
  };
  let recipe = surfaceTemplate.replace(/\$\{([^}]+)\}/g, (_, expression) => {
    if (!placeholders.has(expression)) throw new Error(`Unrecognized shared glass placeholder ${expression}`);
    return placeholders.get(expression);
  }).replace(/\n[ \t]+\n/g, '\n')
    .replaceAll('calc(var(--lr-layer-base) - var(--lr-layer-content))', '-1')
    .replaceAll('var(--lr-border-width-thin)', 'var(--lr-border-width-thin, 1px)')
    .replaceAll('var(--_lr-glass-original-text-quiet)', 'var(--_lr-glass-original-text-quiet, var(--_lr-preference-quiet-color, var(--lr-theme-color-text-quiet, CanvasText)))')
    .replaceAll('var(--_lr-glass-original-border)', 'var(--_lr-glass-original-border, var(--_lr-preference-control-color, var(--lr-theme-color-surface-border, CanvasText)))')
    .replaceAll('var(--_lr-glass-original-border-strong)', 'var(--_lr-glass-original-border-strong, var(--_lr-preference-control-color, var(--lr-theme-color-border-strong, CanvasText)))');
  // Merge defaults, capture opacity, focus-ring qualification, reduced-transparency reset and
  // forced-colors overrides directly into the shared surface rules: on native chrome the host and
  // surface are the same element, and [data-lr-surface='solid'|'glass'] are already declared above.
  recipe = replaceOnce(
    recipe,
    `${selector} {\n      background:`,
    `${selector} {\n      color: var(--lr-color-text, var(--lr-theme-color-text-normal, CanvasText));\n      --_lr-surface-default-blur: ${data.blur};\n      --_lr-surface-default-maximum-blur: ${data.maximumBlur};\n      --_lr-surface-default-highlight: ${data.highlight};\n      --_lr-next-glass-opacity: var(--_lr-surface-child-opacity, 1);\n      background:`,
    'base surface block',
  );
  recipe = replaceOnce(
    recipe,
    `\n    ${selector} {\n      --_lr-next-glass-opacity: var(--_lr-surface-child-opacity, 1);\n    }`,
    '',
    'capture surface block',
  );
  recipe = replaceOnce(
    recipe,
    '--lr-color-border-strong: var(--_lr-glass-qualified-border-strong, var(--_lr-glass-original-border-strong, var(--_lr-preference-control-color, var(--lr-theme-color-border-strong, CanvasText))));',
    `--lr-color-border-strong: var(--_lr-glass-qualified-border-strong, var(--_lr-glass-original-border-strong, var(--_lr-preference-control-color, var(--lr-theme-color-border-strong, CanvasText))));\n          ${glassFocusRing};`,
    'forced-colors:none surface block',
  );
  recipe = replaceOnce(
    recipe,
    '--_lr-glass-danger-text: color-mix(in srgb, var(--lr-color-danger), var(--lr-color-text) var(--_lr-glass-foreground-weight));',
    '--_lr-glass-danger-text: color-mix(in srgb, var(--lr-color-danger), var(--lr-color-text) var(--_lr-glass-foreground-weight));\n        --_lr-glass-qualified-focus-ring-color: color-mix(in srgb, var(--_lr-glass-original-focus-ring-color, var(--lr-color-text)), var(--lr-color-text) var(--_lr-glass-foreground-weight));',
    'supports surface block',
  );
  const reducedBlock = `@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {\n      ${selector} {\n        background: ${fill};\n        --_lr-glass-active: initial;\n        --_lr-glass-foreground-weight: initial;\n        --_lr-glass-border-weight: initial;\n      }`;
  recipe = replaceOnce(
    recipe,
    reducedBlock,
    reducedBlock.replace(
      '--_lr-glass-border-weight: initial;',
      '--_lr-glass-border-weight: initial;\n        --_lr-glass-qualified-focus-ring-color: initial;',
    ),
    'reduced-transparency block',
  );
  recipe = replaceOnce(
    recipe,
    `@media (forced-colors: active) {\n      ${selector} { background: Canvas; }\n    }`,
    `@media (forced-colors: active) {\n      ${selector} {\n        background: Canvas;\n        --lr-color-text: CanvasText;\n        --lr-color-text-quiet: CanvasText;\n        --lr-color-border: ButtonText;\n        --lr-color-border-strong: ButtonText;\n        --lr-focus-ring-color: Highlight;\n      }\n    }`,
    'forced-colors block',
  );
  return `${rule(':where(.lr-surface-chrome:not(dialog, [popover]))', [['position', 'relative']])}${recipe}\n${rule(`${selector}:popover-open, ${selector}:modal`, [['--_lr-glass-parent-opacity', 'initial !important'], ['--_lr-glass-blocker', 'var(--_lr-surface-root-filter, initial) !important']])}`;
}

const SOLID_SURFACE_DECLARATIONS = [['--_lr-surface-installed', STYLE_VERSION], ['--_lr-surface-enabled', '0'], ['--_lr-surface-root-filter', 'none'], ['--_lr-glass-blocker', 'none'], ['--_lr-surface-maximum-blur', 'initial'], ['--_lr-surface-content', 'none'], ['--_lr-surface-isolation', 'auto'], ['--_lr-surface-child-filter', 'initial'], ['--_lr-surface-child-opacity', '0'], ['--_lr-glass-parent-opacity', '0'], ['--_lr-next-glass-opacity', '0']];

function surfaceBaseRules(data) {
  const clear = data.clearMedia;
  return rule(':root', [['--lr-theme-surface-opacity', data.opacity]])
    + rule(':root, :host', [['--_lr-media-clear-scrim-start', clear.scrimStart], ['--_lr-media-clear-scrim-end', clear.scrimEnd], ['--_lr-media-clear-fill', `rgb(255 255 255 / ${clear.fillOpacity})`], ['--_lr-media-clear-text', '#ffffff'], ['--_lr-glass-dark-anchor', data.darkFillAnchor]]);
}

/** Solid as the root default; surfaces/glass.css adds the Glass material and native chrome. */
function renderSolidSurface(data) {
  return `${LAYERS}@layer lr-theme-preset.surface {\n${surfaceBaseRules(data)}${rule(":root:not([data-lr-surface]), [data-lr-surface='solid']", SOLID_SURFACE_DECLARATIONS)}}\n`;
}

export function renderGlass(data, { defaults = false } = {}) {
  if (data.darkFillAnchor !== '#000000') throw new Error('Invalid dark glass fill anchor');
  if (!(Number.isFinite(data.borderWeight) && data.borderWeight > 0 && data.borderWeight <= 4) || !(data.foregroundWeight >= 0.8 && data.foregroundWeight <= 1) || !(Number.isFinite(data.minimumOpacity) && data.minimumOpacity >= 0 && data.minimumOpacity <= 1) || !(Number.isFinite(data.opacity) && data.opacity >= data.minimumOpacity && data.opacity <= 1) || !(data.saturation >= 0 && data.saturation <= 2)) throw new Error('Invalid glass bounds');
  for (const name of ['blur', 'maximumBlur', 'highlight']) if (unsafeValueReason(data[name])) throw new Error(`Invalid glass ${name}`);
  const radius = value => typeof value === 'string' && /^(?:\d+|\d+\.\d+)px$/.test(value) ? Number.parseFloat(value) : NaN;
  if (!(radius(data.blur) >= 0 && radius(data.blur) <= radius(data.maximumBlur) && radius(data.maximumBlur) <= 16)) throw new Error('Invalid glass blur radius bound');
  const highlightAlpha = Number(data.highlight.match(/^rgb\(255 255 255 \/ (0(?:\.\d+)?)\)$/)?.[1]);
  if (!(highlightAlpha >= 0 && highlightAlpha <= 0.12)) throw new Error('Invalid glass highlight bound');
  const clear = data.clearMedia;
  if (!clear || !(clear.scrimStart >= 0.78 && clear.scrimStart <= 1) || !(clear.scrimEnd >= clear.scrimStart && clear.scrimEnd <= 1) || !(clear.fillOpacity >= 0 && clear.fillOpacity <= 0.08)) throw new Error('Invalid clear media bounds');
  const chromatic = data.chromaticForeground;
  if (!chromatic || !(chromatic.lightLightness > 0 && chromatic.lightLightness <= 0.35) || !(chromatic.lightChroma > 0 && chromatic.lightChroma <= 1) || !(chromatic.darkLightness >= 0.85 && chromatic.darkLightness < 1) || !(chromatic.darkChroma > 0 && chromatic.darkChroma <= 1)) throw new Error('Invalid chromatic glass bounds');
  const helper = readFileSync(new URL('../src/internal/glass-surface.styles.ts', import.meta.url), 'utf8');
  for (const [name, value] of [['--_lr-surface-min-opacity', data.minimumOpacity], ['--lr-theme-surface-opacity', data.opacity], ['--_lr-surface-foreground-weight', `${data.foregroundWeight * 100}%`], ['--_lr-surface-border-weight', `${data.borderWeight * 100}%`], ['--lr-theme-surface-saturation', data.saturation], ['--_lr-surface-chromatic-light-l', chromatic.lightLightness], ['--_lr-surface-chromatic-light-c', chromatic.lightChroma], ['--_lr-surface-chromatic-dark-l', chromatic.darkLightness], ['--_lr-surface-chromatic-dark-c', chromatic.darkChroma]]) {
    if (!helper.includes(`var(${name}, ${value})`)) throw new Error(`Intrinsic glass fallback differs from canonical ${name}`);
  }

  let css = LAYERS;
  if (!defaults) {
    // Standalone surfaces/glass.css needs baseline mode switches so glass fill and chromatic
    // qualification work even when theme.css and tokens-root.css are not loaded.
    const lightSwitch = [['--_lr-dark-on', 'initial'], ['--_lr-light-on', '']];
    const darkSwitch = [['--_lr-dark-on', ''], ['--_lr-light-on', 'initial']];
    css += '@layer lr-base {\n'
      + rule(":where(:root), [data-lr-mode='system']", lightSwitch)
      + "  @media (prefers-color-scheme: dark) {\n"
      + rule(":where(:root:not([data-lr-mode]):not([data-lr-theme]):not(.lr-light):not(.lr-dark)), [data-lr-mode='system']", darkSwitch)
      + '  }\n'
      + rule(".lr-light:not([data-lr-mode='dark']):not([data-lr-theme='dark']), [data-lr-theme='light']:not([data-lr-mode='dark'])", lightSwitch)
      + rule(".lr-dark:not([data-lr-mode='light']):not([data-lr-theme='light']), [data-lr-theme='dark']:not([data-lr-mode='light'])", darkSwitch)
      + rule("[data-lr-mode='light']", lightSwitch)
      + rule("[data-lr-mode='dark']", darkSwitch)
      + '}\n';
  }
  css += '@layer lr-theme-preset.surface {\n';
  // --lr-theme-surface-glass-dark-share stays unregistered: an inherited @property makes every
  // Chromium re-theme markedly slower. A value that is not a percentage voids the dark fill; the
  // development build reports one set on the root.
  css += surfaceBaseRules(data);
  css += rule(defaults ? ":root:not([data-lr-surface]), [data-lr-surface='glass']" : "[data-lr-surface='glass']", [['--_lr-surface-installed', STYLE_VERSION], ['--_lr-surface-enabled', '1'], ['--_lr-surface-root-filter', 'initial'], ['--_lr-glass-blocker', 'initial'], ['--_lr-surface-content', "''"], ['--_lr-surface-isolation', 'isolate'], ['--_lr-surface-min-opacity', data.minimumOpacity], ['--_lr-surface-maximum-blur', data.maximumBlur], ['--_lr-surface-foreground-weight', `${data.foregroundWeight * 100}%`], ['--_lr-surface-border-weight', `${data.borderWeight * 100}%`], ['--_lr-surface-chromatic-light-l', chromatic.lightLightness], ['--_lr-surface-chromatic-light-c', chromatic.lightChroma], ['--_lr-surface-chromatic-dark-l', chromatic.darkLightness], ['--_lr-surface-chromatic-dark-c', chromatic.darkChroma], ['--_lr-surface-child-filter', 'none'], ['--_lr-surface-child-opacity', '1'], ['--lr-theme-surface-blur', data.blur], ['--lr-theme-surface-saturation', data.saturation], ['--lr-theme-surface-highlight', data.highlight]]);
  css += rule("[data-lr-surface='solid']", SOLID_SURFACE_DECLARATIONS);
  return css + renderNativeChromeBody(data) + '}\n';
}

/** Read concrete base values from the generated asset so static color gates measure shipped data. */
export function concreteThemeCss(css) {
  if (!css.startsWith('/* GENERATED by scripts/generate-style-axes.mjs;')) return css;
  const body = css.match(/:root, \[data-lr-look\] \{([^}]+)\}/)?.[1];
  if (!body) throw new Error('Generated theme has no base input rule');
  const light = new Map();
  const dark = new Map();
  const fallbacks = new Set();
  const rootDefaults = css.match(/:root:where\(:not\(\[data-lr-look\]\)\) \{([^}]+)\}/)?.[1] ?? '';
  for (const match of `${body}\n${rootDefaults}`.matchAll(/(--(?:lr-theme-|_lr-l[ld]-)[a-z0-9-]+):\s*([^;]*);(?:[ \t]*\/\* (mode-independent fallback|declared optional input) \*\/)?/g)) {
    const [, name, rawValue, annotation] = match;
    const value = rawValue.trim();
    const declaredOptional = annotation === 'declared optional input';
    if (declaredOptional && value !== 'initial') {
      throw new Error(`Invalid declared optional input ${name}`);
    }
    if (value === 'initial' && !declaredOptional) continue;
    if (name.startsWith('--lr-theme-')) light.set(name, value);
    else if (name.startsWith('--_lr-ll-')) light.set(`--lr-theme-${name.slice(9)}`, value);
    else if (name.startsWith('--_lr-ld-')) {
      dark.set(`--lr-theme-${name.slice(9)}`, value);
      fallbacks.delete(`--lr-theme-${name.slice(9)}`);
    }
    if (annotation === 'mode-independent fallback') {
      if (!name.startsWith('--_lr-ld-')) throw new Error(`Invalid generated fallback slot ${name}`);
      fallbacks.add(`--lr-theme-${name.slice(9)}`);
    }
  }
  if (!dark.size) throw new Error('Generated theme has no dark input slots');
  for (const name of fallbacks) {
    if (dark.get(name) !== light.get(name)) throw new Error(`Generated fallback differs from light input ${name}`);
    dark.delete(name);
  }
  // A default-look role that follows brand is compiled to a follow switch (`--_lr-f<l|d>-<role>: ;`)
  // rather than a slot value; measure it as the brand channel it follows.
  for (const match of rootDefaults.matchAll(/--_lr-f([ld])-(color-(?:success|warning|danger|neutral)-((?:fill|border|on)-(?:quiet|normal|loud))):\s*;/g)) {
    (match[1] === 'l' ? light : dark).set(`--lr-theme-${match[2]}`, `var(--lr-theme-color-brand-${match[3]})`);
  }
  const authoredLight = new Map(light);
  const authoredDark = new Map(dark);
  const accentBody = css.match(/:root:not\(\[data-lr-accent\]\) \{([^}]+)\}/)?.[1];
  for (const match of (accentBody ?? '').matchAll(/--_lr-a([ld])-([a-z0-9-]+):\s*([^;]+);/g)) {
    (match[1] === 'l' ? light : dark).set(`--lr-theme-${match[2]}`, match[3].trim());
  }
  const resolve = (name, mode, seen = new Set()) => {
    const own = mode === 'light' ? light : dark;
    const value = own.get(name) ?? authoredLight.get(name);
    const reference = value?.match(/^var\((--lr-theme-[a-z0-9-]+)\)$/)?.[1];
    if (!reference) return value;
    if (seen.has(name)) throw new Error(`Cyclic concrete theme ${name}`);
    return resolve(reference, mode, new Set([...seen, name]));
  };
  for (const name of authoredLight.keys()) {
    const lightValue = resolve(name, 'light');
    const darkValue = resolve(name, 'dark');
    light.set(name, lightValue);
    if (authoredDark.has(name) || dark.has(name) || darkValue !== lightValue) dark.set(name, darkValue);
  }
  // Complete shipped theme.css files delegate terminal and graph specialist inputs to their
  // per-host specialist fallback record rather than declaring them on :root; project those
  // shipped fallback values here so contrast gates measure the actual effective palette.
  if (css.includes('/* The document token layer') && !light.has('--lr-theme-terminal-color-red')) {
    const specialistSource = readFileSync(new URL('../src/internal/tokens/specialist-tokens.styles.ts', import.meta.url), 'utf8');
    const readSpecialistMode = (fragment, target) => {
      const block = specialistSource.match(new RegExp(`const ${fragment} = css\`([\\s\\S]*?)\`;`))?.[1] ?? '';
      for (const match of block.matchAll(/var\((--lr-theme-(?:terminal|graph)-[a-z0-9-]+),\s*([^)]+)\)/g)) {
        if (!target.has(match[1])) target.set(match[1], match[2].trim());
      }
    };
    readSpecialistMode('lightSpecialistTokens', light);
    readSpecialistMode('darkSpecialistTokens', dark);
  }
  return rule(':root', [...light]) + rule(".lr-dark,\n  [data-lr-theme='dark']", [...dark]);
}

/**
 * One named accent's ramp per mode, qualified against every built-in reference surface: foregrounds
 * meet 4.5:1 on their fill, the loud fill meets 4.5:1 against the quiet fill and every reference
 * surface, and normal/loud borders and the focus colour meet 3:1 against every reference surface.
 * The ramp depends only on the colour, so brand and every per-role remap share it.
 */
function accentRamps(model, id, hex) {
  const rgb = hex => {
    if (typeof hex !== 'string' || !/^#[a-f0-9]{6}$/i.test(hex)) throw new Error(`Built-in accent reference must be opaque six-digit hex: ${hex}`);
    return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  };
  const mix = (a, b, weight) => a.map((value, index) => Math.round(value * (1 - weight) + b[index] * weight));
  const luminance = color => color.map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  const foreground = color => contrast(color, [0, 0, 0]) >= contrast(color, [255, 255, 255]) ? [0, 0, 0] : [255, 255, 255];
  const surfaces = contrastSurfaces(model);
  const ramps = {};
  for (const mode of ['light', 'dark']) {
    const background = rgb(model.base['--lr-theme-color-surface-default'][mode]);
    const references = surfaces[mode].map(rgb);
    const floor = (color, minimum = 3, extra = []) => {
      const target = foreground(background);
      for (let step = 0; step <= 10; step++) {
        const candidate = mix(color, target, step / 10);
        if ([...references, ...extra].every(reference => contrast(candidate, reference) >= minimum)) return candidate;
      }
      throw new Error(`No shared ${mode} accent contrast of ${minimum}:1 for ${id}`);
    };
    const color = rgb(hex);
    const quiet = mix(background, color, mode === 'dark' ? 0.24 : 0.14);
    const normal = mix(background, color, mode === 'dark' ? 0.62 : 0.55);
    const loud = floor(color, 4.5, [quiet]);
    const values = {
      'fill-quiet': quiet, 'fill-normal': normal, 'fill-loud': loud,
      'border-quiet': mix(background, color, mode === 'dark' ? 0.46 : 0.38),
      'border-normal': floor(mix(background, color, mode === 'dark' ? 0.78 : 0.72)),
      'border-loud': floor(mix(loud, mode === 'dark' ? [255, 255, 255] : [0, 0, 0], 0.2)),
      'on-quiet': foreground(quiet), 'on-normal': foreground(normal), 'on-loud': foreground(loud),
    };
    ramps[mode] = { channels: Object.fromEntries(Object.entries(values).map(([channel, value]) => [channel, `rgb(${value.join(' ')})`])), focus: `rgb(${floor(color).join(' ')})` };
  }
  return ramps;
}

const chartRamps = new Map();
/** Series 1 is the loud brand fill; the rest are solved per mode against every reference surface. */
function accentChartRamp(model, id, fill, mode) {
  const brand = '#' + fill.match(/^rgb\((\d+) (\d+) (\d+)\)$/).slice(1).map(value => Number(value).toString(16).padStart(2, '0')).join('');
  const key = `${mode}:${brand}`;
  if (!chartRamps.has(key)) chartRamps.set(key, solveAccentRamp(brand, contrastSurfaces(model)[mode], mode, id));
  return chartRamps.get(key);
}

/** Categorical chart slots, light series first; `ramp` returns the eight values of a mode. */
const chartSlots = ramp => ['light', 'dark'].flatMap(mode => ramp(mode).map((value, index) => [slot(`--lr-theme-color-chart-${index + 1}`, mode), value]));

/**
 * Static named accents use one ramp per mode, qualified against every built-in reference surface.
 * Each also seeds the look's categorical chart slots, except the default accent: the style runtime
 * writes that one without a choice, so it keeps the default series.
 */
export function renderAccents(model, gemstones) {
  let css = LAYERS + '@layer lr-theme-preset.accent {\n';
  const seeds = id => id !== model.defaults.accent;
  // An accent seeds charts only outside a region with chosen chart series, which it inherits there.
  const charts = (selector, ramp) => rule(`${selector}:not(${CHART_CHOICE} *)`, chartSlots(ramp));
  // A region with any accent restarts from the default series; the ramps below follow and replace them.
  if (Object.keys(gemstones).some(seeds)) {
    css += charts(':where([data-lr-accent]) [data-lr-accent]', mode => Array.from({ length: SERIES }, (_, index) => branchValue(model.base[`--lr-theme-color-chart-${index + 1}`], mode)));
  }
  for (const [id, hex] of Object.entries(gemstones)) {
    const entries = [['--_lr-accent-installed', `${id}-${STYLE_VERSION}`], ['--lr-theme-accent', hex]];
    const ramps = accentRamps(model, id, hex);
    for (const mode of ['light', 'dark']) {
      for (const [channel, value] of Object.entries(ramps[mode].channels)) entries.push([slot(`--lr-theme-color-brand-${channel}`, mode, 'a'), value]);
      entries.push([slot('--lr-theme-color-focus', mode, 'a'), ramps[mode].focus]);
    }
    css += rule(`[data-lr-accent='${id}']`, entries);
    if (seeds(id)) {
      css += charts(`[data-lr-accent='${id}']`, mode => accentChartRamp(model, id, ramps[mode].channels['fill-loud'], mode)
        .map((color, index) => index ? color : `var(${slot('--lr-theme-color-brand-fill-loud', mode, 'a')})`));
    }
  }
  return css + '}\n';
}

/**
 * accent-roles.css: `data-lr-accent-<role>='<gemstone>'` remaps neutral, success, warning or danger
 * to the same qualified ramp the brand accent uses. Opt-in, so pages that never remap a role pay
 * nothing; only the resolver boundaries ship in theme.css and theme-core.css.
 */
export function renderAccentRoles(model, gemstones) {
  let css = LAYERS + '@layer lr-theme-preset.accent {\n';
  const ramps = Object.fromEntries(Object.entries(gemstones).map(([id, hex]) => [id, accentRamps(model, id, hex)]));
  // `none` clears an ancestor's remap for that role, restoring the look's own role colours; any other
  // unknown value changes nothing. A `data-lr-accent` element (lr-theme layer) clears every role.
  for (const role of ACCENT_ROLES) {
    css += rule(`[data-lr-accent-${role}='none']`, model.names.filter(name => accentOwned(name) && name.startsWith(`--lr-theme-color-${role}-`)).flatMap(name => [[slot(name, 'light', 'a'), 'initial'], [slot(name, 'dark', 'a'), 'initial']]));
  }
  // Gemstone-major order keeps each ramp's four identical value runs adjacent, which gzip rewards.
  for (const id of Object.keys(gemstones)) for (const role of ACCENT_ROLES) {
    const entries = [];
    for (const mode of ['light', 'dark']) {
      for (const [channel, value] of Object.entries(ramps[id][mode].channels)) entries.push([slot(`--lr-theme-color-${role}-${channel}`, mode, 'a'), value]);
    }
    css += rule(`[data-lr-accent-${role}='${id}']`, entries);
  }
  return css + '}\n';
}
