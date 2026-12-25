import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// The authoritative registration inventory, so the packed contract fixture below asserts against
// the same source `src/all.ts` and `src/ssr/all.ts` are generated from rather than a hand-kept list
// that would rot on the next `pnpm create:component`.
const componentInventory = JSON.parse(
  await readFile(new URL('../packages/lyra-ui/scripts/fixtures/component-inventory.json', import.meta.url), 'utf8'),
);
const rootIncludedTags = componentInventory.components
  .filter((component) => component.rootIncluded)
  .map((component) => component.tag)
  .sort();
const optionalPeerFamilyTags = componentInventory.components
  .filter((component) => !component.rootIncluded)
  .map((component) => component.tag)
  .sort();

// A direct Node import and a production tree-shaken import must agree: the package root defines no
// tags. Imperative helpers register the exact elements they need only when the helper is invoked.
const rootHelperRegisteredTags = [];

export async function writeImportContracts(fixtureDir, withOptionalPeers) {
  await writeFile(
    join(fixtureDir, 'src', 'node-imports.mjs'),
    `if (typeof document !== 'undefined') {
  throw new Error('plain Node unexpectedly exposes a document before the package import');
}
const root = await import('@aceshooting/lyra-ui');
const ssr = await import('@aceshooting/lyra-ui/ssr.js');
const hydration = await import('@aceshooting/lyra-ui/hydration.js');
let retiredSsrRouteError;
try {
  // Keep this retired-route probe computed so check-script-paths continues treating it as a
  // runtime-negative assertion instead of a consumer dependency on an unexported subpath.
  const retiredSsrSpecifier = ['@aceshooting/lyra-ui', 'ssr-loader.js'].join('/');
  await import(retiredSsrSpecifier);
} catch (error) {
  retiredSsrRouteError = error;
}
// The optional-peer loaders are internal; the specifiers stay computed for the same reason.
const internalLoaderErrors = await Promise.all([
  'charts/chart/chart-core-loader.js',
  'charts/chart/chart-feature-loader.js',
  'conversation/code-block/code-loader.js',
  'conversation/markdown/markdown-loader.js',
  'media/map/map-loader.js',
  'retrieval/graph/graph-loader.js',
  'viewers/pptx-viewer/pptx-loader.js',
].map(async (path) => {
  try {
    await import(['@aceshooting/lyra-ui', 'components', path].join('/'));
    return { path, code: undefined };
  } catch (error) {
    return { path, code: error?.code };
  }
}));
const granularClass = await import('@aceshooting/lyra-ui/components/overlays/empty/empty.class.js');
const emptyRegistration = await import('@aceshooting/lyra-ui/components/lr-empty.js');
const { preloadCharts } = await import('@aceshooting/lyra-ui/components/charts/chart/chart-preload.js');
const { preloadMarkdown } = await import('@aceshooting/lyra-ui/components/lr-markdown.js');
await import('@aceshooting/lyra-ui/components/lr-chart.js');
await import('@aceshooting/lyra-ui/components/lr-code-block.js');
await import('@aceshooting/lyra-ui/components/lr-graph.js');
await import('@aceshooting/lyra-ui/components/lr-map.js');
// The curated './utilities/*' subpath, not './internal/*': 'internal/' is deliberately absent
// from the package's "exports" map (only 'utilities/' is semver-covered), so importing it here
// would assert a contract the package does not offer -- and Node fails it with
// ERR_PACKAGE_PATH_NOT_EXPORTED.
const { typeIntoControl, chooseRadio, setChecked, runLyraThemeBootstrap } = await import('@aceshooting/lyra-ui/testing');
if ([typeIntoControl, chooseRadio, setChecked].some(driver => typeof driver !== 'function')) {
  throw new Error('Public testing entry must expose the text, radio and checkbox drivers');
}
const firstPaint = runLyraThemeBootstrap({ stored: '{"version":2,"mode":"system","look":"material"}', systemDark: true });
if (firstPaint['data-lr-look'] !== 'material' || firstPaint['data-theme'] !== 'dark') {
  throw new Error('The packed testing helper did not apply the saved bootstrap profile in Node');
}
const { styleMap } = await import('@aceshooting/lyra-ui/utilities/style-map.js');
const { adoptStyles } = await import('@aceshooting/lyra-ui/utilities/adopted-styles.js');
if (typeof styleMap !== 'function' || typeof adoptStyles !== 'function') {
  throw new Error('Public style utility imports must expose the directive and stylesheet helper');
}
const prefix = await import('@aceshooting/lyra-ui/utilities/prefix.js');

if ('LyraEmpty' in root || typeof granularClass.LyraEmpty !== 'function') {
  throw new Error('the root exposed a retired constructor or the canonical class import failed');
}
if (
  prefix.tag('empty') !== 'lr-empty' ||
  emptyRegistration.LyraEmpty !== granularClass.LyraEmpty ||
  customElements.get('lr-empty') !== granularClass.LyraEmpty
) {
  throw new Error('canonical registration, class, and prefix imports did not expose the expected contract');
}
if (typeof document !== 'undefined') {
  throw new Error('the package imports created a browser document in plain Node');
}
if (
  typeof ssr.LyraSsrFallbackRenderer !== 'function' ||
  typeof ssr.lyraSsrElementRenderers !== 'function' ||
  typeof ssr.getLyraSsrMode !== 'function' ||
  typeof ssr.diagnoseLyraHydration !== 'function' ||
  ssr.LYRA_SSR_SUPPORT_MATRIX.imports.root !== 'server-safe' ||
  ssr.getLyraSsrMode('lr-page') !== 'render-and-hydrate' ||
  typeof hydration !== 'object'
) {
  throw new Error('the explicit SSR diagnostics and browser hydration entries did not expose their contracts');
}
if (retiredSsrRouteError?.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
  throw new Error('the deprecated SSR loader route remained importable from the packed package');
}
for (const { path, code } of internalLoaderErrors) {
  if (code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
    throw new Error('the internal loader remained importable from the packed package: ' + path);
  }
}
if (
  typeof preloadCharts !== 'function' || typeof preloadMarkdown !== 'function' ||
  root.preloadCharts !== preloadCharts || root.preloadMarkdown !== preloadMarkdown
) {
  throw new Error('the documented preload helpers must stay importable from the root and their granular entries');
}
if ((await ssr.diagnoseLyraHydration()).length !== 0) {
  throw new Error('SSR diagnostics should be an empty result without browser globals');
}
console.log('Node ESM package imports passed.');
`,
  );
  // The 8.0.0 registration split's whole contract, asserted in ONE fresh module registry so the
  // three stages are ordered rather than independently true: the root must not register the
  // library, a granular entry must register exactly one tag, and `all.js` must register the whole
  // root-included set and nothing from an optional-peer family. Split across processes each stage
  // would still pass with the other two broken. Registered-tag counts come from the same inventory
  // `src/all.ts` is generated from, so a new component is covered the day it is scaffolded.
  await writeFile(
    join(fixtureDir, 'src', 'node-registration-contract.mjs'),
    `const ROOT_EXPECTED_TAGS = ${JSON.stringify(rootHelperRegisteredTags)};
const ROOT_INCLUDED_TAGS = ${JSON.stringify(rootIncludedTags)};
const OPTIONAL_PEER_TAGS = ${JSON.stringify(optionalPeerFamilyTags)};
const EVERY_TAG = [...ROOT_INCLUDED_TAGS, ...OPTIONAL_PEER_TAGS];
const definedAmong = (tags) => tags.filter((tag) => customElements.get(tag) !== undefined);

// 1. The root entry carries the curated helper/type surface without component constructors or registrations.
const root = await import('@aceshooting/lyra-ui');
if ('LyraEmpty' in root || typeof root.LyraElement !== 'function') {
  throw new Error('the package root exposed a component constructor or lost the LyraElement utility');
}
const afterRoot = definedAmong(EVERY_TAG).join(',');
if (afterRoot !== ROOT_EXPECTED_TAGS.join(',')) {
  throw new Error(
    'importing the package root registered an unexpected component set.\\n' +
      '  expected: ' + (ROOT_EXPECTED_TAGS.join(',') || '(none)') + '\\n' +
      '  actual: ' + (afterRoot || '(none)'),
  );
}

// 2. The canonical tag-shaped registration entry registers exactly its tag and the nested class module.
const emptyClass = await import('@aceshooting/lyra-ui/components/overlays/empty/empty.class.js');
const emptyRegistration = await import('@aceshooting/lyra-ui/components/lr-empty.js');
if (customElements.get('lr-empty') !== emptyClass.LyraEmpty || emptyRegistration.LyraEmpty !== emptyClass.LyraEmpty) {
  throw new Error('the canonical registration and class routes did not preserve constructor identity');
}
const afterGranular = definedAmong(EVERY_TAG).join(',');
const expectedAfterGranular = [...ROOT_EXPECTED_TAGS, 'lr-empty'].sort().join(',');
if (afterGranular !== expectedAfterGranular) {
  throw new Error(
    'a granular registration entry registered more than its own tag.\\n' +
      '  expected: ' + expectedAfterGranular + '\\n' +
      '  actual:   ' + afterGranular,
  );
}

const dateTimeRegistration = await import('@aceshooting/lyra-ui/components/lr-date-time-input.js');
if (customElements.get('lr-date-time-input') !== dateTimeRegistration.LyraDateTimeInput ||
    !customElements.get('lr-date-input') || !customElements.get('lr-time-input')) {
  throw new Error('the granular date-time entry did not register the composed field and its editors');
}

// 3. all.js is the compatibility path: every root-included tag, and no optional-peer family.
await import('@aceshooting/lyra-ui/all.js');
const unregistered = ROOT_INCLUDED_TAGS.filter((tag) => customElements.get(tag) === undefined);
if (unregistered.length > 0) {
  throw new Error(
    'all.js left ' + unregistered.length + ' of ' + ROOT_INCLUDED_TAGS.length +
      ' root-included tag(s) unregistered: ' + unregistered.slice(0, 10).join(','),
  );
}
const leaked = definedAmong(OPTIONAL_PEER_TAGS);
if (leaked.length > 0) {
  throw new Error('all.js registered optional-peer-family tag(s): ' + leaked.join(','));
}
console.log(
  'Registration-split contract passed (root registers no tags; all.js registers ' +
    ROOT_INCLUDED_TAGS.length + ').',
);
`,
  );

  await writeFile(
    join(fixtureDir, 'src', 'node-localization-import.mjs'),
    `const localization = await import('@aceshooting/lyra-ui/localization.js');
if (typeof document !== 'undefined') {
  throw new Error('plain Node unexpectedly exposes a document before the localization import');
}
if (
  typeof localization.registerLyraLocale !== 'function' ||
  typeof localization.setLyraLocale !== 'function' ||
  typeof localization.resolveLyraString !== 'function' ||
  typeof localization.bridgeLyraLocale !== 'function' ||
  typeof localization.subscribeLyraLocale !== 'function' ||
  typeof localization.resolveLyraScopedString !== 'function' ||
  'LyraElement' in localization
) {
  throw new Error('the side-effect-free localization entry exposed the wrong surface');
}
localization.registerLyraLocale('packed-consumer', { close: 'Close packed consumer' });
if (!localization.getRegisteredLyraLocales().includes('packed-consumer')) {
  throw new Error('the public localization registry did not retain a registered locale');
}
console.log('Side-effect-free localization import passed.');
`,
  );

  await writeFile(
    join(fixtureDir, 'src', 'node-autoloader-import.mjs'),
    `const hadDocument = typeof document !== 'undefined';
const hadRegistry = typeof customElements !== 'undefined';
const autoloader = await import('@aceshooting/lyra-ui/autoloader.js');
const defined = await import('@aceshooting/lyra-ui/utilities/defined.js');
if (hadDocument || hadRegistry || typeof document !== 'undefined' || typeof customElements !== 'undefined') {
  throw new Error('the side-effect-free autoloader entries created browser globals in plain Node');
}
if (
  typeof autoloader.discover !== 'function' ||
  typeof autoloader.start !== 'function' ||
  typeof autoloader.stop !== 'function' ||
  typeof defined.allDefined !== 'function'
) {
  throw new Error('the packed autoloader entries did not expose their public functions');
}
if ((await autoloader.discover()).length !== 0 || (await autoloader.start()).length !== 0) {
  throw new Error('browser-guarded autoloader functions must resolve inertly in plain Node');
}
autoloader.stop();
await defined.allDefined();
console.log('Server-safe autoloader package imports passed.');
`,
  );

  await writeFile(
    join(fixtureDir, 'src', 'node-gemstones-data-import.mjs'),
    `const palette = await import('@aceshooting/lyra-ui/theme/gemstones-data.js');
if (typeof document !== 'undefined') {
  throw new Error('plain Node unexpectedly exposes a document before the palette import');
}
if (palette.DEFAULT_GEMSTONE !== 'emerald' || palette.GEMSTONE_KEYS.length !== 9) {
  throw new Error('the Lit-free gemstone data entry did not expose the expected palette');
}
console.log('Lit-free gemstone data import passed.');
`,
  );

  await writeFile(
    join(fixtureDir, 'src', 'typecheck.ts'),
    `import {
  defineElement,
  tag,
} from '@aceshooting/lyra-ui';
${withOptionalPeers ? `import { flagUrls } from '@aceshooting/lyra-flags/compact';
import { createFlagUrlResolver } from '@aceshooting/lyra-flags/compact/bulk';
import { registerLyraFlagCompactBulkPeer } from '@aceshooting/lyra-ui/components/media/flag/flag-peer-bulk-compact.js';
const urls: Promise<Record<string, string>> = flagUrls();
const selected: Promise<string | undefined> = createFlagUrlResolver()('es', { variant: 'detailed' });
void [urls, selected, registerLyraFlagCompactBulkPeer()];` : ''}
import { LyraEmpty } from '@aceshooting/lyra-ui/components/overlays/empty/empty.class.js';
import { LyraDialog } from '@aceshooting/lyra-ui/components/overlays/dialog/dialog.class.js';
import { LyraTable } from '@aceshooting/lyra-ui/components/data/table/table.class.js';
import { preloadCharts } from '@aceshooting/lyra-ui/components/charts/chart/chart-preload.js';
import { loadBoxPlotAndRegister, type ChartJsModule } from '@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js';
import type { MapLibreGeoJsonDiff, MapLibreSourceDataDiff } from '@aceshooting/lyra-ui/components/media/map/map.class.js';
import type { LyraMarkdown, LyraMarkedParser as ClassMarkedParser, MarkedExtension } from '@aceshooting/lyra-ui/components/conversation/markdown/markdown.class.js';
import { preloadMarkdown, type MarkdownDeps, type MarkedModule } from '@aceshooting/lyra-ui/components/lr-markdown.js';
const chartImporter: NonNullable<Parameters<typeof loadBoxPlotAndRegister>[0]> =
  async (): Promise<ChartJsModule | null> => null;
const markdownDeps: Promise<MarkdownDeps> = preloadMarkdown();
const markdownModule: Promise<MarkedModule | null | undefined> = markdownDeps.then(({ marked }) => marked);
declare const markdownParser: NonNullable<LyraMarkdown['marked']>;
const namedParser: ClassMarkedParser = markdownParser;
const parserExtension: MarkedExtension = {};
declare const automaticMapDiff: MapLibreGeoJsonDiff;
const sourceMapDiff: MapLibreSourceDataDiff = automaticMapDiff;
import { createShikiOnigurumaEngine } from '@aceshooting/lyra-ui/components/conversation/code-block/shiki-oniguruma.js';
import { setShikiCoreEngine, type ShikiRegexEngineFactory } from '@aceshooting/lyra-ui/components/lr-code-block-core.js';
const onigurumaFactory: ShikiRegexEngineFactory = createShikiOnigurumaEngine;
setShikiCoreEngine(onigurumaFactory);
setShikiCoreEngine('javascript');
// @ts-expect-error The former string preset requires an explicit factory import.
setShikiCoreEngine('oniguruma');
import { seriesPalette } from '@aceshooting/lyra-ui/components/charts/chart/chart.class.js';
import { createLyraThemeBootstrap } from '@aceshooting/lyra-ui/theme.js';
import {
  getRegisteredLyraLocales,
  registerLyraLocale,
  type LyraLocaleStrings,
  type LyraMessageKey,
} from '@aceshooting/lyra-ui/localization.js';
import {
  DEFAULT_GEMSTONE,
  GEMSTONE_KEYS,
  GEMSTONES,
} from '@aceshooting/lyra-ui/theme/gemstones-data.js';
import {
  LYRA_SSR_CLIENT_RENDER_TAGS,
  LYRA_SSR_RENDER_AND_HYDRATE_TAGS,
  LYRA_SSR_SUPPORT_MATRIX,
  LyraSsrFallbackRenderer,
  diagnoseLyraHydration,
  getLyraSsrMode,
  lyraSsrElementRenderers,
  type LyraHydrationDiagnostic,
  type LyraSsrMode,
} from '@aceshooting/lyra-ui/ssr.js';
import {
  AUTOLOADER_PENDING_ATTRIBUTE,
  discover,
  start,
  stop,
  type AutoloadableTagName,
  type AutoloaderErrorEventDetail,
  type AutoloaderEventDetail,
  type AutoloaderEventMap,
  type AutoloaderOptions,
  type AutoloaderTraversalErrorEventDetail,
} from '@aceshooting/lyra-ui/autoloader.js';
import { allDefined, type AllDefinedOptions } from '@aceshooting/lyra-ui/utilities/defined.js';
import type {
  FocusReturnTarget,
  LyraChartEventMap,
  LyraGlobalEventMap,
  LyraGraphEventMap,
  LyraMarkedParser,
  LyraMapEventMap,
  LyraSize,
  MarkdownHeadingItem,
  MessageFeedbackRating,
  MessageFeedbackValue,
  ShikiLanguageInput,
} from '@aceshooting/lyra-ui';
import type {
  LyraMarkedParser as GranularMarkedParser,
  MarkdownHeadingItem as GranularHeadingItem,
  ShikiLanguageInput as GranularLanguageInput,
} from '@aceshooting/lyra-ui/components/lr-markdown.js';
import type { LyraImageFit as LightboxImageFit } from '@aceshooting/lyra-ui/components/lr-lightbox.js';
import type { LyraImageFit as PanZoomImageFit } from '@aceshooting/lyra-ui/components/lr-pan-zoom.js';
import type { LyraImageFit as ImageViewerImageFit } from '@aceshooting/lyra-ui/components/lr-image-viewer.js';

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2)
    ? true
    : false;
type Assert<Value extends true> = Value;
type LightboxFitMatchesImageViewer = Assert<Equal<LightboxImageFit, ImageViewerImageFit>>;
type PanZoomFitMatchesImageViewer = Assert<Equal<PanZoomImageFit, ImageViewerImageFit>>;

const name: string = tag('empty');
const Empty = LyraEmpty;
const dialog = new LyraDialog();
const returnFocusTo: FocusReturnTarget = () => document.getElementById('opener');
dialog.returnFocusTo = returnFocusTo;
void dialog.show({ returnFocusTo });
const table = new LyraTable();
const events: [LyraChartEventMap, LyraGraphEventMap, LyraMapEventMap] | undefined = undefined;
const conversationTypes: [
  LyraMarkedParser,
  LyraSize,
  MarkdownHeadingItem,
  MessageFeedbackRating,
  MessageFeedbackValue,
  ShikiLanguageInput,
  GranularMarkedParser,
  GranularHeadingItem,
  GranularLanguageInput,
] | undefined = undefined;
const localeStrings: LyraLocaleStrings = { close: 'Close' };
const localeKey: LyraMessageKey = 'close';
const mediaFit: ImageViewerImageFit = 'contain';
const lightboxFit: LightboxImageFit = mediaFit;
const panZoomFit: PanZoomImageFit = lightboxFit;
// @ts-expect-error The packed image-fit type exposes only the supported fit modes.
const unsupportedMediaFit: PanZoomImageFit = 'cover';
declare const sharedMediaFitContract: [LightboxFitMatchesImageViewer, PanZoomFitMatchesImageViewer];
registerLyraLocale('packed-typecheck', localeStrings);
defineElement('consumer-empty', Empty);
void conversationTypes;

class PackedLitElementRenderer {
  static matchesClass(
    _constructor: CustomElementConstructor,
    _tagName: string,
    _attributes: Map<string, string>,
  ): boolean {
    return true;
  }

  constructor(_tagName: string) {}
}

const ssrRenderers = lyraSsrElementRenderers(PackedLitElementRenderer);
const fallbackRenderer: typeof LyraSsrFallbackRenderer = ssrRenderers[0];
const ssrMode: LyraSsrMode | undefined = getLyraSsrMode('lr-page');
const hydrationDiagnostics: Promise<readonly LyraHydrationDiagnostic[]> = diagnoseLyraHydration();
const ssrImports: 'server-safe' = LYRA_SSR_SUPPORT_MATRIX.imports.root;
const ssrHydratedTag: string | undefined = LYRA_SSR_RENDER_AND_HYDRATE_TAGS[0];
const ssrFallbackTag: string | undefined = LYRA_SSR_CLIENT_RENDER_TAGS[0];
const autoloaderOptions: AutoloaderOptions = {
  optionalPeers: ['dompurify'],
  events: true,
  maxElements: 10_000,
  maxRoots: 2_000,
  maxDepth: 256,
  maxWork: 100_000,
  maxConcurrency: 16,
};
const autoloadedTags: Promise<readonly AutoloadableTagName[]> = discover(document, autoloaderOptions);
const autoloaderStarted: Promise<readonly AutoloadableTagName[]> = start(document);
const allDefinedOptions: AllDefinedOptions = {
  maxElements: 10_000,
  maxRoots: 2_000,
  maxDepth: 256,
  maxWork: 100_000,
  maxPasses: 100,
};
const allDefinitions: Promise<void> = allDefined(document, allDefinedOptions);
const autoloaderDetail: AutoloaderEventDetail = { tag: 'lr-button', optionalPeers: [] };
const autoloaderErrorDetail: AutoloaderErrorEventDetail = {
  ...autoloaderDetail,
  error: new Error('packed type fixture'),
};
const autoloaderErrorEvent: AutoloaderEventMap['lr-autoload-error'] = new CustomEvent(
  'lr-autoload-error',
  { detail: autoloaderErrorDetail },
);
const traversalErrorDetail: AutoloaderTraversalErrorEventDetail = {
  limit: 'maxElements',
  maximum: 10_000,
  error: new Error('packed traversal fixture'),
};
const traversalErrorEvent: LyraGlobalEventMap['lr-autoload-traversal-error'] = new CustomEvent(
  'lr-autoload-traversal-error',
  { detail: traversalErrorDetail },
);
document.addEventListener('lr-autoload-traversal-error', (event) => {
  const maximum: number = event.detail.maximum;
  void maximum;
});
const autoloaderMarker: string = AUTOLOADER_PENDING_ATTRIBUTE;
stop();
void [
  name,
  dialog,
  table,
  events,
  preloadCharts,
  chartImporter,
  markdownModule,
  namedParser,
  parserExtension,
  sourceMapDiff,
  seriesPalette,
  createLyraThemeBootstrap,
  getRegisteredLyraLocales,
  localeKey,
  mediaFit,
  lightboxFit,
  panZoomFit,
  unsupportedMediaFit,
  sharedMediaFitContract,
  DEFAULT_GEMSTONE,
  GEMSTONE_KEYS,
  GEMSTONES,
  fallbackRenderer,
  ssrMode,
  hydrationDiagnostics,
  ssrImports,
  ssrHydratedTag,
  ssrFallbackTag,
  autoloadedTags,
  autoloaderStarted,
  allDefinitions,
  allDefinedOptions,
  autoloaderDetail,
  autoloaderErrorDetail,
  autoloaderErrorEvent,
  traversalErrorDetail,
  traversalErrorEvent,
  autoloaderMarker,
];
`,
  );
  await copyFile(
    new URL('./fixtures/packed-consumer-exact-options.ts', import.meta.url),
    join(fixtureDir, 'src', 'exact-options.ts'),
  );
  await writeFile(
    join(fixtureDir, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          lib: ['ES2022', 'DOM'],
          strict: true,
          exactOptionalPropertyTypes: true,
          skipLibCheck: false,
          noEmit: true,
        },
        include: ['src/typecheck.ts', 'src/exact-options.ts'],
      },
      null,
      2,
    )}\n`,
  );
}
