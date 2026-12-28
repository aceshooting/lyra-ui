import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import {
  abbreviatedRouteFindings,
  componentDirectoryNames,
} from '../packages/lyra-ui/scripts/check-doc-specifiers.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const preview = readFileSync(join(root, '.storybook/preview.js'), 'utf8');
const manager = readFileSync(join(root, '.storybook/manager.js'), 'utf8');
const main = readFileSync(join(root, '.storybook/main.js'), 'utf8');
const landing = readFileSync(join(root, '.storybook/landing.css'), 'utf8');
const introduction = readFileSync(join(root, '.storybook/Introduction.mdx'), 'utf8');
const accessibilityDocs = readFileSync(join(root, 'docs/accessibility.md'), 'utf8');
const themingGuide = readFileSync(join(root, '.storybook/Theming.mdx'), 'utf8');
const gettingStartedGuide = readFileSync(join(root, '.storybook/GettingStarted.mdx'), 'utf8');
const migratingGuide = readFileSync(join(root, '.storybook/Migrating.mdx'), 'utf8');
const localizationGuide = readFileSync(join(root, '.storybook/LocalizationAndRtl.mdx'), 'utf8');
const shadcnStories = readFileSync(join(root, '.storybook/ShadcnLook.stories.js'), 'utf8');
const storyThemeSource = readFileSync(join(root, '.storybook/story-theme.js'), 'utf8');
const docsContainerSource = readFileSync(join(root, '.storybook/docs-container.js'), 'utf8');

const [
  { LYRA_STORYBOOK_THEMES, normalizeStoryThemeName },
  { publicStorybookManifest },
  { FAMILY_LABELS, createGroupedStoryIndexer, groupedStoryTitle },
  { transformStoryTitle },
  { normalizeStoryPresentation, STORY_PRESENTATION_DEFAULTS },
] = await Promise.all([
  import('../.storybook/story-theme.js'),
  import('../.storybook/storybook-manifest.js'),
  import('../.storybook/story-indexer.js'),
  import('../.storybook/story-title-plugin.js'),
  import('../.storybook/theme-contract.js'),
]);

for (const required of [
  'globalTypes: {',
  'theme: {',
  'initialGlobals: STORY_PRESENTATION_DEFAULTS',
  `title: 'Theme'`,
  'dynamicTitle: true',
  `{ value: 'light', title: 'Light' }`,
  `{ value: 'dark', title: 'Dark' }`,
  `import '../packages/lyra-ui/src/theme.css';`,
  `import '../packages/lyra-ui/src/all.js';`,
  `import { setLyraStyle } from '../packages/lyra-ui/src/theme/theme.js';`,
  `import { normalizeStoryPresentation, STORY_PRESENTATION_DEFAULTS } from './theme-contract.js';`,
  'normalizeStoryPresentation(globals)',
  'surface,',
  "density: 'comfortable',",
  'mode: theme,',
  'accent,',
  'setLyraStyle({',
  'bootstrapLyraPresentationFromUrl();',
  'decorators: [withLyraTheme]',
  'container: LyraDocsContainer',
]) {
  if (!preview.includes(required)) {
    throw new Error(`Storybook theme configuration is missing ${required}`);
  }
}

assert.deepEqual(STORY_PRESENTATION_DEFAULTS, {
  theme: 'dark', look: 'shadcn', surface: 'glass', accent: 'emerald', direction: 'ltr',
});
assert.deepEqual(normalizeStoryPresentation({}), STORY_PRESENTATION_DEFAULTS);
assert.deepEqual(normalizeStoryPresentation({ look: 'lyra', surface: 'solid', accent: 'none' }), {
  ...STORY_PRESENTATION_DEFAULTS, look: 'lyra', surface: 'solid', accent: null,
});

if (preview.includes('backgrounds:')) {
  throw new Error('Storybook must use the semantic theme toolbar instead of a canvas-only background switch');
}
for (const unsupported of [
  'high-contrast',
  'density: {',
  'lyraDensity',
  '--lr-docs-density-gap',
  `setLyraTheme`,
  `themes/shadcn.css`,
]) {
  if (preview.includes(unsupported)) {
    throw new Error(`Storybook preview advertises unsupported presentation state: ${unsupported}`);
  }
}
if (landing.includes('data-lr-theme')) {
  throw new Error('Storybook landing styles must follow the canonical data-lr-mode marker');
}
for (const required of [
  `@aceshooting/lyra-ui/components/lr-page.js`,
  `@aceshooting/lyra-ui/ssr.js`,
  `@aceshooting/lyra-ui/hydration.js`,
  `@aceshooting/lyra-ui/ssr/all.js`,
  `@aceshooting/lyra-ui/looks/<name>.css`,
  `@aceshooting/lyra-ui/accents.css`,
]) {
  if (!gettingStartedGuide.includes(required)) {
    throw new Error(`Getting Started guide is missing current package guidance ${required}`);
  }
}
for (const [name, source] of [
  ['Getting Started', gettingStartedGuide],
  ['Migrating', migratingGuide],
  ['Localization and RTL', localizationGuide],
]) {
  for (const unsupported of [
    'setLyraTheme',
    'theme/presets',
    'themes/shadcn.css',
    'ssr-loader.js',
    'components/<family>/<dir>/<file>.js',
    'components/forms/locale-picker/locale-picker.js',
  ]) {
    if (source.includes(unsupported)) {
      throw new Error(`${name} guide documents retired package route ${unsupported}`);
    }
  }
}
{
  const lyraPackageDir = join(root, 'packages/lyra-ui');
  const lyraExports = JSON.parse(readFileSync(join(lyraPackageDir, 'package.json'), 'utf8')).exports;
  const routeFindings = abbreviatedRouteFindings(
    [
      ['.storybook/GettingStarted.mdx', gettingStartedGuide],
      ['.storybook/Migrating.mdx', migratingGuide],
      ['.storybook/LocalizationAndRtl.mdx', localizationGuide],
      ['.storybook/Theming.mdx', themingGuide],
    ],
    lyraExports,
    componentDirectoryNames(lyraPackageDir),
  );
  if (routeFindings.length > 0) {
    throw new Error(`Storybook guides name unexported module routes:\n  ${routeFindings.join('\n  ')}`);
  }
}
for (const required of [
  `import { styleScope } from './style-scope.js';`,
  "${styleScope({ look: 'shadcn', accent: gemstone.fill })}",
  'data-lr-look=${look}',
  'data-lr-mode=${mode}',
  "sideBySide('shadcn/ui', 'shadcn')",
  "sideBySide('Lyra', 'lyra')",
  "globals: { look: 'shadcn' }",
]) {
  if (!shadcnStories.includes(required)) {
    throw new Error(`Shadcn stories are missing scoped style behavior ${required}`);
  }
}
for (const unsupported of [
  // Whole-page style calls would persist a story's choices beyond its own panel.
  'setLyraStyle',
  'setLyraTheme',
  'themes/shadcn.css',
  'data-lr-theme=',
]) {
  if (shadcnStories.includes(unsupported)) {
    throw new Error(`Shadcn stories use retired or whole-page styling API ${unsupported}`);
  }
}
if (docsContainerSource.includes('setLyraTheme') || docsContainerSource.includes('dataset.lrTheme')) {
  throw new Error('Storybook docs container must use the canonical style API and data-lr-mode marker');
}
if (
  !docsContainerSource.includes("import { setLyraStyle } from '../packages/lyra-ui/src/theme/theme.js';") ||
  !docsContainerSource.includes('dataset.lrMode') ||
  !docsContainerSource.includes('setLyraStyle({ mode: themeName })') ||
  docsContainerSource.includes('accent: null')
) {
  throw new Error('Storybook docs container must synchronize the docs theme through canonical style state');
}
for (const required of [
  `import { getLyraStyle, resetLyraStyle, setLyraStyle } from '@aceshooting/lyra-ui/theme.js';`,
  "setLyraStyle({ mode: 'system' })",
  "look: 'shadcn'",
  "surface: 'glass'",
  "density: 'compact'",
  'getLyraStyle()',
  'resetLyraStyle(',
  `@aceshooting/lyra-ui/looks/shadcn.css`,
]) {
  if (!themingGuide.includes(required)) {
    throw new Error(`Theming guide is missing canonical style usage ${required}`);
  }
}
for (const unsupported of [
  'setLyraTheme',
  'getLyraTheme',
  'applyLyraThemePreset',
  'defineLyraThemePreset',
  'theme/presets',
  'themes/shadcn.css',
  'lr-theme-change',
  'lr-theme-preset-change',
]) {
  if (themingGuide.includes(unsupported)) {
    throw new Error(`Theming guide documents retired styling API ${unsupported}`);
  }
}
if (preview.includes(`import '../packages/lyra-ui/src/lyra.js';`)) {
  throw new Error('Storybook must import all.js because the package root is registration-free');
}
if (preview.includes(`from './story-theme.js'`)) {
  throw new Error('Storybook manager colors must not enter the component-preview bundle');
}
if (/toolbar[^\n]*(?:high-contrast|compact)/i.test(introduction)) {
  throw new Error('Storybook introduction claims toolbar modes that the preview does not provide');
}
if (/ships a `high-contrast` theme|high-contrast-theme rendering/i.test(accessibilityDocs)) {
  throw new Error('Accessibility docs advertise the removed Storybook-only high-contrast theme');
}
// The rule is that no Lyra colour VALUE is copied into Storybook -- not that Lyra token names may
// not be referenced. `COLOR_PROPERTIES` maps a semantic name to a `--lr-theme-*` custom property and
// `storyColor()` resolves it with getComputedStyle against the live production theme, which is
// exactly the intended mechanism; an earlier substring ban on `'--lr-theme-` rejected it. The hex
// literals that remain in this file belong to `LYRA_STORYBOOK_THEMES`, the Storybook manager/React
// chrome theme, whose theming API takes literal colours and which styles Storybook's own UI rather
// than any lr-* component.
if (storyThemeSource.includes('LYRA_THEME_TOKENS')) {
  throw new Error('Storybook preview colors must come from the complete production theme.css, not a copied palette');
}
if (storyThemeSource.includes('storyColor') || docsContainerSource.includes(`from './story-theme.js'`)) {
  throw new Error('Manager-only Storybook colors must not be imported by preview/docs code');
}
if (storyThemeSource.includes(`'--lr-theme-`) && !storyThemeSource.includes('getComputedStyle')) {
  throw new Error('Storybook must resolve --lr-theme-* values from the live theme, not restate them');
}

for (const required of [
  `addons.register('lyra-theme-sync'`,
  'api.setOptions({ theme:',
]) {
  if (!manager.includes(required)) {
    throw new Error(`Storybook manager theme synchronization is missing ${required}`);
  }
}

if (!main.includes('createGroupedStoryIndexer')) {
  throw new Error('Storybook must group story index entries by source family');
}

for (const selector of [`:root[data-lr-mode='light']`, `:root[data-lr-mode='dark']`]) {
  if (!landing.includes(selector)) {
    throw new Error(`Storybook landing page is missing ${selector}`);
  }
}

assert.equal(normalizeStoryThemeName('light'), 'light');
assert.equal(normalizeStoryThemeName('dark'), 'dark');
assert.equal(normalizeStoryThemeName('high-contrast'), 'dark');
assert.equal(normalizeStoryThemeName('unknown'), 'dark');
assert.equal(LYRA_STORYBOOK_THEMES.dark.base, 'dark');
assert.equal(LYRA_STORYBOOK_THEMES.light.base, 'light');
assert.deepEqual(Object.keys(LYRA_STORYBOOK_THEMES).sort(), ['dark', 'light']);

const sampleManifest = {
  modules: [{
    declarations: [{
      members: [
        { name: 'value', privacy: 'public' },
        { name: '_value', privacy: 'private' },
        { name: 'effectiveLocale', privacy: 'protected' },
        { name: 'labels' },
      ],
    }],
  }],
};
const filteredManifest = publicStorybookManifest(sampleManifest);
assert.deepEqual(
  filteredManifest.modules[0].declarations[0].members.map(({ name }) => name),
  ['value', 'labels'],
);
assert.equal(sampleManifest.modules[0].declarations[0].members.length, 4);

assert.equal(
  groupedStoryTitle('/repo/src/components/forms/checkbox/checkbox.stories.ts', 'Checkbox'),
  'Forms/Checkbox',
);
assert.equal(
  groupedStoryTitle('/repo/src/components/charts/chart/bar-chart.stories.ts', 'Charts/Bar'),
  'Charts/Bar',
);
assert.equal(
  groupedStoryTitle('/repo/.storybook/Introduction.mdx', 'Introduction'),
  'Introduction',
);
assert.equal(Object.keys(FAMILY_LABELS).length, 11);

const groupedIndexer = createGroupedStoryIndexer({
  test: /\.stories\.ts$/,
  async createIndex() {
    return [{ type: 'story', exportName: 'Default', title: 'Checkbox' }];
  },
});
const [groupedInput] = await groupedIndexer.createIndex(
  '/repo/src/components/forms/checkbox/checkbox.stories.ts',
  { makeTitle: (title) => title },
);
assert.equal(groupedInput.title, 'Forms/Checkbox');
assert.equal(groupedInput.metaId, 'checkbox');

const transformedStory = transformStoryTitle(
  `const meta = {\n  title: 'Checkbox',\n  component: 'lr-checkbox',\n};\nexport default meta;`,
  '/repo/src/components/forms/checkbox/checkbox.stories.ts',
);
assert.match(transformedStory, /title: 'Forms\/Checkbox',\n  id: 'checkbox',/);
assert.equal(
  transformStoryTitle(
    `const meta = {\n  title: 'Charts/LiteChart',\n};`,
    '/repo/src/components/charts/chart/lite-chart.stories.ts',
  ),
  `const meta = {\n  title: 'Charts/LiteChart',\n};`,
);

function storyFiles(directory, suffix) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...storyFiles(path, suffix));
    else if (entry.name.endsWith(suffix)) files.push(path);
  }
  return files;
}

const rawColor = /#[0-9a-f]{3,8}\b|rgba?\(/gi;
const ignoredDemoIds = new Set(['#950', '#1999']);
// `&#10003;` (a check mark) is a numeric character reference, not a colour -- but `#10003` matches
// the hex-colour shape exactly, so the scan has to drop the references before it looks for colours.
// Left in, they land in the same bucket as a hand-picked hex and the only escape is to keep
// extending `ignoredDemoIds`, which would erode the rule this check exists to enforce.
const numericCharacterReference = /&#x?[0-9a-f]+;/gi;

function rawStoryColors(source) {
  const scannable = source.replace(numericCharacterReference, '');
  return [...scannable.matchAll(rawColor)].map((match) => match[0]).filter((match) => !ignoredDemoIds.has(match));
}

assert.deepEqual(rawStoryColors('<span aria-hidden="true">&#10003;</span>'), []);
assert.deepEqual(rawStoryColors('&#9888; &#8230; &#x2713;'), []);
assert.deepEqual(rawStoryColors('color: #3366ff'), ['#3366ff']);
assert.deepEqual(rawStoryColors('background: rgba(0, 0, 0, 0.5)'), ['rgba(']);
assert.deepEqual(rawStoryColors('PR #950 and #1999'), []);
// A reference and a real colour in the same file: dropping references must not swallow the colour.
assert.deepEqual(rawStoryColors('&#10003; then color: #abc'), ['#abc']);

// A component's CSF entry can also import renderers from the package's Storybook directory.
const stories = [
  ...storyFiles(join(root, 'packages/lyra-ui/src/components'), '.stories.ts'),
  ...storyFiles(join(root, 'packages/lyra-ui/.storybook'), '.ts'),
];
const managerThemeImports = [];
const offenders = [];
for (const path of stories) {
  const source = readFileSync(path, 'utf8');
  if (source.includes('.storybook/story-theme.js')) managerThemeImports.push(path);
  const colors = rawStoryColors(source);
  if (colors.length) offenders.push({ path, colors });
}
if (managerThemeImports.length) {
  throw new Error(
    `Story files must import production token helpers, not manager chrome:\n${managerThemeImports.join('\n')}`,
  );
}
// Every offender at once. Throwing on the first file hid the rest behind an edit-and-rerun loop,
// which is how a single CI run can only ever reveal one of them.
if (offenders.length) {
  throw new Error(
    `raw story colors (use a design token, or the shipped palette data, instead):\n${offenders
      .map((entry) => `  ${entry.path}: ${entry.colors.join(', ')}`)
      .join('\n')}`,
  );
}

console.log(`Storybook theme configuration is valid; checked ${stories.length} story files.`);
