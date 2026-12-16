import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

import { buildComponentMetadataIndex, componentMetadataPresentation } from './component-metadata.js';
import storybook from './main.js';
import { installDocsPreloadRecovery } from './docs-load-boundaries.js';
import { transformStoryTitle } from './story-title-plugin.js';
import { builderMessages } from './theme-builder/messages.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const storyFile = '/repo/src/components/viewers/example/example.stories.ts';
const evaluate = async source => (await import(`data:text/javascript,${encodeURIComponent(source)}`)).default;

test('the preview receives compact component metadata instead of the whole manifest', async () => {
  const manifest = read('../packages/lyra-ui/custom-elements.json');
  const { plugins } = await storybook.viteFinal({});
  const plugin = plugins.find(candidate => candidate.name === 'lyra-component-metadata');
  assert.ok(plugin, 'Storybook must install the component metadata projection');
  const id = plugin.resolveId('virtual:lyra-component-metadata');
  assert.equal(plugin.resolveId('virtual:other'), undefined);
  const code = plugin.load.call({ addWatchFile() {}, error: message => { throw new Error(message); } }, id);
  const metadata = await evaluate(code);
  const expected = [...buildComponentMetadataIndex(manifest)].map(([tag, declaration]) => [tag, componentMetadataPresentation(declaration)])
    .filter(([, presentation]) => presentation);
  assert.ok(expected.length > 0);
  assert.deepEqual(metadata, Object.fromEntries(expected));
  assert.ok(code.length * 10 < JSON.stringify(manifest).length, 'the projection must stay far smaller than the manifest');
  assert.doesNotMatch(readFileSync(new URL('./docs-page.js', import.meta.url), 'utf8'), /from '[^']*custom-elements\.json'/);
});

test('an authored meta id survives title grouping without a duplicate key', async () => {
  const output = transformStoryTitle(`export default { id: 'kept', title: 'Group/Example', component: 'x' };`, storyFile);
  assert.equal(output.match(/\bid:/g).length, 1);
  assert.deepEqual(await evaluate(output), { id: 'kept', title: 'Viewers/Group/Example', component: 'x' });
});

test('only the top-level story title is grouped', async () => {
  const output = transformStoryTitle(
    `const meta = { args: { title: 'Nested' }, parameters: { list: [{ title: 'Row' }] }, title: 'Group/Example' };\nexport default meta;`,
    storyFile,
  );
  assert.deepEqual(await evaluate(output), {
    args: { title: 'Nested' }, parameters: { list: [{ title: 'Row' }] }, title: 'Viewers/Group/Example', id: 'group-example',
  });
  const untitled = `export default { args: { title: 'Nested' }, component: 'x' };`;
  assert.equal(transformStoryTitle(untitled, storyFile), untitled);
});

test('typed and semicolon-free default exports receive the grouped title', () => {
  for (const source of [
    `const meta = { title: 'Group/Example' } satisfies Meta;\nexport default meta;`,
    `const meta = { title: 'Group/Example' };\nexport default meta satisfies Meta;`,
    `const meta: Meta = { title: 'Group/Example' };\nexport default meta as Meta;`,
    `const meta = { title: 'Group/Example' }\nexport default meta\nexport const Default = {}`,
    `export default { title: 'Group/Example' } satisfies Meta`,
  ]) {
    assert.match(transformStoryTitle(source, `${storyFile}?import`), /title: 'Viewers\/Group\/Example',\s*id: 'group-example'/, source);
  }
});

test('grouping a title keeps line endings, escapes and TypeScript wrappers', async () => {
  const lf = `const note = 1;\n\nexport default {\n  title: 'Group/Example',\n  component: 'x',\n};\n`;
  const crlf = lf.replaceAll('\n', '\r\n');
  assert.equal(transformStoryTitle(crlf, storyFile), transformStoryTitle(lf, storyFile).replaceAll('\n', '\r\n'));
  assert.deepEqual(await evaluate(transformStoryTitle(crlf, storyFile)),
    { title: 'Viewers/Group/Example', id: 'group-example', component: 'x' });
  const escaped = transformStoryTitle(String.raw`export default { title: 'What\'s\\New' };`, storyFile);
  assert.equal((await evaluate(escaped)).title, String.raw`Viewers/What's\New`);
  for (const [value, expected] of [
    [`'Group/Example' as const`, `title: 'Viewers/Group/Example' as const,`],
    [`'Group/Example' satisfies string`, `title: 'Viewers/Group/Example' satisfies string,`],
    [`('Group/Example')`, `title: ('Viewers/Group/Example'),`],
  ]) {
    const output = transformStoryTitle(`export default { title: ${value}, component: 'x' };`, storyFile);
    assert.ok(output.includes(expected), output);
    assert.match(output, /,\s*id: 'group-example', component: 'x' \};$/, output);
  }
});

test('every catalog review tier and reviewer status has a readable label', () => {
  const schema = JSON.stringify(read('../packages/lyra-ui/scripts/fixtures/translation-reviews.schema.json'));
  const values = marker => new Set([...schema.matchAll(marker)].flatMap(match => JSON.parse(match[1])));
  const tiers = values(/"reviewTier":\{"enum":(\[[^\]]+\])/g);
  const statuses = values(/"status":\{"enum":(\[[^\]]*"pending-independent-review"[^\]]*\])/g);
  assert.ok(tiers.size >= 3 && statuses.size >= 2);
  const t = builderMessages();
  for (const [prefix, names] of [['tier', tiers], ['review', statuses]]) {
    for (const name of names) assert.notEqual(t(`${prefix}_${name}`), `${prefix}_${name}`);
  }
});

function preloadView(sessionStorage, entry = './assets/iframe-one.js') {
  const view = new EventTarget();
  const script = { src: entry };
  Object.assign(view, {
    reloads: 0,
    location: { href: 'https://docs.example/iframe.html?id=button--default&viewMode=story', reload() { view.reloads++; } },
    document: { querySelectorAll: () => [], querySelector: () => ({ getAttribute: () => script.src }) },
  });
  Object.defineProperty(view, 'sessionStorage', { get: sessionStorage });
  return { view, script, fire: () => view.dispatchEvent(new Event('vite:preloadError', { cancelable: true })) };
}

test('blocked session storage leaves the failed import visible without a reload loop', async () => {
  const blocked = [
    () => { throw new DOMException('Blocked', 'SecurityError'); },
    () => ({ getItem: () => null, setItem() { throw new DOMException('Full', 'QuotaExceededError'); } }),
  ];
  for (const storage of blocked) {
    const { view, fire } = preloadView(storage);
    const uncaught = [];
    const onError = error => uncaught.push(error);
    process.on('uncaughtException', onError);
    installDocsPreloadRecovery(view);
    fire();
    await new Promise(resolve => setImmediate(resolve));
    process.off('uncaughtException', onError);
    assert.deepEqual(uncaught, []);
    assert.equal(view.reloads, 0);
  }
});

test('preload recovery reloads once per deployed build', () => {
  const stored = new Map();
  const { view, script, fire } = preloadView(() => ({ getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) }));
  installDocsPreloadRecovery(view);
  fire(); fire();
  assert.equal(view.reloads, 1, 'a build that stays broken must not reload forever');
  script.src = './assets/iframe-two.js';
  fire(); fire();
  assert.equal(view.reloads, 2, 'a later deployment must recover again in the same tab');
});

test('the manager follows the URL theme at start and both global events', async t => {
  const state = globalThis.managerTest = { configs: [], options: [], listeners: new Map() };
  const previousWindow = globalThis.window;
  globalThis.window = { location: { href: 'https://docs.example/?path=/docs/introduction--docs&globals=theme:light;look:lyra' } };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      return specifier === 'storybook/manager-api' ? { url: 'stub:manager-api', shortCircuit: true } : next(specifier, context);
    },
    load(url, context, next) {
      return url === 'stub:manager-api' ? { format: 'module', shortCircuit: true, source: `
        const state = globalThis.managerTest;
        export const addons = {
          setConfig: config => state.configs.push(config),
          getChannel: () => ({ on: (name, listener) => state.listeners.set(name, listener) }),
          register: (name, setup) => setup({ setOptions: options => state.options.push(options) }),
        };` } : next(url, context);
    },
  });
  t.after(() => { hooks.deregister(); delete globalThis.managerTest; globalThis.window = previousWindow; });
  await import('./manager.js');
  const { GLOBALS_UPDATED, SET_GLOBALS } = await import('storybook/internal/core-events');
  assert.equal(state.configs[0].theme.base, 'light');
  for (const [event, theme] of [[SET_GLOBALS, 'light'], [GLOBALS_UPDATED, 'dark']]) {
    assert.ok(state.listeners.has(event), event);
    state.listeners.get(event)({ globals: { theme } });
    assert.equal(state.options.at(-1).theme.base, theme);
  }
});
