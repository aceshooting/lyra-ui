import assert from 'node:assert/strict';
import test from 'node:test';
import { answerBlocksCatalog, createCatalog, dashboardCatalog, initialCatalog, liveDashboardCatalog, mapCatalog, mcpAppCatalog, mediaCatalog } from './catalog.js';
import { roleIndexNames } from './catalogs/role-index.js';
import { buildCatalogPrompt, exportCatalogJsonSchema } from './prompts.js';
import { validateView } from './runtime.js';
import type { LyraGenComponent } from './types.js';

const label = { type: 'string', minLength: 1, maxLength: 64 } as const;
const leaf = (useWhen?: string, extra: Partial<LyraGenComponent> = {}): LyraGenComponent => ({ tag: 'x-leaf', properties: { label }, ...(useWhen ? { useWhen } : {}), ...extra });
const catalog = createCatalog({ id: 'tiers', version: '1', components: {
  parent: { tag: 'x-parent', properties: { label }, children: ['kid', 'opt'], optionalChildren: ['opt'], useWhen: 'Group things.' },
  kid: leaf('A required child.', { examples: [{ id: 'k', type: 'kid', props: { label: 'Kid' } }] }),
  opt: leaf('An optional child.'),
  other: leaf('Rarely needed.', { examples: [{ id: 'o', type: 'other', props: { label: 'Other' } }] }),
  bare: leaf(undefined, { description: 'Described only.' }),
} });

test('fullRoles lists chosen roles in full and every other role as one index line', () => {
  const prompt = buildCatalogPrompt(catalog, { profile: 'signature', fullRoles: ['parent'] });
  const lines = prompt.split('\n');
  assert.ok(lines.some(line => line.startsWith('parent(label:str(1..64)) children:kid|opt -- Group things.')));
  // A required child of a full role is promoted to full; the optional child stays in the index.
  assert.ok(lines.some(line => line.startsWith('kid(label:')));
  assert.ok(!lines.some(line => line.startsWith('opt(') || line.startsWith('other(') || line.startsWith('bare(')));
  const heading = lines.indexOf('Also available (valid roles; read a role\'s full description before using it):');
  assert.ok(heading > 0, prompt);
  assert.deepEqual(lines.slice(heading + 1), ['bare -- Described only.', 'opt -- An optional child.', 'other -- Rarely needed.']);
  assert.ok(prompt.length < buildCatalogPrompt(catalog, { profile: 'signature' }).length + 200);
});

test('examples only apply to full roles, and a role named in examples is promoted to full', () => {
  const all = buildCatalogPrompt(catalog, { profile: 'signature', fullRoles: ['parent'], examples: true });
  assert.ok(all.includes('kid: {"id":"k"'));
  assert.ok(!all.includes('"type":"other"'));
  const named = buildCatalogPrompt(catalog, { profile: 'signature', fullRoles: ['parent'], examples: ['other'] });
  assert.ok(named.split('\n').some(line => line.startsWith('other(label:')));
  assert.ok(named.includes('other: {"id":"o"'));
  assert.ok(!named.split('\n').includes('other -- Rarely needed.'));
});

test('the compact profile embeds only full roles and appends the same index block', () => {
  const prompt = buildCatalogPrompt(catalog, { fullRoles: ['other'], examples: false });
  const json = JSON.parse(prompt.split('\n').find(line => line.startsWith('{"actions"'))!) as { components: Record<string, unknown> };
  assert.deepEqual(Object.keys(json.components).sort(), ['other']);
  assert.ok(prompt.endsWith('bare -- Described only.\nkid -- A required child.\nopt -- An optional child.\nparent -- Group things.'));
});

test('index roles stay valid output, schemas are unchanged, and unknown full roles throw', () => {
  const before = JSON.stringify(exportCatalogJsonSchema(catalog));
  buildCatalogPrompt(catalog, { profile: 'signature', fullRoles: ['kid'] });
  assert.equal(JSON.stringify(exportCatalogJsonSchema(catalog)), before);
  const view = { version: '1' as const, catalog: { id: 'tiers', version: '1' }, surfaceId: 's', revision: 0, root: { id: 'p', type: 'parent', children: [{ id: 'o', type: 'opt', props: { label: 'Opt' } }] } };
  assert.ok(validateView(view, catalog).ok);
  assert.throws(() => buildCatalogPrompt(catalog, { fullRoles: ['nope'] }), { name: 'RangeError', message: 'fullRoles names nope, which is not in the catalog.' });
  assert.throws(() => buildCatalogPrompt(catalog, { fullRoles: ['map', 'kid', 'tile-map'] }), { message: 'fullRoles names map, tile-map, which are not in the catalog.' });
  assert.throws(() => buildCatalogPrompt(catalog, { fullRoles: 'parent' as unknown as string[] }), RangeError);
  // Without the option the prompt is byte-identical to listing every role in full.
  const every = Object.keys(catalog.components);
  assert.equal(buildCatalogPrompt(catalog, { profile: 'signature', fullRoles: every }), buildCatalogPrompt(catalog, { profile: 'signature' }));
  assert.equal(buildCatalogPrompt(catalog, { fullRoles: every }), buildCatalogPrompt(catalog));
});

test('a dashboard prompt with a few full roles is much smaller and still names every role', () => {
  const full = buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature', maxCharacters: 1e6 });
  const tiered = buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature', fullRoles: ['board', 'panel', 'stat', 'chart'], maxCharacters: 1e6 });
  assert.ok(tiered.length < full.length * 0.6, `${tiered.length} vs ${full.length}`);
  const lines = tiered.split('\n');
  const index = lines.slice(lines.indexOf('Also available (valid roles; read a role\'s full description before using it):') + 1);
  const named = (role: string): boolean => index.some(line => line.startsWith(`${role} -- `) || new RegExp(`(?:: |, )${role}(?: \\(|,|$)`, 'u').test(line));
  for (const role of Object.keys(liveDashboardCatalog.components)) assert.equal(lines.filter(line => line.startsWith(`${role}(`)).length + (named(role) ? 1 : 0), 1, role);
});

const grouped = createCatalog({ id: 'grouped', version: '1', components: {
  box: leaf('Hold things.', { family: 'Layout' }),
  wedge: leaf('Polar wedges.', { family: 'Charts', indexHint: 'polar area', summary: 'Category magnitudes as wedges.' }),
  bar: leaf('Bars.', { family: 'Charts' }),
  lone: leaf('First sentence that is deliberately much longer than eighty characters so it must be shortened. Second sentence.'),
  short: leaf('Short one. Then more.', { summary: 'Hand-written summary.' }),
} });

test('index roles are grouped by family with hints, and family-less roles get one shortened summary line', () => {
  const lines = buildCatalogPrompt(grouped, { profile: 'signature', fullRoles: ['box'] }).split('\n');
  const index = lines.slice(lines.findIndex(line => line.startsWith('Also available')) + 1);
  assert.deepEqual(index, [
    'Charts: bar, wedge (polar area)',
    'lone -- First sentence that is deliberately much longer than eighty characters so it...',
    'short -- Hand-written summary.',
  ]);
  assert.ok(index.every(line => line.length <= 90));
  const summaries = buildCatalogPrompt(grouped, { profile: 'signature', fullRoles: ['box'], indexStyle: 'summaries' }).split('\n');
  assert.ok(summaries.includes('wedge -- Category magnitudes as wedges.'));
  assert.ok(summaries.includes('bar -- Bars.'));
  assert.throws(() => buildCatalogPrompt(grouped, { fullRoles: ['box'], indexStyle: 'nope' as 'families' }), RangeError);
  // Index metadata never reaches the full-role descriptions.
  assert.ok(!buildCatalogPrompt(grouped).includes('polar area'));
  assert.throws(() => createCatalog({ id: 'x', version: '1', components: { box: leaf('x', { summary: 'two\nlines' }) } }), TypeError);
  assert.throws(() => createCatalog({ id: 'x', version: '1', components: { box: leaf('x', { family: 'f'.repeat(33) }) } }), TypeError);
  assert.throws(() => createCatalog({ id: 'x', version: '1', components: { box: leaf('x', { indexHint: ' ' }) } }), TypeError);
});

test('every published role carries a family and a short hand-written summary', () => {
  const style = { version: 8, sources: {}, layers: [] };
  const published = mcpAppCatalog(mediaCatalog(mapCatalog(answerBlocksCatalog(dashboardCatalog(initialCatalog)), { mapStyle: style }), { origins: ['https://www.example.com'] }), { resources: { guide: { uri: 'ui://guide', html: '<!doctype html><title>g</title>' } } });
  for (const [role, component] of Object.entries(published.components)) {
    assert.ok(component.family, role);
    assert.ok(component.summary && component.summary.length <= 80, role);
  }
  assert.deepEqual([...roleIndexNames].sort(), Object.keys(published.components).sort());
  const prompt = buildCatalogPrompt(published, { profile: 'signature', fullRoles: ['board', 'panel', 'stat'], maxCharacters: 1e6 });
  const index = prompt.slice(prompt.indexOf('Also available'));
  assert.ok(index.length < 4000, String(index.length));
});
