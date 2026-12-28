import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, initialCatalog, subsetCatalog } from './catalog.js';
import { assertComponentContentPolicy, isReviewedUrl, validateContentProperties, validateNavigationDestination } from './content-admission.js';
import * as admission from './json-admission.js';
const { jsonEqual } = admission;
import { snapshotJson, validateSchema } from './schema.js';
import { validateView } from './runtime.js';
import type { JsonValue, LyraGenCatalog, LyraGenComponent, LyraGenFieldPolicy, LyraGenNode, LyraGenSchema } from './types.js';

const field: LyraGenNode = { id: 'secret', type: 'input', props: { label: 'Verification code', value: '' }, bindings: { value: '/code' } };
const view = (catalog: LyraGenCatalog, root = field, surfaceId = 'checkout') => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId, revision: 0, root });
const sensitiveCatalog = (fieldPolicy?: LyraGenFieldPolicy) => createCatalog({ id: 'policy', version: '1', components: { input: { ...initialCatalog.components['input']!, fieldPurpose: 'one-time-code' } }, ...(fieldPolicy ? { fieldPolicy } : {}) } as LyraGenCatalog);

test('sensitive collecting roles require an exact scoped trusted approval', () => {
  assert.equal(validateView(view(sensitiveCatalog()), sensitiveCatalog()).ok, false);
  const approval = { surfaceId: 'checkout', node: field, purpose: 'one-time-code' as const, allowSensitive: true };
  const catalog = sensitiveCatalog({ approvedFields: [approval] });
  assert.equal(validateView(view(catalog), catalog).ok, true);
  for (const candidate of [view(catalog, field, 'other'), view(catalog, { ...field, id: 'other' }), view(catalog, { ...field, props: { ...field.props, label: 'Another request' } }), view(catalog, { ...field, bindings: { value: '/other' } })]) assert.equal(validateView(candidate, catalog).ok, false);
  const denied = sensitiveCatalog({ approvedFields: [{ ...approval, allowSensitive: false }] });
  assert.equal(validateView(view(denied), denied).ok, false);
});

test('general fields remain compatible; strict approval prevents unreviewed collection', () => {
  assert.equal(validateView(view(initialCatalog), initialCatalog).ok, true);
  const catalog = createCatalog({ ...initialCatalog, fieldPolicy: { requireApprovedFields: true, approvedFields: [{ surfaceId: 'checkout', node: field, purpose: 'general' }] } } as LyraGenCatalog);
  assert.equal(validateView(view(catalog), catalog).ok, true);
  assert.equal(validateView(view(catalog, { ...field, props: { label: 'Unreviewed' } }), catalog).ok, false);
  const narrowed = subsetCatalog(catalog, ['input']);
  assert.equal(narrowed.ok, true);
  if (narrowed.ok) assert.equal(validateView(view(narrowed.value, { ...field, id: 'unreviewed' }), narrowed.value).ok, false);
});

test('a model cannot add purpose, approvals or URL permissions to its document', () => {
  const catalog = sensitiveCatalog();
  assert.equal(validateView({ ...view(catalog), fieldPolicy: { allowSensitive: true } }, catalog).ok, false);
  assert.equal(validateView(view(catalog, { ...field, fieldPurpose: 'general' } as LyraGenNode), catalog).ok, false);
});

test('custom URL properties require explicit media origin policy and navigation stays action-only', () => {
  const definition = { id: 'media', version: '1', components: { image: { tag: 'img', properties: { src: { type: 'string' as const } } } } };
  assert.throws(() => createCatalog(definition), /sink/i);
  const catalog = createCatalog({ ...definition, components: { image: { ...definition.components.image, urlSinks: { src: { kind: 'media', origins: ['https://media.example'] } } } } } as LyraGenCatalog);
  const image = (src: string): LyraGenNode => ({ id: 'image', type: 'image', props: { src } });
  assert.equal(validateView(view(catalog, image('https://media.example/photo.png')), catalog).ok, true);
  for (const src of ['https://other.example/photo.png', 'https://media.example.evil.test/a', '//media.example/a', 'data:image/png;base64,AAAA', 'javascript:alert(1)', 'https://user:pass@media.example/a', 'https://media.example/a\n', 'https://media.example/a\u202e']) assert.equal(validateView(view(catalog, image(src)), catalog).ok, false, src);
  assert.throws(() => createCatalog({ id: 'link', version: '1', components: { link: { tag: 'a', properties: { href: { type: 'string' } } } } }), /navigation|sink/i);
});


test('machine-readable secret hints require purpose approval even on a general custom role', () => {
  const catalog = createCatalog({ id: 'hints', version: '1', components: { input: { tag: 'input', properties: { type: { type: 'string' }, autocomplete: { type: 'string' } }, fieldPurpose: 'general' } } });
  const cases: Readonly<Record<string, JsonValue>>[] = [{ type: 'password' }, { type: 'PASSWORD' }, { autocomplete: 'section-checkout one-time-code' }, { autocomplete: 'cc-number' }, { autocomplete: 'new-password' }];
  for (const props of cases) assert.equal(validateView(view(catalog, { id: 'secret', type: 'input', props }), catalog).ok, false);
  const native = createCatalog({ ...catalog, fieldPolicy: { requireApprovedFields: true }, components: { input: { tag: 'input', properties: {} } } });
  assert.equal(validateView(view(native, { id: 'plain', type: 'input' }), native).ok, false);
});

test('all declared sensitive purposes require their own matching scoped opt-in', () => {
  for (const purpose of ['password', 'one-time-code', 'payment-card', 'secret'] as const) {
    const catalog = createCatalog({ id: 'sensitive', version: '1', components: { input: { ...initialCatalog.components['input']!, fieldPurpose: purpose } } });
    assert.equal(validateView(view(catalog), catalog).ok, false);
    const approved = createCatalog({ ...catalog, fieldPolicy: { approvedFields: [{ surfaceId: 'checkout', node: field, purpose, allowSensitive: true }] } });
    assert.equal(validateView(view(approved), approved).ok, true);
    const wrong = createCatalog({ ...catalog, fieldPolicy: { approvedFields: [{ surfaceId: 'checkout', node: field, purpose: 'general', allowSensitive: true }] } });
    assert.equal(validateView(view(wrong), wrong).ok, false);
  }
});

test('sink declarations reject wildcards, insecure origins, URL lists and state bindings', () => {
  const component = { tag: 'img', properties: { src: { type: 'string' as const } } };
  const definition = (origins: readonly string[]): LyraGenCatalog => ({ id: 'media', version: '1', components: { image: { ...component, urlSinks: { src: { kind: 'media', origins } } } } });
  for (const origins of [[], ['*'], ['https://*.example'], ['http://media.example'], ['https://media.example/path'], ['https://media.example/']]) assert.throws(() => createCatalog(definition(origins)));
  const catalog = createCatalog(definition(['https://media.example']));
  assert.equal(validateContentProperties({ src: 'https://other.example/stolen' }, catalog.components['image']!).length, 1);
  const bound = { ...catalog, components: { image: { ...catalog.components['image']!, bindings: { src: { event: 'change', property: 'src' } } } } };
  assert.throws(() => createCatalog(bound), /binding/);
  assert.equal(validateView(view(bound, { id: 'image', type: 'image', bindings: { src: '/url' } }), bound).ok, false);
  assert.throws(() => createCatalog({ id: 'nested', version: '1', components: { image: { tag: 'example-image', properties: { images: { type: 'array', items: { type: 'object', properties: { src: { type: 'string' } } } } } } } }), /Nested/);
});

test('navigation helper returns a canonical visible destination without granting navigation', () => {
  const policy = { origins: ['https://docs.example'] };
  const result = validateNavigationDestination('https://docs.example:443/a/../guide', policy);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value, 'https://docs.example/guide');
  assert.equal(validateNavigationDestination('https://other.example/guide', policy).ok, false);
  assert.equal(validateContentProperties({ href: 'https://docs.example/guide' }, { tag: 'a', properties: {} }).length, 1);
});

test('host approvals are immutable and ambiguous duplicate scopes are refused', () => {
  const approval = { surfaceId: 'checkout', node: field, purpose: 'one-time-code' as const, allowSensitive: true };
  const catalog = sensitiveCatalog({ approvedFields: [approval] });
  assert.equal(Object.isFrozen(catalog.fieldPolicy?.approvedFields?.[0]?.node.props), true);
  assert.throws(() => sensitiveCatalog({ approvedFields: [approval, approval] }), /scope/);
});


test('adapted sensitive control hints cannot turn a general role into a secret collector', () => {
  const component = { tag: 'input', properties: {}, fieldPurpose: 'general' as const };
  for (const props of [{ type: 'PASSWORD' }, { autocomplete: 'one-time-code' }, { autoComplete: 'cc-number' }]) assert.ok(validateContentProperties(props, component).some(issue => issue.code === 'content.field'));
  assert.equal(validateContentProperties({ type: 'password' }, { ...component, fieldPurpose: 'password' }).length, 0);
});


test('shallow-frozen host registries cannot retain mutable approval references', () => {
  const mutable = { id: 'field', type: 'input', props: { label: 'Reviewed' } };
  const catalog = createCatalog({ ...initialCatalog, fieldPolicy: Object.freeze({ requireApprovedFields: true, approvedFields: [{ surfaceId: 'checkout', node: mutable, purpose: 'general' as const }] }) });
  mutable.props.label = 'Changed';
  assert.equal(catalog.fieldPolicy?.approvedFields?.[0]?.node.props?.['label'], 'Reviewed');
  assert.equal(validateView(view(catalog, mutable), catalog).ok, false);
});

test('createCatalog freezes policy data below an already frozen component shell', () => {
  const origins = ['https://media.example'];
  const component = Object.freeze({ tag: 'img', properties: { src: { type: 'string' }, alt: { type: 'string' } }, urlSinks: { src: { kind: 'media', origins } } });
  createCatalog({ id: 'frozen-shell', version: '1', components: { image: component } } as unknown as LyraGenCatalog);
  assert.equal(Object.isFrozen(origins), true);
  assert.equal(Object.isFrozen(component.urlSinks.src), true);
});

test('the field policy is read once and its snapshot is what gets validated', () => {
  let reads = 0;
  const definition = { id: 'policy-read', version: '1', components: { input: initialCatalog.components['input']! }, get fieldPolicy() { return reads++ === 0 ? { approvedFields: 'not-an-array' } : { requireApprovedFields: true }; } };
  assert.throws(() => createCatalog(definition as unknown as LyraGenCatalog), TypeError);
  assert.throws(() => createCatalog({ id: 'policy-array', version: '1', components: { input: initialCatalog.components['input']! }, fieldPolicy: [] } as unknown as LyraGenCatalog), TypeError);
  assert.throws(() => createCatalog({ id: 'policy-null-entry', version: '1', components: { input: initialCatalog.components['input']! }, fieldPolicy: { approvedFields: [null] } } as unknown as LyraGenCatalog), TypeError);
});

test('reviewed URLs refuse encoded dot segments, bidi controls, empty userinfo and oversized values', () => {
  for (const value of ['/a/%2e%2e/b', '/a/%2E./b', '/a/.%2e', '/a/%2e/b', '/files/\u202eexe.png', 'https://media.example/a/%2e%2e/b', 'https://media.example/a/../b']) assert.equal(isReviewedUrl(value), false, value);
  assert.equal(isReviewedUrl('/a/b%2ec/d'), true);
  const policy = { origins: ['https://media.example'] };
  assert.equal(validateNavigationDestination('https://@media.example/x', policy).ok, false);
  assert.equal(validateNavigationDestination(`https://media.example/${'a'.repeat(3000)}`, policy).ok, false);
  assert.equal(validateNavigationDestination('https://media.example/x', policy).ok, true);
});

test('open-map URL inspection fails closed past its bounds and on cyclic schemas', () => {
  let schema = { type: 'object', properties: {}, additionalProperties: { type: 'string' } } as unknown as LyraGenSchema;
  let value: JsonValue = { href: 'https://evil.example' };
  for (let level = 0; level < 40; level++) {
    schema = { anyOf: [{ type: 'object', properties: { n: schema } }] } as LyraGenSchema;
    value = { n: value };
  }
  const component = { tag: 'div', properties: { data: schema } } as unknown as LyraGenComponent;
  assert.ok(validateContentProperties({ data: value }, component).some(item => item.code === 'content.url-profile'));
  const cyclic: { type: 'object'; properties: Record<string, unknown> } = { type: 'object', properties: {} };
  cyclic.properties['self'] = cyclic;
  assert.throws(() => assertComponentContentPolicy({ tag: 'div', properties: { data: cyclic } } as unknown as LyraGenComponent), TypeError);
});

test('JSON equality and admission treat negative zero as zero, like a JSON round trip', () => {
  assert.equal(jsonEqual(-0, 0), true);
  assert.equal(jsonEqual([-0], [0]), true);
  assert.equal(jsonEqual({ a: -0 }, { a: 0 }), true);
  assert.equal(jsonEqual([1, 2], { 0: 1, 1: 2 }), false);
  const admitted = snapshotJson({ value: -0 });
  assert.equal(admitted.ok && Object.is((admitted.value as { value: number }).value, 0), true);
});

test('a schema validated under many different limits keeps a bounded number of compiled entries', () => {
  const schema = Object.freeze({ type: 'string', maxLength: 8 }) as LyraGenSchema;
  for (let bytes = 100; bytes < 140; bytes++) assert.equal(validateSchema('ok', schema, { maxBytes: bytes }).ok, true);
  const entries = (admission as { compiledSchemaEntries?: (schema: object) => number }).compiledSchemaEntries?.(schema) ?? Infinity;
  assert.ok(entries <= 8, String(entries));
});

/** Sets allocated while `work` runs: a machine-independent measure of the per-value policy work. */
function weakSetsDuring(work: () => void): number {
  const original = globalThis.WeakSet;
  let count = 0;
  globalThis.WeakSet = new Proxy(original, { construct(target, args, self) { count++; return Reflect.construct(target, args, self) as object; } });
  try { work(); } finally { globalThis.WeakSet = original; }
  return count;
}

test('checking a value again against a frozen schema does not walk the schema again', () => {
  const catalog = createCatalog({ id: 'work', version: '1', components: { item: { tag: 'p', properties: {
    title: { type: 'string' },
    rows: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' } } } },
  } } } } as LyraGenCatalog);
  const component = catalog.components['item']!;
  const props = { title: 'A', rows: [{ name: 'B' }] };
  assert.deepEqual(validateContentProperties(props, component), []);
  assert.equal(validateSchema('A', component.properties['title']!).ok, true);
  assert.equal(weakSetsDuring(() => { for (let index = 0; index < 100; index++) validateContentProperties(props, component); }), 0);
  assert.equal(weakSetsDuring(() => { for (let index = 0; index < 100; index++) validateSchema('A', component.properties['title']!); }), 0);
});

test('a remembered schema verdict never hides a nested URL added to a schema that can still change', () => {
  const inner: { type: 'object'; properties: Record<string, LyraGenSchema> } = { type: 'object', properties: {} };
  // Frozen at the top only: what lies below can still change.
  const component = { tag: 'div', properties: { data: Object.freeze({ type: 'array', items: inner }) } } as unknown as LyraGenComponent;
  assert.deepEqual(validateContentProperties({ data: [] }, component), []);
  inner.properties['href'] = { type: 'string' };
  assert.ok(validateContentProperties({ data: [] }, component).some(item => item.code === 'content.url-profile'));
});

test('the single steps of the admission stay private to the package', async () => {
  const steps = ['assertComponentContentPolicy', 'validateContentProperties', 'isContentUrlProperty', 'snapshotFieldPolicy', 'validateFieldPurpose', 'copyDashboardJson'];
  for (const entry of [await import('./index.js'), await import('./content-policy.js'), await import('./persistence.js')])
    assert.deepEqual(steps.filter(name => name in entry), []);
  assert.deepEqual(Object.keys(await import('./content-policy.js')).sort(), ['isReviewedUrl', 'validateNavigationDestination']);
});

test('only declared display data may hold URL-named map keys', () => {
  const map: LyraGenSchema = { type: 'object', properties: {}, additionalProperties: { type: 'string' }, maxProperties: 8, propertyNames: { maxLength: 32 } };
  const role = (extra: Partial<LyraGenComponent>): LyraGenComponent => ({ tag: 'x-viewer', properties: { data: map, other: map }, ...extra });
  const codes = (component: LyraGenComponent, props: Record<string, unknown>) => validateContentProperties(props, component).map(item => `${item.code} ${item.path}`);
  for (const key of ['url', 'href', 'src', 'action']) {
    const value = { [key]: 'https://api.example' };
    assert.deepEqual(codes(role({ displayData: ['data'] }), { data: value }), [], key);
    assert.deepEqual(codes(role({ displayData: ['data'] }), { other: value }), ['content.url-profile /props/other'], key);
    assert.deepEqual(codes(role({}), { data: value }), ['content.url-profile /props/data'], key);
  }
  assert.ok(codes(role({ displayData: ['src'] }), { src: 'https://evil.example/a.png' }).length > 0, 'a URL property itself is never exempt');
  const create = (component: LyraGenComponent) => createCatalog({ id: 'display', version: '1', components: { viewer: component } });
  assert.doesNotThrow(() => create(role({ displayData: ['data'] })));
  const media = { properties: { data: map, src: { type: 'string' } }, urlSinks: { src: { kind: 'media', origins: ['https://media.example'] } } } as Partial<LyraGenComponent>;
  for (const bad of [
    { displayData: 'data' as never }, { displayData: ['data', 'data'] }, { displayData: ['missing'] }, { displayData: [1] as never },
    { displayData: ['data'], bindings: { data: { event: 'change', property: 'data' } } }, { ...media, displayData: ['src'] },
    { displayData: ['data'], properties: { data: { type: 'object', properties: { href: { type: 'string' } } } } },
  ] as Partial<LyraGenComponent>[]) assert.throws(() => create(role(bad)), TypeError, JSON.stringify(bad));
});
