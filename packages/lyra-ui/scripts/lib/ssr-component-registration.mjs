// A browser registration entry defers optional children to their first use. A synchronous server
// template cannot wait for them, so such an entry gets a server wrapper (`src/ssr/<name>.ts`, the
// `node` condition of its published subpath) that registers them first. The list is derived from the
// `defineLazyChildren()` loaders; `pnpm registrations` writes the plain wrappers.
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultPackageDir = fileURLToPath(new URL('../..', import.meta.url));
const GENERATED_MARK = '// Generated from src/components/';

const COMPONENTS = 'src/components';
/** Modules that own the loader records of an entry, besides the entry's own `defineLazyChildren()`. */
const CHILD_RECORD_MODULES = {
  'lr-agent-question': ['agent-tools/agent-question/agent-question-children.ts'],
  'lr-agent-workspace': ['conversation/agent-workspace/agent-workspace-panels.ts'],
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
const CHART_RECORDS = 'charts/chart/chart-lazy-children.ts';

function sourceOf(packageDir, module) {
  const file = join(packageDir, module);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

/** The tags whose registration `tag`'s browser entry defers, in source order. */
export function deferredChildTags(tag, packageDir = defaultPackageDir) {
  const entry = sourceOf(packageDir, `${COMPONENTS}/${tag}.ts`);
  const start = entry.indexOf('defineLazyChildren(');
  const records = [...(CHILD_RECORD_MODULES[tag] ?? []), ...(entry.includes('registerChartLazyChildren()') ? [CHART_RECORDS] : [])];
  const loaders = (start < 0 ? '' : entry.slice(start)) +
    records.map((module) => sourceOf(packageDir, `${COMPONENTS}/${module}`)).join('');
  const children = loaders.matchAll(/\bimport\('(?:\.\/|\.\.\/\.\.\/)(?:(lr-[a-z0-9-]+)|[a-z-]+\/[a-z0-9-]+\/([a-z0-9-]+)-register)\.js'\)/g);
  return [...new Set([...children].map((match) => match[1] ?? `lr-${match[2]}`))];
}

const wrapperPath = (tag) => `src/ssr/${tag.slice(3)}.ts`;

/** A hand-written wrapper also installs modules other than child registrations. */
export function hasAuthoredServerWrapper(tag, packageDir = defaultPackageDir) {
  const source = sourceOf(packageDir, wrapperPath(tag));
  return source !== '' && !source.startsWith(GENERATED_MARK) && sourceOf(packageDir, `${COMPONENTS}/${tag}.ts`) !== '';
}

export function ssrComponentRegistration(tag, packageDir = defaultPackageDir) {
  return hasAuthoredServerWrapper(tag, packageDir) || deferredChildTags(tag, packageDir).length > 0
    ? wrapperPath(tag)
    : undefined;
}

export function ssrRegistrationSpecifier(component, packageDir = defaultPackageDir) {
  const wrapper = ssrComponentRegistration(component.tag, packageDir);
  return wrapper
    ? `./${wrapper.slice('src/ssr/'.length).replace(/\.ts$/, '.js')}`
    : `../${component.registrationModule.slice('src/'.length).replace(/\.ts$/, '.js')}`;
}

/** Path -> source of every wrapper that only registers deferred children. Hand-written wrappers are checked. */
export function renderServerWrappers(tags, packageDir = defaultPackageDir) {
  const wrappers = new Map();
  for (const tag of tags) {
    const wrapper = ssrComponentRegistration(tag, packageDir);
    if (!wrapper) continue;
    const children = deferredChildTags(tag, packageDir).map((child) =>
      ssrRegistrationSpecifier({ tag: child, registrationModule: `src/components/${child}.ts` }, packageDir));
    if (hasAuthoredServerWrapper(tag, packageDir)) {
      const source = sourceOf(packageDir, wrapper);
      const missing = children.filter((specifier) => !source.includes(`import '${specifier}';`));
      if (missing.length > 0) throw new Error(`${wrapper} must import the deferred children of ${tag}: ${missing.join(', ')}`);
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
