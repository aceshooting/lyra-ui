#!/usr/bin/env node
/** Verify the reviewed overlay against public component metadata and source type declarations. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { API } from 'typescript/sync';
import * as ts from 'typescript/ast';
import { createCatalogPropertyProof, createSchemaTypeProof } from './catalog-type-proof.mjs';
import { verifyTableAdapter } from './catalog-adapter-proof.mjs';
import { validateSchema } from '../dist/schema.js';
import { validateView } from '../dist/runtime.js';
import { dashboardCatalog, initialCatalog, mapCatalog, mcpAppCatalog, mediaCatalog } from '../dist/catalog.js';

const uiRoot = fileURLToPath(new URL('../../lyra-ui/', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('../../lyra-ui/custom-elements.json', import.meta.url), 'utf8'));
const declarations = manifest.modules.flatMap(module => (module.declarations ?? []).map(declaration => ({ ...declaration, module: module.path })));
const byName = new Map(declarations.map(declaration => [declaration.name, declaration]));
const configPath = fileURLToPath(new URL('./fixtures/tsconfig.catalog-proof.json', import.meta.url));
const api = new API({ cwd: uiRoot });
const snapshot = api.createSnapshot({ openProjects: [configPath] });
const project = snapshot.getConfiguredProject(configPath);
assert.ok(project, 'Component TypeScript project must load.');
const program = project.program;
const checker = project.checker;
try {
const classDeclarations = new Map();
for (const fileName of program.getSourceFileNames()) {
  const source = program.getSourceFile(fileName);
  if (!source) continue;
  if (!source.fileName.startsWith(uiRoot) || source.isDeclarationFile) continue;
  const visit = node => {
    if (ts.isClassDeclaration(node) && node.name) classDeclarations.set(node.name.text, node);
    node.forEachChild(visit);
  };
  visit(source);
}

function members(declaration, seen = new Set()) {
  if (!declaration || seen.has(declaration.name)) return [];
  seen.add(declaration.name);
  return [...(declaration.members ?? []), ...members(byName.get(declaration.superclass?.name), seen), ...(declaration.mixins ?? []).flatMap(mixin => members(byName.get(mixin.name), seen))];
}
function inherited(declaration, field, seen = new Set()) {
  if (!declaration || seen.has(declaration.name)) return [];
  seen.add(declaration.name);
  return [...(declaration[field] ?? []), ...inherited(byName.get(declaration.superclass?.name), field, seen)];
}
const { assignment, literals } = createSchemaTypeProof(project);
const proofSource = program.getSourceFile(fileURLToPath(new URL('./fixtures/catalog-proof-types.ts', import.meta.url)));
assert.ok(proofSource, 'Concrete catalog proof types must load.');
const concreteProof = createCatalogPropertyProof(project, proofSource);
const concreteProperties = new Set(['select.value', 'table.rows', 'table.columns', 'data-grid.data', 'data-grid.columns', 'filter-bar.value', 'pivot-table.data', 'data-view.rows']);
const typeProofs = [];

function schemaChecks(schema, name) {
  assert.ok(!validateSchema(null, schema).diagnostics.some(item => item.code === 'schema.invalid'), `${name}: malformed supported schema`);
  if (Object.hasOwn(schema, 'default')) assert.ok(validateSchema(schema.default, schema).ok, `${name}: schema default does not validate`);
  if ('anyOf' in schema) { schema.anyOf.forEach((child, index) => schemaChecks(child, `${name}.anyOf[${index}]`)); return; }
  if (schema.type === 'string' && !schema.enum) assert.ok(Number.isSafeInteger(schema.maxLength) && schema.maxLength <= 65536, `${name}: explicit string ceiling required`);
  if (schema.type === 'array') {
    assert.ok(Number.isSafeInteger(schema.maxItems) && schema.maxItems <= 2000, `${name}: explicit array ceiling required`);
    schemaChecks(schema.items, `${name}[]`);
  }
  if (['number', 'integer'].includes(schema.type)) assert.ok(Number.isFinite(schema.minimum) && Number.isFinite(schema.maximum), `${name}: explicit numeric range required`);
  if (schema.type === 'object') for (const [key, child] of Object.entries(schema.properties)) schemaChecks(child, `${name}.${key}`);
}
function sourceDefault(classNode, key, seen = new Set()) {
  if (seen.has(key)) return { known: false };
  seen.add(key);
  const declaration = classNode.members.find(member => member.name?.getText() === key && (ts.isPropertyDeclaration(member) || ts.isGetAccessorDeclaration(member)));
  if (!declaration) return { known: false };
  let expression = declaration.initializer;
  if (ts.isGetAccessorDeclaration(declaration)) {
    const statements = declaration.body?.statements;
    if (statements?.length !== 1 || !ts.isReturnStatement(statements[0])) return { known: false };
    const returned = statements[0].expression;
    if (returned && ts.isPropertyAccessExpression(returned) && returned.expression.kind === ts.SyntaxKind.ThisKeyword) return sourceDefault(classNode, returned.name.text, seen);
    expression = returned;
  }
  while (expression && (ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression) || ts.isParenthesizedExpression(expression))) expression = expression.expression;
  if (!expression) return { known: false };
  if (ts.isStringLiteral(expression)) return { known: true, value: expression.text };
  if (ts.isNumericLiteral(expression)) return { known: true, value: Number(expression.text) };
  if (expression.kind === ts.SyntaxKind.TrueKeyword) return { known: true, value: true };
  if (expression.kind === ts.SyntaxKind.FalseKeyword) return { known: true, value: false };
  if (expression.kind === ts.SyntaxKind.NullKeyword) return { known: true, value: null };
  return { known: false };
}
let properties = 0;
let verifiedTypes = 0;
let examples = 0;
let authoredDefaults = 0;
let usageGuides = 0;
let enumValues = 0;
// Overlay roles are proven exactly like built-in roles, each against the catalog that adds it.
const proofRegions = { geojson: { type: 'FeatureCollection', features: ['north', 'south'].map((code, x) => ({ type: 'Feature', properties: { code }, geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] } })) }, idProperty: 'code' };
const dashboard = mediaCatalog(mapCatalog(dashboardCatalog(), { mapStyle: { version: 8, sources: {}, layers: [] }, regions: proofRegions }), { origins: ['https://media.example.com'] });
const mediaAssets = mediaCatalog(initialCatalog, { assets: { hero: { src: '/media/hero.png', kind: 'image', alt: 'Hero diagram', filename: 'hero.png' } } });
const mcpApps = mcpAppCatalog(initialCatalog, { resources: { calc: { uri: 'ui://calc', title: 'Calculator', html: '<p>Calc</p>' } }, tools: ['calculate'] });
/** Generated shapes a reviewed adapter rebuilds into the component type; proven by their adapter output below. */
const adapterProperties = new Set(['map.choropleth']);
/** Properties typed `unknown` that accept any JSON; the schema checks above already bound depth, keys, items and strings. */
const jsonDataProperties = new Set(['json-viewer.data', 'geojson.data', 'openapi-viewer.spec']);
/** Generated-only inputs a reviewed adapter consumes and replaces with host properties; proven by running the adapter. */
/** The element property each role's shared `format` becomes; every other role gets a host-owned `valueFormatter`. */
const formatTargets = { chart: 'formatter', gauge: 'valueText', stat: 'value' };
const formatRoles = ['slider', 'bar-list', 'treemap', 'stat', 'chart', 'series-chart', 'donut-chart', 'radial-chart', 'radar-chart', 'horizontal-bar', 'sankey', 'chord', 'funnel',
  'tile-map', 'heatmap', 'radial-bar', 'category-bar', 'gauge', 'budget-meter', 'number-ticker', 'time-range'];
const adapterInputs = new Map(formatRoles.map(role => [`${role}.format`, component => {
  const property = `${role}.format`;
  const target = formatTargets[role] ?? 'valueFormatter';
  const base = role === 'gauge' || role === 'stat' ? { label: 'Proof', value: 80 } : { label: 'Proof' };
  const prepared = component.prepareProperties({ ...base, format: { style: 'unit', unit: 'percent' } }, { locale: 'en' });
  assert.equal(Object.hasOwn(prepared, 'format'), false, `${property}: adapter must consume the generated format`);
  const shown = prepared[target];
  if (typeof shown === 'function') {
    assert.ok(component.hostProperties.includes(target), `${property}: formatter must be host-owned`);
    assert.equal(role === 'chart' ? shown({ value: 80, surface: 'tick' }) : shown(80, 'value'), '80%', `${property}: adapter formats through Intl`);
  } else assert.equal(shown, '80%', `${property}: adapter formats through Intl`);
  assert.throws(() => component.prepareProperties({ ...base, format: { style: 'currency' } }, { locale: 'en' }), `${property}: currency needs a currency`);
  return { property, mode: 'adapter-input' };
}]));
// A stat takes a number as well as stored text; its adapter shows either as the element's string value.
adapterInputs.set('stat.value', component => {
  assert.deepEqual(component.properties.value.anyOf.map(entry => entry.type), ['string', 'number']);
  assert.equal(component.prepareProperties({ label: 'Proof', value: '12' }, { locale: 'en' }).value, '12');
  assert.equal(component.prepareProperties({ label: 'Proof', value: 1234.5 }, { locale: 'en' }).value, '1,234.5');
  return { property: 'stat.value', mode: 'adapter-input' };
});
// The renderer consumes this closed layout vocabulary before assigning widget properties.
adapterInputs.set('panel.span', component => {
  assert.equal(component.tag, 'lr-widget');
  assert.deepEqual(component.properties.span, { anyOf: [{ type: 'integer', minimum: 1, maximum: 2 }, { type: 'string', enum: ['full'] }] });
  return { property: 'panel.span', mode: 'renderer-layout' };
});
// The grid's initial sort is generated as a column field and direction and reaches lr-data-grid as its controlled `sort`.
for (const key of ['sortKey', 'sortDir']) adapterInputs.set(`data-grid.${key}`, component => {
  const property = `data-grid.${key}`;
  assert.ok(component.hostProperties.includes('sort') && component.initialProperties.includes('sort'), `${property}: sort must be a host-owned initial property`);
  const prepared = component.prepareProperties({ label: 'Proof', columns: [{ field: 'c0', label: 'A' }], data: [], sortKey: 'c0', sortDir: 'desc' }, { locale: 'en' });
  assert.deepEqual(prepared.sort, [{ id: 'c0', desc: true }], `${property}: adapter maps the initial sort`);
  assert.equal(Object.hasOwn(prepared, 'sortKey') || Object.hasOwn(prepared, 'sortDir'), false, `${property}: adapter must consume the generated sort`);
  assert.equal(Object.hasOwn(component.prepareProperties({ label: 'Proof', columns: [{ field: 'c0', label: 'A' }], data: [], sortKey: 'c9' }, { locale: 'en' }), 'sort'), false, `${property}: an unknown column is ignored`);
  return { property, mode: 'adapter-input' };
});
// A series-chart's gutter and label cap are generated inputs the adapter turns into the chart's host-owned axis `config`.
for (const key of ['valueAxisGutter', 'maxLabels']) adapterInputs.set(`series-chart.${key}`, component => {
  const property = `series-chart.${key}`;
  assert.ok(component.hostProperties.includes('config'), `${property}: axis config must be host-owned`);
  const props = { label: 'Proof', labels: ['A'], datasets: [{ label: 'S', data: [1] }], valueAxisGutter: 64, maxLabels: 4 };
  const prepared = component.prepareProperties(props, { locale: 'en' });
  assert.equal(Object.hasOwn(prepared, 'valueAxisGutter') || Object.hasOwn(prepared, 'maxLabels'), false, `${property}: adapter must consume the generated input`);
  const scales = prepared.config.options.scales;
  const scale = { width: 10 };
  scales.y.afterFit(scale);
  assert.equal(scale.width, 64, `${property}: the gutter is the least value-axis width`);
  assert.deepEqual(scales.x.ticks, { autoSkip: true, maxTicksLimit: 4 }, `${property}: the cap thins category labels`);
  assert.equal(Object.hasOwn(component.prepareProperties({ ...props, valueAxisGutter: 'auto', maxLabels: 'auto' }, { locale: 'en' }), 'config'), false, `${property}: auto keeps the chart's own sizing`);
  return { property, mode: 'adapter-input' };
});
// A reviewed media-card asset id resolves through the host adapter to src, kind and filename.
adapterInputs.set('media-card.asset', component => {
  assert.ok(['src', 'kind', 'filename'].every(name => component.hostProperties.includes(name)), 'media-card.asset: host properties must declare src, kind and filename');
  const prepared = component.prepareProperties({ asset: 'hero' }, { locale: 'en' });
  assert.equal(Object.hasOwn(prepared, 'asset'), false, 'media-card.asset: adapter must consume asset');
  assert.equal(prepared.src, '/media/hero.png', 'media-card.asset: adapter resolves reviewed src');
  assert.equal(prepared.kind, 'image', 'media-card.asset: adapter resolves reviewed kind');
  assert.throws(() => component.prepareProperties({ asset: 'missing' }, { locale: 'en' }), 'media-card.asset: unknown asset fails closed');
  return { property: 'media-card.asset', mode: 'adapter-input' };
});
// An MCP app picks one allowlisted resource id and optional bounded scalar input; the adapter constructs resource/protocol/hostCapabilities.
for (const key of ['app', 'input']) adapterInputs.set(`mcp-app.${key}`, component => {
  const property = `mcp-app.${key}`;
  assert.ok(['resource', 'protocol', 'hostCapabilities'].every(name => component.hostProperties.includes(name)), `${property}: host properties must declare resource, protocol and hostCapabilities`);
  const prepared = component.prepareProperties({ app: 'calc', label: 'Calc', input: { x: 1 } }, { locale: 'en' });
  assert.equal(Object.hasOwn(prepared, 'app') || Object.hasOwn(prepared, 'input'), false, `${property}: adapter must consume generated app/input`);
  assert.equal(prepared.resource.uri, 'ui://calc', `${property}: adapter resolves reviewed resource`);
  assert.throws(() => component.prepareProperties({ app: 'unknown', label: 'Calc' }, { locale: 'en' }), `${property}: unknown app fails closed`);
  return { property, mode: 'adapter-input' };
});
/** Members a reviewed adapter consumes from a collection and replaces before the component sees it, with the members it always supplies. */
const adapterMembers = new Map([
  ...['series-chart', 'chart', 'radar-chart', 'bubble-chart', 'horizontal-bar'].map(role => [`${role}.datasets`, { remove: ['variant'], supplies: [] }]),
  ['tracker.categories', { remove: ['variant'], supplies: ['color'] }],
]);
function adapterProofSchema(property, schema) {
  const members = adapterMembers.get(property);
  if (!members) return schema;
  const { items } = schema;
  assert.ok(members.remove.every(key => items.properties[key]), `${property}: adapter members must remain explicit serialized fields`);
  return { ...schema, items: { ...items,
    properties: Object.fromEntries(Object.entries(items.properties).filter(([key]) => !members.remove.includes(key))),
    required: [...new Set([...(items.required ?? []), ...members.supplies])],
  } };
}
function verifyChoroplethAdapter(component) {
  const layer = component.prepareProperties({ label: 'Proof', choropleth: { values: { north: 1, south: 3 } } }).choropleth;
  assert.equal(typeof layer.sourceId, 'string', 'map.choropleth: adapter sourceId');
  assert.equal(layer.geojson.type, 'FeatureCollection', 'map.choropleth: adapter geojson');
  assert.ok(layer.geojson.features.every(feature => typeof feature.properties[layer.field] === 'number'), 'map.choropleth: adapter field values');
  assert.ok(layer.stops.length > 0 && layer.stops.every(([value, color], index, all) => Number.isFinite(value) && typeof color === 'string' && (index === 0 || value > all[index - 1][0])), 'map.choropleth: ascending stops');
  assert.throws(() => component.prepareProperties({ label: 'Proof', choropleth: { values: { east: 1 } } }), 'map.choropleth: undeclared regions fail closed');
  return { property: 'map.choropleth', mode: 'adapter-output' };
}
const proven = [
  ...Object.entries(initialCatalog.components).map(([role, component]) => [role, component, initialCatalog]),
  ...Object.entries(dashboard.components).filter(([role]) => !Object.hasOwn(initialCatalog.components, role)).map(([role, component]) => [role, component, dashboard]),
  ['media-card', mediaAssets.components['media-card'], mediaAssets],
  ['mcp-app', mcpApps.components['mcp-app'], mcpApps],
];
for (const [role, component, catalog] of proven) {
  for (const field of ['description', 'useWhen', 'documentation']) if (component[field] !== undefined) assert.ok(typeof component[field] === 'string' && component[field].trim().length > 0 && component[field].length <= 2048, `${role}: invalid ${field}`);
  if (component.useWhen) usageGuides++;
  if (component.minimumBlockSize) assert.match(component.minimumBlockSize, /^(?:[1-9]\d*(?:\.\d+)?|0\.\d+)(?:rem|em|px)$/, `${role}: invalid reserved block size`);
  for (const [key, schema] of Object.entries(component.properties)) schemaChecks(schema, `${role}.${key}`);
  for (const example of component.examples ?? []) {
    assert.equal(example.type, role, `${role}: example role mismatch`);
    const checked = validateView({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'catalog-example', revision: 0, root: example }, catalog);
    assert.ok(checked.ok, `${role}: example fails runtime validation: ${JSON.stringify(checked.diagnostics)}`);
    examples++;
  }
  if (!component.tag.includes('-')) {
    assert.ok(['div', 'p', 'h2', 'form'].includes(component.tag), `${role}: unreviewed native tag`);
    const nativeProperties = component.tag === 'form' ? { ariaLabel: 'string' } : {};
    for (const [key, schema] of Object.entries(component.properties)) {
      assert.ok(Object.hasOwn(nativeProperties, key), `${role}.${key}: unreviewed native property`);
      assert.equal(schema.type, nativeProperties[key], `${role}.${key}: unreviewed native property type`);
    }
    for (const event of component.events ?? []) assert.ok(component.tag === 'form' && event === 'submit', `${role}: unreviewed native event`);
    continue;
  }
  const declaration = declarations.find(candidate => candidate.tagName === component.tag);
  assert.ok(declaration, `${role}: unknown component tag`);
  const fields = new Map(members(declaration).filter(member => member.kind === 'field' && !['private', 'protected'].includes(member.privacy)).reverse().map(member => [member.name, member]));
  const classNode = classDeclarations.get(declaration.name);
  assert.ok(classNode, `${role}: public class must resolve`);
  if (role === 'select') {
    assert.deepEqual(sourceDefault(classNode, 'multiple'), { known: true, value: false }, 'The concrete select proof requires the actual single-selection default.');
    assert.equal(component.prepareProperties, undefined, 'A select adapter requires a separately reviewed concrete mode.');
  }
  const classType = checker.getTypeAtLocation(classNode);
  // A schema property may reach the element under another name.
  const memberName = key => component.elementProperties && Object.hasOwn(component.elementProperties, key) ? component.elementProperties[key] : key;
  // A deprecated member warns in the reader's console on every render.
  const assertCurrent = key => {
    const reason = fields.get(memberName(key))?.deprecated;
    assert.ok(!reason, `${role}.${key}: writes the deprecated ${component.tag}.${memberName(key)}; map it with elementProperties (${reason})`);
  };
  for (const [key, schema] of Object.entries(component.properties)) {
    if (jsonDataProperties.has(`${role}.${key}`)) {
      const symbol = checker.getPropertyOfType(checker.getTypeAtLocation(classDeclarations.get(declaration.name)), key);
      assert.ok(symbol, `${role}.${key}: component property type must resolve`);
      assert.equal(checker.typeToString(checker.getTypeOfSymbolAtLocation(symbol, symbol.valueDeclaration?.resolve(project) ?? classNode)), 'unknown', `${role}.${key}: reviewed JSON data must target an unknown-typed property`);
      typeProofs.push({ property: `${role}.${key}`, mode: 'bounded-json-data' }); properties++; verifiedTypes++; continue;
    }
    if (adapterInputs.has(`${role}.${key}`)) { typeProofs.push(adapterInputs.get(`${role}.${key}`)(component)); properties++; continue; }
    const member = fields.get(memberName(key));
    // ariaLabel is the standard Element ARIA reflection of the host aria-label attribute; the type proof below resolves it on the element type.
    assert.ok(member || (key === 'ariaLabel' && schema.type === 'string'), `${role}.${key}: not a public component property`);
    assertCurrent(key);
    properties++;
    const propertySymbol = checker.getPropertyOfType(classType, memberName(key));
    assert.ok(propertySymbol, `${role}.${key}: component property type must resolve`);
    const propertyType = checker.getTypeOfSymbolAtLocation(propertySymbol, propertySymbol.valueDeclaration?.resolve(project) ?? classNode);
    const checkedType = assignment(adapterProofSchema(`${role}.${key}`, schema), propertyType, classNode);
    const property = `${role}.${key}`;
    if (adapterProperties.has(property)) { typeProofs.push(verifyChoroplethAdapter(component)); verifiedTypes++; continue; }
    const proof = concreteProperties.has(property) ? concreteProof(property, schema) : checkedType;
    assert.equal(proof.status, 'verified', `${property}: ${proof.status}: ${proof.reason}`);
    if (concreteProperties.has(property)) typeProofs.push({ property,
      mode: property === 'table.columns' || property === 'data-grid.columns' ? 'adapter-shape-and-concrete-component' : 'concrete-component',
      rawGenericStatus: checkedType.status,
    });
    verifiedTypes++;
    if (Object.hasOwn(schema, 'default')) {
      authoredDefaults++;
      const raw = member.default;
      let componentDefault;
      if (typeof raw === 'string' && /^'[^'\\]*'$/.test(raw)) componentDefault = raw.slice(1, -1);
      else try { componentDefault = JSON.parse(raw); } catch {
        const source = sourceDefault(classNode, memberName(key));
        assert.ok(source.known, `${role}.${key}: component default is not a comparable literal or a direct accessor-backed literal.`);
        componentDefault = source.value;
      }
      assert.deepEqual(schema.default, componentDefault, `${role}.${key}: declared default differs from component metadata`);
    }
    if (schema.enum) {
      const symbol = checker.getPropertyOfType(classType, memberName(key));
      assert.ok(symbol, `${role}.${key}: property type must resolve`);
      const type = checker.getTypeOfSymbolAtLocation(symbol, symbol.valueDeclaration?.resolve(project) ?? classNode);
      const allowed = literals(type);
      if (allowed) for (const value of schema.enum) {
        assert.ok(allowed.includes(value), `${role}.${key}: unsupported enum value ${String(value)}`);
        enumValues++;
      }
    }
  }
  for (const hostKey of component.hostProperties ?? []) {
    assert.ok(fields.has(memberName(hostKey)), `${role}: hostProperty ${hostKey} is not a public component property`);
    assertCurrent(hostKey);
  }
  for (const ownedKey of component.hostOwned ?? []) {
    assert.ok(fields.has(memberName(ownedKey)) || (ownedKey === 'ariaLabel' && component.properties[ownedKey]?.type === 'string'), `${role}: hostOwned ${ownedKey} is not a public component property`);
  }
  for (const [key, binding] of Object.entries(component.bindings ?? {})) {
    assert.ok(fields.has(memberName(binding.property)), `${role}: binding ${key} target property ${binding.property} is not a public component property`);
    assertCurrent(binding.property);
  }
  if (component.prepareProperties) {
    for (const example of component.examples ?? []) {
      const prepared = component.prepareProperties(example.props ?? {}, { locale: 'en' });
      for (const outKey of Object.keys(prepared)) {
        assert.ok(Object.hasOwn(component.properties, outKey) || component.hostProperties?.includes(outKey), `${role}: prepareProperties returned undeclared property ${outKey}`);
        assert.ok(fields.has(memberName(outKey)) || (outKey === 'ariaLabel' && component.properties[outKey]?.type === 'string'), `${role}: prepareProperties returned non-public property ${outKey}`);
        assertCurrent(outKey);
      }
    }
  }
  const events = new Set(inherited(declaration, 'events').map(event => event.name));
  for (const event of [...(component.events ?? []), ...Object.values(component.bindings ?? {}).map(binding => binding.event)]) assert.ok(events.has(event) || (role === 'button' && event === 'click'), `${role}: unlisted event ${event}`);
  const slots = new Set(inherited(declaration, 'slots').map(slot => slot.name ?? ''));
  for (const slot of component.slots ?? []) assert.ok(slots.has(slot), `${role}: unlisted slot ${slot}`);
  assert.equal(typeof component.load, 'function', `${role}: missing granular loader`);
  assert.ok(component.load.toString().includes(`@aceshooting/lyra-ui/components/${component.tag}.js`), `${role}: loader must reference its trusted granular entry`);
  await readFile(path.join(uiRoot, 'llms/components', `${component.tag}.md`), 'utf8');
}
for (const property of [...concreteProperties, ...adapterInputs.keys(), ...jsonDataProperties]) assert.ok(typeProofs.some(proof => proof.property === property), `${property}: stale concrete proof`);
assert.equal(Object.hasOwn(initialCatalog.components.select.properties, 'multiple'), false, 'The select proof applies only to the single-selection catalog.');
const adapterProof = verifyTableAdapter(initialCatalog.components.table, validateSchema);
console.log(JSON.stringify({ roles: Object.keys(initialCatalog.components).length, overlayRoles: proven.length - Object.keys(initialCatalog.components).length, properties, verifiedTypes, enumValues, authoredDefaults, examples, usageGuides, typeProofs, adapterProof }, null, 2));

} finally { snapshot.dispose(); api.close(); }
