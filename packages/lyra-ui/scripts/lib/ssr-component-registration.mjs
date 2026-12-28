// A browser registration entry defers optional children to their first use. A synchronous server
// template cannot wait for them, so such an entry gets a server wrapper (`src/ssr/<name>.ts`, the
// `node` condition of its published subpath) that registers them first. The list is derived from the
// `defineLazyChildren()` loaders; `pnpm registrations` writes the plain wrappers.
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultPackageDir = fileURLToPath(new URL('../..', import.meta.url));
const GENERATED_MARK = '// Generated from src/components/';

const COMPONENTS = 'src/components';
/** Modules that own the loader records of an entry, besides the entry's own `defineLazyChildren()`. */
const CHILD_RECORD_MODULES = {
  'lr-agent-question': ['agent-tools/agent-question/agent-question-children.ts'],
  'lr-agent-workspace': ['conversation/agent-workspace/agent-workspace-panels.ts'],
  'lr-agent-workspace-core': [
    'conversation/agent-workspace/agent-workspace-core-register.ts',
    'conversation/agent-workspace/agent-workspace-panels.ts',
  ],
  'lr-data-grid': ['data/data-grid/data-grid-shell.ts'],
  'lr-diff-view': ['utility/diff-view/diff-view.class.ts'],
  'lr-drilldown-panel': ['layout/drilldown-panel/drilldown-panel.class.ts'],
  'lr-eval-run': ['agent-tools/evaluation-run/evaluation-run.class.ts'],
  'lr-file-tree': ['data/file-tree/file-tree.class.ts'],
  'lr-geojson-viewer': ['viewers/geojson-view/geojson-viewer.class.ts'],
  'lr-graph': ['retrieval/graph/graph-lifecycle-controller.ts'],
  'lr-json-viewer': ['utility/json-viewer/json-viewer.class.ts'],
  'lr-knowledge-graph-explorer': ['retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.ts'],
  'lr-message-feedback': ['conversation/message-feedback/message-feedback.class.ts'],
  'lr-message-parts': ['conversation/message-parts/message-parts.class.ts'],
  'lr-mind-map': ['retrieval/mind-map/mind-map.class.ts'],
  'lr-neighbor-list': ['retrieval/neighbor-list/neighbor-list.class.ts'],
  'lr-openapi-viewer': ['viewers/openapi-viewer/openapi-viewer.class.ts'],
  'lr-pdf-viewer': ['viewers/pdf-viewer/pdf-annotations-controller.ts', 'viewers/pdf-viewer/pdf-viewer.class.ts'],
  'lr-phone-input': ['forms/phone-input/phone-input.class.ts'],
  'lr-rubric-form': ['forms/rubric-form/rubric-form.class.ts'],
  'lr-stream-status': ['conversation/stream-status/stream-status.class.ts'],
  'lr-style-panel': ['utility/style-panel/style-panel.class.ts'],
  'lr-thread-list': ['conversation/thread-list/thread-list.class.ts'],
  'lr-tool-timeline': ['agent-tools/tool-timeline/tool-timeline.class.ts'],
  'lr-xml-viewer': ['viewers/xml-viewer/xml-viewer.class.ts'],
};
/** Second registration entries of a tag, by the name of their entry module: they need a wrapper of their own. */
export const VARIANT_ENTRIES = { 'lr-agent-workspace-core': 'lr-agent-workspace' };
const CHART_RECORDS = 'charts/chart/chart-lazy-children.ts';

function sourceOf(packageDir, module) {
  const file = join(packageDir, module);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

/** The tags whose registration `tag`'s browser entry defers, in source order. */
function deferredChildTags(tag, packageDir = defaultPackageDir) {
  const entry = sourceOf(packageDir, `${COMPONENTS}/${tag}.ts`);
  const start = entry.indexOf('defineLazyChildren(');
  const records = [...(CHILD_RECORD_MODULES[tag] ?? []), ...(entry.includes('registerChartLazyChildren()') ? [CHART_RECORDS] : [])];
  const loaders = (start < 0 ? '' : entry.slice(start)) +
    records.map((module) => sourceOf(packageDir, `${COMPONENTS}/${module}`)).join('');
  const children = loaders.matchAll(/\bimport\('(?:\.\/|\.\.\/\.\.\/)(?:(lr-[a-z0-9-]+)|[a-z-]+\/[a-z0-9-]+\/([a-z0-9-]+)-register)\.js'\)/g);
  return [...new Set([...children].map((match) => match[1] ?? `lr-${match[2]}`))];
}

/** Rendered in the browser only, so a server registers nothing for them. */
const CLIENT_RENDER_TAGS = new Set(['lr-dock-panel', 'lr-tree']);
const STATIC_SPECIFIER = /^(?:import|export)\s+(?!type\b)(?:[^'";]*?\bfrom\s*)?'(\.{1,2}\/[^']+)\.js'/gm;

function staticImportsOf(packageDir, module, staticImports) {
  const key = join(packageDir, module);
  if (!staticImports.has(key)) {
    staticImports.set(key, [...sourceOf(packageDir, module).matchAll(STATIC_SPECIFIER)].map((match) => `${join(dirname(module), match[1])}.ts`));
  }
  return staticImports.get(key);
}

/** The tags whose browser entry `module` loads statically, its own included. */
function staticEntryTags(module, packageDir, staticImports = new Map()) {
  const visited = new Set([module]);
  for (const reached of visited) for (const imported of staticImportsOf(packageDir, reached, staticImports)) visited.add(imported);
  return [...visited].map((reached) => /^src\/components\/(lr-[a-z0-9-]+)\.ts$/.exec(reached)?.[1]).filter(Boolean);
}

/** The entries that `module` loads statically and that defer children of their own. A relative import
 *  gets their browser entry in Node too, so the wrapper has to add their wrappers. */
function deferringTagsOf(module, packageDir, staticImports) {
  return staticEntryTags(module, packageDir, staticImports).filter((tag) => !CLIENT_RENDER_TAGS.has(tag) &&
    (hasAuthoredServerWrapper(tag, packageDir) || deferredChildTags(tag, packageDir).length > 0));
}

const staticDeferringTags = (tag, packageDir, staticImports) =>
  deferringTagsOf(`${COMPONENTS}/${tag}.ts`, packageDir, staticImports).filter((other) => other !== tag);

/** Every tag a server import of `tag` registers besides those its browser entry registers at once. */
export function serverPreloadTags(tag, packageDir = defaultPackageDir, staticImports = new Map()) {
  if (CLIENT_RENDER_TAGS.has(tag)) return [];
  return [...new Set([tag, ...staticDeferringTags(tag, packageDir, staticImports)].flatMap((owner) => deferredChildTags(owner, packageDir)))];
}

/** The tags whose server registration the wrapper of `tag` imports. */
function wrapperImports(tag, packageDir, staticImports) {
  return [...new Set([...deferredChildTags(tag, packageDir), ...staticDeferringTags(tag, packageDir, staticImports)])];
}

const familyIndex = (family) => `${COMPONENTS}/${family}/index.ts`;

/** Every child that a server import of a family barrel has to register besides the barrel's own entries. */
export function familyPreloadTags(family, packageDir = defaultPackageDir, staticImports = new Map()) {
  const own = new Set(staticEntryTags(familyIndex(family), packageDir, staticImports));
  return [...new Set(deferringTagsOf(familyIndex(family), packageDir, staticImports).flatMap((tag) => serverPreloadTags(tag, packageDir, staticImports)))]
    .filter((tag) => !own.has(tag));
}

/** The server entry of a family barrel, for a family whose own entries leave a deferred child out. */
export function ssrFamilyRegistration(family, packageDir = defaultPackageDir, staticImports = new Map()) {
  return familyPreloadTags(family, packageDir, staticImports).length > 0 ? `src/ssr/family-${family}.ts` : undefined;
}

const wrapperPath = (tag) => `src/ssr/${tag.slice(3)}.ts`;

/** A hand-written wrapper also installs modules other than child registrations. */
function hasAuthoredServerWrapper(tag, packageDir = defaultPackageDir) {
  const source = sourceOf(packageDir, wrapperPath(tag));
  return source !== '' && !source.startsWith(GENERATED_MARK) && sourceOf(packageDir, `${COMPONENTS}/${tag}.ts`) !== '';
}

export function ssrComponentRegistration(tag, packageDir = defaultPackageDir, staticImports = new Map()) {
  if (CLIENT_RENDER_TAGS.has(tag)) return undefined;
  return hasAuthoredServerWrapper(tag, packageDir) || wrapperImports(tag, packageDir, staticImports).length > 0
    ? wrapperPath(tag)
    : undefined;
}

export function ssrRegistrationSpecifier(component, packageDir = defaultPackageDir, staticImports = new Map()) {
  const wrapper = ssrComponentRegistration(component.tag, packageDir, staticImports);
  return wrapper
    ? `./${wrapper.slice('src/ssr/'.length).replace(/\.ts$/, '.js')}`
    : `../${component.registrationModule.slice('src/'.length).replace(/\.ts$/, '.js')}`;
}

/** The component families: every directory of `src/components` with a barrel. */
export function familiesOf(packageDir = defaultPackageDir) {
  const directory = join(packageDir, COMPONENTS);
  return readdirSync(directory).filter((name) => existsSync(join(directory, name, 'index.ts'))).sort();
}

/** Path -> source of every wrapper that only registers deferred children. Hand-written wrappers are checked. */
function renderServerWrappers(tags, packageDir = defaultPackageDir) {
  // Reuse static edges across these roots only. A later pass may read edited sources.
  const staticImports = new Map();
  const wrappers = new Map();
  const variants = Object.keys(VARIANT_ENTRIES).filter((name) => tags.includes(VARIANT_ENTRIES[name]));
  for (const tag of [...tags, ...variants]) {
    if (CLIENT_RENDER_TAGS.has(tag)) continue;
    const wrapper = wrapperPath(tag);
    const authored = hasAuthoredServerWrapper(tag, packageDir);
    const imports = wrapperImports(tag, packageDir, staticImports);
    if (!authored && !imports.length) continue;
    const children = imports.map((child) =>
      ssrRegistrationSpecifier({ tag: child, registrationModule: `src/components/${child}.ts` }, packageDir, staticImports));
    if (authored) {
      const source = sourceOf(packageDir, wrapper);
      const missing = children.filter((specifier) => !source.includes(`import '${specifier}';`));
      if (missing.length > 0) throw new Error(`${wrapper} must import the server registrations ${tag} needs: ${missing.join(', ')}`);
      continue;
    }
    wrappers.set(wrapper, [
      `${GENERATED_MARK}${tag}.ts. Run \`pnpm registrations\` to refresh.`,
      '// A browser loads these children on first use; a synchronous server template cannot wait.',
      ...children.map((specifier) => `import '${specifier}';`),
      '',
      `export * from '../components/${tag}.js';`,
      '',
    ].join('\n'));
  }
  for (const family of familiesOf(packageDir)) {
    const wrapper = ssrFamilyRegistration(family, packageDir, staticImports);
    if (!wrapper) continue;
    wrappers.set(wrapper, [
      `${GENERATED_MARK}${family}/index.ts. Run \`pnpm registrations\` to refresh.`,
      '// The server entries of this family, which register the children that a browser loads on first use.',
      ...deferringTagsOf(familyIndex(family), packageDir, staticImports).map((tag) => `import './${tag.slice(3)}.js';`),
      '',
      `export * from '../components/${family}/index.js';`,
      '',
    ].join('\n'));
  }
  return wrappers;
}

/** Generated wrapper files on disk that no longer belong to a deferring entry. */
function retiredServerWrappers(expected, packageDir) {
  const directory = join(packageDir, 'src', 'ssr');
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .map((name) => `src/ssr/${name}`)
    .filter((module) => module.endsWith('.ts') && !expected.has(module) && sourceOf(packageDir, module).startsWith(GENERATED_MARK));
}

export function staleServerWrappers(tags, packageDir = defaultPackageDir) {
  const expected = renderServerWrappers(tags, packageDir);
  return [
    ...[...expected].filter(([module, source]) => sourceOf(packageDir, module) !== source).map(([module]) => module),
    ...retiredServerWrappers(expected, packageDir),
  ];
}

export function writeServerWrappers(tags, packageDir = defaultPackageDir) {
  const expected = renderServerWrappers(tags, packageDir);
  for (const [module, source] of expected) writeFileSync(join(packageDir, module), source);
  for (const module of retiredServerWrappers(expected, packageDir)) rmSync(join(packageDir, module));
}
