import { isMainModule } from './is-main-module.mjs';
import { checkPublishedCompatibilitySync } from './check-published-compatibility.mjs';
import { compatibilityKey } from './published-compatibility.mjs';
import { compareVersions, parseVersion } from './component-metadata.mjs';
import { wildcardCapture } from './lib/package-exports.mjs';
import { ssrComponentRegistration, ssrFamilyRegistration, VARIANT_ENTRIES } from './lib/ssr-component-registration.mjs';

// Replaces the broad component/AI wildcard package exports with the exact supported public
// routes. Component registration/class entries and stable lr-* aliases come from the authoritative
// component inventory; the small helper list contains only deliberately documented public modules.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareCodeUnits } from './lib/compare-code-units.mjs';
import { EMPTY_DECLARATION } from './declaration-entrypoints.mjs';

const defaultPackageDir = fileURLToPath(new URL('..', import.meta.url));

export const CURATED_COMPONENT_HELPER_MODULES = Object.freeze([
  'src/components/agent-tools/agent-status-presentation.ts',
  'src/components/agent-tools/approval-state.ts',
  'src/components/agent-tools/eval-result/eval-result-register.ts',
  'src/components/agent-tools/stack-trace/stack-trace-parse.ts',
  'src/components/agent-tools/tool-result-view/registry.ts',
  'src/components/agent-tools/trace-tree/span.ts',
  'src/components/charts/chart/chart-colors.ts',
  'src/components/charts/chart/chart-preload.ts',
  'src/components/conversation/agent-workspace/agent-workspace-core-register.ts',
  'src/components/conversation/agent-workspace/agent-workspace-register.ts',
  // Short-path alternative registration entry for `<lr-agent-workspace>` backed by Markdown Core;
  // defines the same `lr-agent-workspace` tag as `lr-agent-workspace.ts` rather than a second tag.
  'src/components/lr-agent-workspace-core.ts',
  'src/components/conversation/code-block/shiki-oniguruma.ts',
  'src/components/conversation/message-actions/toolbar-actions.ts',
  'src/components/conversation/prompt-input/prompt-input-register.ts',
  'src/components/conversation/widget-renderer/default-registry.ts',
  'src/components/conversation/widget-renderer/resolve.ts',
  'src/components/conversation/widget-renderer/registry.ts',
  // `flow-types.ts` is curated because the docs already PROMISE this exact
  // specifier. `llms/data.md` and the generated `llms/components/lr-flow-canvas.md` both show
  // `import { ... } from '@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js'`, and an
  // exports map blocks everything it does not list, so following the documented example was a hard
  // build error. (The types are also re-exported by `flow-canvas.class.js`, so this adds no new
  // surface -- only the route the docs already name.) Found by `check:doc-specifiers`.
  'src/components/data/condition-builder/condition-builder-register.ts',
  'src/components/data/flow-canvas/flow-types.ts',
  // The lean `<lr-icon-button>` registration entry. `./icon-button.js` eagerly imports `<lr-icon>`
  // so an `icon` attribute paints synchronously; a slot-only consumer then ships that icon code in
  // the entry chunk plus an unreachable dompurify chunk. This is their documented opt-out, so it
  // needs a real route -- an exports map blocks everything it does not list.
  'src/components/forms/country-picker/country-picker-register.ts',
  'src/components/forms/currency-picker/currency-picker-register.ts',
  'src/components/forms/icon-button/icon-button-register.ts',
  'src/components/forms/time-zone-picker/time-zone-picker-register.ts',
  'src/components/forms/unit-picker/unit-picker-register.ts',
  // The lean `<lr-filter-bar>` registration entry. `./filter-bar.js` eagerly imports every
  // composed control the bar could possibly render (select/combobox/checkbox-menu's
  // dropdown+dropdown-item/date-input/input/chip/chip-group/button/spinner) because `filters` is a
  // runtime value it cannot inspect ahead of time; a bar that only ever declares `'select'`/`'text'`
  // filters still pays for `<lr-combobox>` and `<lr-date-input>` through that entry (a measured
  // ~+69.5 kB gzip). This is their documented opt-out -- import it plus each composed control's own
  // registration entry for the filter `type`s actually declared (see this file's own header
  // comment) -- so it needs a real route, exactly like `icon-button-register.ts` above.
  'src/components/conversation/code-block/code-grammar-registry.ts',
  'src/components/layout/dashboard-grid/dashboard-grid-register.ts',
  'src/components/layout/filter-bar/filter-bar-register.ts',
  'src/components/media/attachment-chip/file-size.ts',
  'src/components/media/flag/flag-peer.ts',
  'src/components/media/flag/flag-peer-bulk.ts',
  'src/components/media/flag/flag-peer-bulk-standard.ts',
  'src/components/media/flag/flag-peer-bulk-compact.ts',
  'src/components/media/flag/language-map.ts',
  'src/components/media/map/map-empty-style.ts',
  'src/components/overlays/dialog/confirm.ts',
  'src/components/overlays/dialog/prompt.ts',
  'src/components/overlays/toast/toaster.ts',
  'src/components/utility/export-button/csv.ts',
  'src/components/utility/icon/icon-library.ts',
  // The opt-in Bootstrap Icons resolver preset (Shoelace's default vocabulary); same as below.
  'src/components/utility/icon/icon-library-bootstrap.ts',
  // The opt-in Font Awesome resolver preset; side-effect-free, so it is a route, not a registration.
  'src/components/utility/icon/icon-library-font-awesome.ts',
  // The opt-in Lucide Icons resolver preset; side-effect-free, so it is a route, not a registration.
  'src/components/utility/icon/icon-library-lucide.ts',
  'src/components/viewers/archive-viewer/archive-viewer-register.ts',
  'src/components/viewers/calendar-viewer/calendar-viewer-register.ts',
  'src/components/viewers/contact-viewer/contact-viewer-register.ts',
  'src/components/viewers/csv-viewer/csv-viewer-register.ts',
  'src/components/viewers/dataset-viewer/dataset-viewer-register.ts',
  // Opt-in `fenceRenderers` entry for `<lr-markdown>`; it loads the diagram viewer on first use, so
  // neither the Markdown nor the viewer entry may import it.
  'src/components/viewers/diagram-viewer/diagram-fence.ts',
  'src/components/viewers/document-viewer/document-viewer-kinds.ts',
  'src/components/viewers/document-viewer/registry.ts',
  'src/components/viewers/docx-viewer/docx-viewer-register.ts',
  'src/components/viewers/ebook-viewer/ebook-viewer-register.ts',
  'src/components/viewers/email-viewer/email-viewer-register.ts',
  'src/components/viewers/geojson-view/geojson-viewer-register.ts',
  'src/components/viewers/html-viewer/html-viewer-register.ts',
  'src/components/viewers/model-viewer/model-viewer-register.ts',
  'src/components/viewers/notebook-viewer/notebook-viewer-register.ts',
  'src/components/viewers/pdf-viewer/pdf-viewer-register.ts',
  'src/components/viewers/pptx-viewer/pptx-viewer-register.ts',
  'src/components/viewers/spreadsheet-viewer/spreadsheet-viewer-register.ts',
  'src/components/viewers/svg-viewer/svg-viewer-register.ts',
  'src/components/viewers/xml-viewer/xml-viewer-register.ts',
]);

// Deliberately internal despite matching the naming convention `findUnclassifiedHelperModules`
// derives from the file tree (see below). Each group states why it stays out of the curated list
// above instead of silently vanishing from consideration.
export const ACKNOWLEDGED_INTERNAL_HELPER_MODULES = Object.freeze([
  // The box-plot class re-exports the loader's public compatibility function; callers use the
  // existing class route, so a second granular helper route would be redundant.
  'src/components/charts/chart/box-plot-loader.ts',
  // Shared constructor check and import warning for the chart loaders; it installs nothing and has
  // no consumer API, so it stays internal.
  'src/components/charts/chart/chart-peer.ts',
  // The optional-peer loaders behind the charts, code, Markdown, map, graph and PPTX components.
  // Their functions import, validate and cache a peer for the component that owns it. Consumers
  // preload with `preloadCharts()` / `preloadMarkdown()` or import the peer package itself. The few
  // types here that a public property or function names are exported by the module that owns it.
  'src/components/charts/chart/chart-core-loader.ts',
  'src/components/charts/chart/chart-feature-loader.ts',
  'src/components/conversation/code-block/code-loader.ts',
  'src/components/conversation/markdown/markdown-loader.ts',
  'src/components/media/map/map-loader.ts',
  'src/components/retrieval/graph/graph-loader.ts',
  'src/components/viewers/pptx-viewer/pptx-loader.ts',

  // Private to their viewers since 39: the registration entries re-export only the structural types
  // of the peer, never the loader functions. An application imports the peer package itself.
  'src/components/viewers/calendar-viewer/calendar-loader.ts',
  'src/components/viewers/docx-viewer/docx-loader.ts',
  'src/components/viewers/email-viewer/email-loader.ts',
  'src/components/viewers/spreadsheet-viewer/spreadsheet-loader.ts',

  // Simple internal optional-peer loaders: a load()/get()/clear-cache() trio plus at most one
  // structural "Api" type, consumed only inside their own component file. Nothing re-exports them,
  // and no llms/ text promises a granular import path for them, so there is no public contract here.
  'src/components/conversation/markdown/katex-loader.ts',
  'src/components/forms/emoji-picker/emoji-data-loader.ts',
  'src/components/forms/rich-text-editor/prosemirror-loader.ts',
  // Private internal reactive controller managing async `localeLoader` requests, retry state, and
  // polite announcements for `<lr-locale-picker>`; it has no consumer API or public route.
  'src/components/forms/locale-picker/locale-loader-controller.ts',
  'src/components/media/qr-code/qr-code-loader.ts',
  // The optional 3D engine loader and its platform probe are test seams consumed only by the
  // model viewer's own class; the viewer's public contract is the element and its registration entry.
  'src/components/viewers/model-viewer/model-viewer-loader.ts',

  // On-demand runtime chunks of one component: lr-map imports its optional feature runtimes
  // (drawing, export, URL hash, owned resources, anchor, controls, feature state) through this
  // module on first use. Nothing re-exports it and its runtimes are private implementation, so
  // there is no public contract to route.
  'src/components/media/map/map-feature-loader.ts',
  // Private image/style loader leaf shared by the map class and owned-resource runtime.
  'src/components/media/map/map-resource-feature-loaders.ts',
  // Fetches the timeline thumbnails of `<lr-video>` for that class only; it loads no optional peer.
  'src/components/media/video/video-thumbnail-loader.ts',

  // These two carry a real adapter-shaped "Api" type surface (PdfJsApi/PdfDocumentApi/... and
  // EpubBook/EpubRendition/...) imported type-only by their viewer class. They are internal
  // deliberately: no doc promises the types and no public property names them. Making a module
  // public later is a minor; making it internal again is a major. If a consumer ever needs one of
  // these types, export it THEN, together with the docs that justify it.
  'src/components/viewers/pdf-viewer/pdf-loader.ts',
  'src/components/viewers/ebook-viewer/ebook-loader.ts',
]);

export const CURATED_UTILITY_MODULES = Object.freeze([
  'src/utilities/a11y.ts',
  'src/utilities/adopted-styles.ts',
  'src/utilities/anchor-target.ts',
  'src/utilities/animation-registry.ts',
  'src/utilities/announcer.ts',
  'src/utilities/catalog.ts',
  'src/utilities/css-length.ts',
  'src/utilities/data-preparation.ts',
  'src/utilities/data-spatial.ts',
  'src/utilities/deprecated-aliases.ts',
  'src/utilities/defined.ts',
  'src/utilities/download.ts',
  'src/utilities/element-from-point.ts',
  'src/utilities/event-target.ts',
  'src/utilities/follow-tail.ts',
  'src/utilities/form-associated.ts',
  'src/utilities/form-summary.ts',
  'src/utilities/form.ts',
  'src/utilities/format.ts',
  'src/utilities/group-by-recency.ts',
  'src/utilities/icons.ts',
  'src/utilities/index.ts',
  'src/utilities/layered-layout.ts',
  'src/utilities/lyra-element.ts',
  'src/utilities/overlay-manager.ts',
  'src/utilities/plain-click.ts',
  'src/utilities/positioner.ts',
  'src/utilities/prefix.ts',
  'src/utilities/scroll-lock.ts',
  'src/utilities/style-map.ts',
  'src/utilities/scoped-registry.ts',
  'src/utilities/scoped-registry-loader.ts',
  'src/utilities/theme.ts',
  'src/utilities/theme-scopes.ts',
  'src/utilities/tokens.ts',
]);

// Every public module under src/theme/. The rest of that directory backs `./theme.js` and the startup
// scripts, which have their own top-level routes, and stays private behind the closed `./theme/*`.
export const CURATED_THEME_MODULES = Object.freeze([
  'src/theme/chart-palette.ts',
  'src/theme/gemstones-data.ts',
  'src/theme/gemstones.ts',
  'src/theme/look-css.ts',
  'src/theme/looks/data.ts',
  'src/theme/looks/high-contrast.ts',
  'src/theme/looks/material.ts',
  'src/theme/looks/shadcn.ts',
  'src/theme/looks/terminal.ts',
  // A classic script that applications append to their copied bootstrap; it has no exports to type.
  'src/theme/optional-look-bootstrap.mjs',
  'src/theme/options/charts.ts',
  'src/theme/options/elevation.ts',
  'src/theme/options/shape.ts',
  'src/theme/options/typography.ts',
  'src/theme/preferences.ts',
]);

// Modules that a companion package shares with the components: the document admission of the editor
// and the pattern matcher of the schema checks. Each route is exact; the remaining internal modules
// have no public deep-import path.
export const CURATED_ADMISSION_MODULES = Object.freeze([
  { source: 'src/internal/docx-zip-admission.ts', route: './utils/docx-zip-admission.js' },
  { source: 'src/internal/safe-pattern.ts', route: './utils/safe-pattern.js' },
]);

function invariant(condition, message) {
  if (!condition) throw new Error(`Invalid explicit package export inventory: ${message}`);
}

function exportedModule(sourceModule) {
  invariant(
    /^src\/components\/[a-z0-9./-]+\.ts$/.test(sourceModule),
    `invalid component source module ${String(sourceModule)}`,
  );
  const relative = sourceModule.slice('src/'.length).replace(/\.ts$/, '.js');
  return [`./${relative}`, `./dist/${relative}`];
}

function assertSourceExists(packageDir, sourceModule) {
  if (!packageDir) return;
  invariant(existsSync(join(packageDir, sourceModule)), `public source module is missing: ${sourceModule}`);
}

function addRoute(routes, exportPath, target, owner) {
  const previous = routes.get(exportPath);
  invariant(!previous || previous.target === target, `${exportPath} is claimed by both ${previous?.owner} and ${owner}`);
  routes.set(exportPath, { target, owner });
}

// The naming convention shared by every helper module classified above, public or acknowledged
// internal: a `*-loader.ts` (an optional-peer/heavy-dependency loader), `*-peer.ts` (an
// optional-peer installer), `*-register.ts` (a side-effect-only renderer registration), or a
// module literally named `registry.ts`. This mirrors `generate-side-effects.mjs`'s
// `deriveSideEffects()`, which walks the same file tree for its own `-register`/`-peer` suffixes
// instead of hand-copying names forward from a previous artifact.
// The trailing `(?:-[a-z0-9]+)*` matters as much as the suffixes themselves. `flag-peer-bulk.ts`
// shipped in 11.2.0 as the release's headline <lr-flag> entry point, was named by its own docs and
// `.d.ts` as the specifier to import, and reached no consumer at all: it had no package-export
// route, and this derivation -- whose entire job is to stop exactly that -- skipped it because a
// QUALIFIED suffix (`-peer-bulk`) is not the bare suffix (`-peer`). A qualified variant is a helper
// module by every criterion that makes the bare form one, so it must be classified too.
function matchesPublicHelperNamingConvention(basename) {
  return basename === 'registry.ts' || basename === 'document-viewer-kinds.ts' || /-(?:loader|peer|register)(?:-[a-z0-9]+)*\.ts$/.test(basename);
}

function walkFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(entryPath));
    else files.push(entryPath);
  }
  return files;
}

/**
 * Derives every helper-module *candidate* from the file tree (not from either hand-maintained
 * list), so a newly added file matching the naming convention cannot silently avoid
 * classification and end up with no route and no warning. This function does NOT decide
 * public vs. internal: no automatic rule reliably distinguishes a module whose real API is
 * reachable only through it (curated) from one that is a private implementation detail or already
 * reachable transitively through an already-exported sibling (acknowledged internal) -- see the
 * comments on both lists above for the evidence behind each entry. Instead this closes the gap the
 * achievable way: every candidate MUST appear in exactly one of the two lists, or this returns it
 * as unclassified so `checkPackageExports` fails loudly and a human classifies it deliberately.
 */
export function findUnclassifiedHelperModules(
  packageDir = defaultPackageDir,
  {
    curatedModules = CURATED_COMPONENT_HELPER_MODULES,
    internalModules = ACKNOWLEDGED_INTERNAL_HELPER_MODULES,
    skipExistenceCheck = false,
  } = {},
) {
  const componentsRoot = join(packageDir, 'src', 'components');
  const curated = new Set(curatedModules);
  const acknowledgedInternal = new Set(internalModules);
  for (const module of acknowledgedInternal) {
    invariant(!curated.has(module), `${module} is listed as both a curated public helper and acknowledged internal`);
  }

  const unclassified = [];
  for (const file of walkFiles(componentsRoot)) {
    if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file.endsWith('.d.ts')) continue;
    const relPath = relative(packageDir, file).replaceAll('\\', '/');
    const basename = relPath.slice(relPath.lastIndexOf('/') + 1);
    if (!matchesPublicHelperNamingConvention(basename)) continue;
    if (curated.has(relPath) || acknowledgedInternal.has(relPath)) continue;
    unclassified.push(relPath);
  }

  // Stale entries in the acknowledged-internal list (renamed/removed files) are just as much a
  // silent gap as an unclassified new file: the classification they recorded no longer applies to
  // anything, and a real replacement file could pass the check unnoticed if it were left believing
  // its neighbor was already accounted for. Fail the same way a missing curated source module does.
  if (!skipExistenceCheck) {
    for (const module of acknowledgedInternal) {
      invariant(existsSync(join(packageDir, module)), `acknowledged-internal helper module is missing: ${module}`);
    }
  }

  return unclassified.sort();
}

export function deriveExplicitComponentExports(
  inventory,
  { packageDir, helperModules = CURATED_COMPONENT_HELPER_MODULES } = {},
) {
  invariant(inventory?.schemaVersion === 1, 'schemaVersion must be 1');
  invariant(Array.isArray(inventory.components), 'components must be an array');
  invariant(Array.isArray(helperModules), 'helperModules must be an array');

  // Each component exposes its side-effect-free class module and its tag-shaped registration
  // entry, which is the only registration module a tag has.
  const routes = new Map();
  const staticImports = new Map();
  const families = new Set();
  const tags = new Set();

  for (const component of inventory.components) {
    invariant(
      typeof component?.tag === 'string' && /^lr-[a-z][a-z0-9-]*$/.test(component.tag),
      'every component needs a valid lr-* tag',
    );
    invariant(!tags.has(component.tag), `duplicate tag ${component.tag}`);
    tags.add(component.tag);
    invariant(
      typeof component.family === 'string' && /^[a-z][a-z0-9-]*$/.test(component.family),
      `${component.tag}: invalid family`,
    );
    families.add(component.family);

    const [classExport, classTarget] = exportedModule(component.classModule);
    assertSourceExists(packageDir, component.classModule);
    addRoute(routes, classExport, classTarget, `${component.tag} class module`);

    const entryModule = `src/components/${component.tag}.ts`;
    invariant(
      component.registrationModule === entryModule,
      `${component.tag}: registrationModule must be its tag-shaped entry ${entryModule}`,
    );
    assertSourceExists(packageDir, entryModule);
    const [entryExport, entryTarget] = exportedModule(entryModule);
    const serverModule = ssrComponentRegistration(component.tag, packageDir, staticImports);
    const serverTarget = serverModule ? `./${serverModule.replace(/^src\//, 'dist/').replace(/\.ts$/, '.js')}` : undefined;
    if (serverModule) assertSourceExists(packageDir, serverModule);
    addRoute(routes, entryExport, {
      types: `./${entryModule.replace(/^src\//, 'dist/').replace(/\.ts$/, '.d.ts')}`,
      ...(serverTarget ? { node: serverTarget } : {}),
      default: entryTarget,
    }, `${component.tag} registration entry`);
  }

  for (const family of families) {
    const sourceModule = `src/components/${family}/index.ts`;
    assertSourceExists(packageDir, sourceModule);
    const target = `./dist/components/${family}/index.js`;
    const serverModule = ssrFamilyRegistration(family, packageDir, staticImports);
    if (serverModule) assertSourceExists(packageDir, serverModule);
    addRoute(routes, `./components/${family}`, serverModule ? {
      types: target.replace(/\.js$/, '.d.ts'),
      node: `./${serverModule.replace(/^src\//, 'dist/').replace(/\.ts$/, '.js')}`,
      default: target,
    } : target, `${family} family barrel`);
  }

  for (const sourceModule of helperModules) {
    const [exportPath, target] = exportedModule(sourceModule);
    assertSourceExists(packageDir, sourceModule);
    const variant = Object.keys(VARIANT_ENTRIES).find((name) => sourceModule === `src/components/${name}.ts`);
    const serverModule = variant && ssrComponentRegistration(variant, packageDir, staticImports);
    if (serverModule) assertSourceExists(packageDir, serverModule);
    addRoute(routes, exportPath, serverModule ? {
      types: target.replace(/\.js$/, '.d.ts'),
      node: `./${serverModule.replace(/^src\//, 'dist/').replace(/\.ts$/, '.js')}`,
      default: target,
    } : target, 'curated public helper');
  }

  return Object.fromEntries(
    [...routes.entries()]
      .sort(([left], [right]) => compareCodeUnits(left, right))
      .map(([exportPath, value]) => [exportPath, value.target]),
  );
}

export function deriveExplicitUtilityExports(
  { packageDir, utilityModules = CURATED_UTILITY_MODULES } = {},
) {
  invariant(Array.isArray(utilityModules), 'utilityModules must be an array');
  const routes = new Map();
  for (const sourceModule of utilityModules) {
    invariant(
      /^src\/utilities\/[a-z0-9-]+\.ts$/.test(sourceModule),
      `invalid utility source module ${String(sourceModule)}`,
    );
    assertSourceExists(packageDir, sourceModule);
    const basename = sourceModule.slice('src/utilities/'.length).replace(/\.ts$/, '');
    const exportPath = basename === 'index' ? './utilities' : `./utilities/${basename}.js`;
    const target = `./dist/utilities/${basename}.js`;
    addRoute(routes, exportPath, target, 'curated public utility');
  }
  // A documented, closed door: `null` is Node's documented way to declare a subpath pattern while
  // explicitly blocking resolution through it. This keeps `./utilities/*` present in the exports
  // map (so `src/package-entrypoints.test.ts` can assert the boundary is documented) without
  // actually reopening deep-import access to anything under src/utilities/ beyond the curated
  // routes above.
  addRoute(routes, './utilities/*', null, 'documented closed utility subpath boundary');
  return Object.fromEntries(
    [...routes.entries()]
      .sort(([left], [right]) => compareCodeUnits(left, right))
      .map(([exportPath, value]) => [exportPath, value.target]),
  );
}

export function deriveExplicitThemeExports(
  { packageDir, themeModules = CURATED_THEME_MODULES } = {},
) {
  invariant(Array.isArray(themeModules), 'themeModules must be an array');
  const routes = new Map();
  for (const sourceModule of themeModules) {
    invariant(
      /^src\/theme\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:ts|mjs)$/.test(sourceModule),
      `invalid theme source module ${String(sourceModule)}`,
    );
    assertSourceExists(packageDir, sourceModule);
    const path = sourceModule.slice('src/'.length).replace(/\.ts$/, '.js');
    const target = `./dist/${path}`;
    const route = path.endsWith('.mjs') ? target : { types: target.replace(/\.js$/, '.d.ts'), default: target };
    addRoute(routes, `./${path}`, route, 'curated public theme module');
  }
  // Closed like `./utilities/*`: the boundary stays visible in the exports map.
  addRoute(routes, './theme/*', null, 'documented closed theme subpath boundary');
  return Object.fromEntries(
    [...routes.entries()]
      .sort(([left], [right]) => compareCodeUnits(left, right))
      .map(([exportPath, value]) => [exportPath, value.target]),
  );
}

/** Internal test seam; production callers supply only the verifier's detached result. */
export function deriveRetiredExportIdentitiesFromVerifiedHistory(verified, packageVersion) {
  if (!Array.isArray(verified?.captures) || !Array.isArray(verified?.retirements)) {
    throw new TypeError('verified compatibility history must include capture and retirement arrays');
  }
  const publishedPolicies = new Map();
  for (const { capture, facts } of verified.captures) {
    for (const record of facts.records) {
      const id = compatibilityKey(record.key);
      const existing = publishedPolicies.get(id);
      if (existing && JSON.stringify(existing.policy) !== JSON.stringify(record.policy)) {
        throw new Error(`Conflicting published policy for retired export identity ${id}`);
      }
      publishedPolicies.set(id, {
        key: record.key,
        policy: record.policy,
        sourceReleases: new Set([...(existing?.sourceReleases ?? []), capture.sourceRelease]),
      });
    }
  }

  const retired = [];
  const seen = new Set();
  for (const retirement of verified.retirements) {
    const id = compatibilityKey(retirement.key);
    if (seen.has(id)) throw new Error(`Duplicate compatibility retirement ${id}`);
    seen.add(id);
    const record = publishedPolicies.get(id);
    if (!record || !record.sourceReleases.has(retirement.sourceRelease)) {
      throw new Error(`Retirement has no exact published source record: ${id}`);
    }
    const { policy } = record;
    const since = parseVersion(policy.since);
    const floor = parseVersion(policy.removalNotBefore);
    // `compareVersions` is the shared stable version parser used by compatibility policy.
    if (!since || !floor || !retirement.sourceRelease.startsWith('lyra-ui@')) {
      throw new Error(`Retirement has an invalid published notice window: ${id}`);
    }
    compareVersions(retirement.removedIn, policy.removalNotBefore);
    if (compareVersions(retirement.removedIn, policy.removalNotBefore) < 0 ||
        floor.major < since.major + 2 ||
        compareVersions(packageVersion, retirement.removedIn) < 0) {
      throw new Error(`Retirement is outside its published removal window: ${id}`);
    }
    if (retirement.key.scope === 'export' &&
        ['entry-point', 'stylesheet'].includes(retirement.key.kind)) {
      if (policy.kind !== retirement.key.kind) {
        throw new Error(`Retirement kind disagrees with its published notice: ${id}`);
      }
      retired.push(retirement.key);
    }
  }
  return retired;
}

function deriveRetiredExportIdentities(packageDir, packageVersion) {
  const historyDir = join(packageDir, 'scripts', 'fixtures', 'compatibility-history');
  return deriveRetiredExportIdentitiesFromVerifiedHistory(
    checkPublishedCompatibilitySync(historyDir),
    packageVersion,
  );
}

/**
 * Retains unrelated export targets, regenerates exact component and locale routes, removes the broad AI
 * wildcard, and replaces the complete component export region at its existing position. Keeping
 * `./ai` itself preserves the curated AI barrel while preventing private adapter/assertion modules
 * from becoming accidental public contracts.
 */
export function closeWildcardPackageExports(
  currentExports,
  componentExports,
  utilityExports = {},
  localeExports = {},
  retiredExportIdentities = [],
  admissionExports = {},
  themeExports = {},
) {
  invariant(currentExports && typeof currentExports === 'object' && !Array.isArray(currentExports), 'package exports must be an object');
  invariant(Array.isArray(retiredExportIdentities), 'retired export identities must be an array');
  const retiredPaths = new Set();
  for (const key of retiredExportIdentities) {
    invariant(key?.scope === 'export' && ['entry-point', 'stylesheet'].includes(key.kind),
      'only exact retired entry-point and stylesheet identities may close package routes');
    compatibilityKey(key);
    retiredPaths.add(key.name);
  }
  const generatedEntries = Object.entries(componentExports);
  const generatedUtilityEntries = Object.entries(utilityExports);
  const generatedThemeEntries = Object.entries(themeExports);
  const generatedPaths = new Set([
    ...generatedEntries.map(([key]) => key),
    ...generatedUtilityEntries.map(([key]) => key),
    ...Object.keys(admissionExports),
    ...generatedThemeEntries.map(([key]) => key),
  ]);
  const result = {};
  let insertedComponents = false;
  let insertedUtilities = false;
  let insertedTheme = false;

  const insertComponents = () => {
    if (insertedComponents) return;
    for (const [key, value] of generatedEntries) result[key] = value;
    insertedComponents = true;
  };
  const insertUtilities = () => {
    if (insertedUtilities) return;
    for (const [key, value] of generatedUtilityEntries) result[key] = value;
    insertedUtilities = true;
  };

  const insertTheme = () => {
    if (insertedTheme) return;
    for (const [key, value] of generatedThemeEntries) result[key] = value;
    insertedTheme = true;
  };

  for (const [key, value] of Object.entries(currentExports)) {
    // Export-map keys are consumer-visible specifiers, while `./dist/...` belongs only on the
    // target side. Drop a seeded literal dist key instead of preserving an accidental deep-import
    // contract forever.
    if (key === './dist' || key.startsWith('./dist/')) continue;
    if (key === './components/*' || key.startsWith('./components/')) {
      insertComponents();
      continue;
    }
    if (key === './utilities' || key === './utilities/*' || key.startsWith('./utilities/')) {
      insertUtilities();
      continue;
    }
    if (generatedThemeEntries.length > 0 && key.startsWith('./theme/')) {
      insertTheme();
      continue;
    }
    if (key === './ai/*') continue;
    // Real catalogs ship in @aceshooting/lyra-translations; only the pseudo-locales (which need
    // private runtime helpers) stay routed here.
    if (key.startsWith('./translations/') && !key.startsWith('./translations/pseudo/')) continue;
    if (retiredPaths.has(key)) continue;
    // A stylesheet is a side-effect import. Keep its file as the runtime target and its types first.
    if (key.endsWith('.css') && !key.includes('*') && value !== null) {
      const conditions = typeof value === 'string' ? { default: value } : value;
      result[key] = { types: EMPTY_DECLARATION, ...conditions };
    } else result[key] = value;
  }
  // An exact null blocks only a retired path that would otherwise continue resolving through a
  // retained wildcard. This preserves useful wildcard routes while refusing source-absence
  // heuristics and blanket wildcard shutdowns.
  for (const exportPath of retiredPaths) {
    if (generatedPaths.has(exportPath) || Object.hasOwn(result, exportPath)) continue;
    if (Object.entries(result).some(([pattern, target]) =>
      target !== null && wildcardCapture(pattern, exportPath) !== null
    )) result[exportPath] = null;
  }
  insertComponents();
  insertUtilities();
  insertTheme();
  Object.assign(result, admissionExports);
  Object.assign(result, localeExports);
  return result;
}

export function expectedPackage(packageDir, packageSource) {
  const packageJsonPath = join(packageDir, 'package.json');
  const inventoryPath = join(packageDir, 'scripts', 'fixtures', 'component-inventory.json');
  const pkg = JSON.parse(packageSource ?? readFileSync(packageJsonPath, 'utf8'));
  const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
  const componentExports = deriveExplicitComponentExports(inventory, { packageDir });
  const utilityExports = deriveExplicitUtilityExports({ packageDir });
  // Small synthetic package fixtures have no theme modules and keep whatever routes they declare.
  const themeExports = existsSync(join(packageDir, 'src', 'theme')) ? deriveExplicitThemeExports({ packageDir }) : {};
  const admissionExports = Object.fromEntries(CURATED_ADMISSION_MODULES.map(({ source, route }) => {
    assertSourceExists(packageDir, source);
    const compiled = `./${source.replace(/^src\//, 'dist/').replace(/\.ts$/, '.js')}`;
    return [route, { types: compiled.replace(/\.js$/, '.d.ts'), default: compiled }];
  }));
  const historyIndexPath = join(packageDir, 'scripts', 'fixtures', 'compatibility-history', 'index.json');
  // Small synthetic package fixtures have no publication history and explicitly get an empty
  // retirement set. A real history directory with a missing index is not treated as empty.
  const retiredExportIdentities = existsSync(historyIndexPath)
    ? deriveRetiredExportIdentities(packageDir, pkg.version)
    : [];
  return {
    packageJsonPath,
    pkg,
    componentExports,
    utilityExports,
    themeExports,
    exports: closeWildcardPackageExports(
      pkg.exports,
      componentExports,
      utilityExports,
      {},
      retiredExportIdentities,
      admissionExports,
      themeExports,
    ),
  };
}

export function checkPackageExports(packageDir = defaultPackageDir) {
  const expected = expectedPackage(packageDir);
  const current = expected.pkg.exports;
  const findings = [];
  if (Object.hasOwn(current, './components/*')) findings.push('package.json still exposes ./components/*');
  if (Object.hasOwn(current, './ai/*')) findings.push('package.json still exposes ./ai/*');
  for (const key of Object.keys(current)) {
    if (key === './custom-elements.json' || (key.startsWith('./translations/') && !key.startsWith('./translations/pseudo/'))) {
      findings.push(`package.json still exposes ${key}, which ships in a companion package`);
    }
  }
  // A `null` target is the documented closed door (see deriveExplicitUtilityExports) -- only a
  // real, resolvable target here means the wildcard subpath was reopened.
  if (Object.hasOwn(current, './utilities/*') && current['./utilities/*'] !== null) {
    findings.push('package.json still exposes ./utilities/*');
  }
  if (Object.keys(expected.themeExports).length > 0 && current['./theme/*'] !== null) {
    findings.push('package.json still exposes ./theme/*');
  }
  for (const key of Object.keys(current)) {
    if (key === './dist' || key.startsWith('./dist/')) {
      findings.push(`package.json exposes forbidden literal dist key ${key}`);
    }
  }
  if (JSON.stringify(current) !== JSON.stringify(expected.exports)) {
    findings.push('package.json#exports is stale');
  }
  for (const module of findUnclassifiedHelperModules(packageDir)) {
    findings.push(
      `${module} matches the public-helper naming convention (*-loader.ts / *-peer.ts / *-register.ts / ` +
        'registry.ts) but is classified in neither CURATED_COMPONENT_HELPER_MODULES nor ' +
        'ACKNOWLEDGED_INTERNAL_HELPER_MODULES in scripts/generate-package-exports.mjs. Add it to the former ' +
        'if its API is public and not otherwise reachable, or the latter (with a reason) if it is ' +
        'deliberately internal.',
    );
  }
  return { findings, ...expected };
}

export function generatePackageExports(packageDir = defaultPackageDir) {
  const expected = expectedPackage(packageDir);
  expected.pkg.exports = expected.exports;
  writeFileSync(expected.packageJsonPath, `${JSON.stringify(expected.pkg, null, 2)}\n`);
  return {
    componentRoutes: Object.keys(expected.componentExports),
    utilityRoutes: Object.keys(expected.utilityExports),
    themeRoutes: Object.keys(expected.themeExports),
  };
}

function run(argv) {
  const unknown = argv.filter((argument) => argument !== '--check');
  if (unknown.length > 0) {
    console.error(`Unknown option(s): ${unknown.join(', ')}`);
    return 1;
  }
  if (argv.includes('--check')) {
    const result = checkPackageExports();
    if (result.findings.length > 0) {
      console.error(`${result.findings.join('\n')}\nRun \`pnpm registrations\` and commit the generated changes.`);
      return 1;
    }
    console.log(
      `explicit package exports are current: ${Object.keys(result.componentExports).length} component + ` +
        `${Object.keys(result.utilityExports).length} utility route(s)`,
    );
    return 0;
  }
  const routes = generatePackageExports();
  console.log(
    `explicit package exports regenerated: ${routes.componentRoutes.length} component + ` +
      `${routes.utilityRoutes.length} utility route(s)`,
  );
  return 0;
}

if (isMainModule(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
