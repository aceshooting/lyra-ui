import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { diffPublicApi, minimumRequiredBump, normalizePublicApi, readPackageApi } from './public-api-diff.mjs';

function snapshot(source, route = { types: './dist/sample.d.ts', default: './dist/sample.js' }, files = {}) {
  const declarations = { 'dist/sample.d.ts': source, ...files };
  return normalizePublicApi({
    packageJson: { name: '@aceshooting/lyra-ui', version: '1.0.0', exports: { './sample.js': route } },
    manifest: { modules: [] },
    declarations: { files: declarations, packageFiles: Object.keys(declarations) },
  });
}

const requiredMember = (template) => minimumRequiredBump(diffPublicApi(
  snapshot(template.replace('NEW', '')), snapshot(template.replace('NEW', 'added: string;'))));

test('a new required member is breaking exactly where the application creates the object', () => {
  const item = 'export interface Item { a: string; NEW }';
  for (const [use, bump] of [
    ['export declare function add(item: Item): void;', 'major'],
    ['export declare function add(items?: readonly Item[]): void;', 'major'],
    ['export declare class Sample { items: Item[]; }', 'major'],
    ['export declare class Sample { set items(value: Item[]); }', 'major'],
    ['export interface Options { load(): Promise<Item>; } export declare function start(options: Options): void;', 'major'],
    ['export interface Control { add(item: Item): void; } export declare function create(): Control;', 'major'],
    ['export interface Wide extends Item { b: string; } export declare function add(item: Wide): void;', 'major'],
    ['export declare function add<T extends Item>(items: T[]): void;', 'major'],
    ['export declare class Sample<T extends Item> { items: T[]; }', 'major'],
    ['export declare function add(item: { list: Item[] }["list"][number]): void;', 'major'],
    ['export declare function read(): Item;', 'minor'],
    ['export declare class Sample { source: ((item: Item) => void) | null; }', 'minor'],
    ['export declare function find<T extends Item>(name: keyof T): T;', 'minor'],
    ['export declare class Sample { readonly item: Item; private hidden: Item; }', 'minor'],
    ['export declare function watch(listener: (item: Item) => void): void;', 'minor'],
    ['export declare function handle(event: CustomEvent<Item>): void;', 'minor'],
    ['export declare function patch(item: Partial<Item>): void;', 'minor'],
    ['export declare function read(name: keyof Item, value: Item["a"]): void;', 'minor'],
  ]) assert.equal(requiredMember(`${item} ${use}`), bump, use);
});

test('a mixin exposes inputs of its base and writable members, not read-only results', () => {
  for (const [base, mixin, bump] of [
    ['apply(item: Item): void;', '', 'major'],
    ['', 'items: readonly Item[];', 'major'],
    ['', 'set value(next: T | null);', 'major'],
    ['', 'readonly value: T; read(): Item;', 'minor'],
  ]) {
    assert.equal(requiredMember(`export interface Item { a: string; NEW }
      declare class Base { ${base} }
      interface Mixin<T> { ${mixin} }
      declare const Sample_base: typeof Base & (new (...args: any[]) => Mixin<Item>);
      export declare class Sample extends Sample_base {}`), bump, base || mixin);
  }
});

test('a new event in an event map is an addition', () => {
  const map = "export interface SampleEventMap { 'lr-a': CustomEvent<string>; NEW }";
  for (const use of [
    `export declare class Sample<Events extends SampleEventMap = SampleEventMap> {
      addEventListener<K extends keyof Events>(type: K, listener: (event: Events[K]) => void): void; }
      export declare function close(sample: Sample): void;`,
    `export interface TagEvents { 'lr-sample': SampleEventMap; }
      export declare function make<T extends keyof TagEvents, N extends keyof TagEvents[T]>(
        tag: T, name: N, event?: TagEvents[T][N]): TagEvents[T][N];`,
    `export interface OuterEventMap extends Omit<SampleEventMap, 'lr-a'> { 'lr-b': CustomEvent<null>; }
      export interface TagEvents { 'lr-outer': OuterEventMap; }
      export declare function make<T extends keyof TagEvents>(tag: T, event?: TagEvents[T][keyof TagEvents[T]]): void;`,
  ]) assert.equal(requiredMember(`${map} ${use}`), 'minor', use);
});

test('aliases and nested objects follow the same rule, optional members and overloads stay minor', () => {
  const add = 'export declare function add(item: Item): void;';
  assert.equal(requiredMember(`export type Item = { a: string; NEW }; ${add}`), 'major');
  assert.equal(requiredMember(`export interface Item { nested: { a: string; NEW } } ${add}`), 'major');
  assert.equal(requiredMember(`interface Hidden { a: string; NEW } export interface Item { hidden: Hidden } ${add}`), 'major');
  for (const [before, after] of [
    ['a: string;', 'a: string; b?: string;'],
    ['run(a: string): void;', 'run(a: string): void; run(a: number): void;'],
  ]) {
    const source = (members) => snapshot(`export interface Item { ${members} } ${add}`);
    assert.equal(minimumRequiredBump(diffPublicApi(source(before), source(after))), 'minor', after);
  }
});

test('a server entry beside the same types is an addition', () => {
  const source = 'export declare class Sample { value: string; } export interface Detail { a: string; }';
  const before = snapshot(source);
  const route = { types: './dist/sample.d.ts', node: './dist/ssr/sample.js', default: './dist/sample.js' };
  const server = (text) => snapshot(source, route, { 'dist/ssr/sample.d.ts': text });
  const changes = diffPublicApi(before, server("export * from '../sample.js';"));
  assert.deepEqual(changes.filter(({ kind }) => kind === 'removed'), []);
  assert.equal(minimumRequiredBump(changes), 'minor');
  // A server file without the class breaks imports on the server, and so does a condition that TypeScript reads first.
  assert.equal(minimumRequiredBump(diffPublicApi(before, server('export interface Detail { a: string; }'))), 'major');
  // A type of the same name is no value to import.
  assert.equal(minimumRequiredBump(diffPublicApi(before, server('export interface Sample { value: string; }'))), 'major');
  const first = snapshot(source, { node: route.node, types: route.types, default: route.default },
    { 'dist/ssr/sample.d.ts': "export * from '../sample.js';" });
  assert.equal(minimumRequiredBump(diffPublicApi(before, first)), 'major');
});

test('a new condition that holds conditions of its own does not pass as an addition', () => {
  const source = 'export declare class Sample { value: string; }';
  const nested = (name) => ({ [name]: { development: './dist/dev.js', default: './dist/other.js' } });
  const [types, main] = [{ types: './dist/sample.d.ts' }, { default: './dist/sample.js' }];
  const before = snapshot(source, { ...types, ...nested('browser'), ...main });
  const after = snapshot(source, { ...types, ...nested('node'), ...nested('browser'), ...main });
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'major');
});

test('a server entry packed without a declaration counts by what its script exports', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-api-server-entry-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'dist/ssr'), { recursive: true });
  writeFileSync(path.join(root, 'dist/sample.js'), 'export class Sample{}');
  const api = (route, server, declaration) => {
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({
      name: '@example/companion', version: '1.0.0', files: ['dist'], exports: { './sample.js': route },
    }));
    writeFileSync(path.join(root, 'dist/sample.d.ts'), declaration);
    writeFileSync(path.join(root, 'dist/ssr/sample.js'), server);
    return normalizePublicApi(readPackageApi(root));
  };
  const [types, node, main] = ['./dist/sample.d.ts', './dist/ssr/sample.js', './dist/sample.js'];
  const named = 'export declare class Sample {}';
  const forward = 'export*from"../sample.js";';
  for (const [server, bump, route = { types, node, default: main }, declaration = named] of [
    [`import"./other.js";${forward}`, 'minor'],
    ['import"../sample.js";', 'major'],
    ['export*from"./other.js";', 'major'],
    [`/*\n${forward}\n*/`, 'major'],
    [`export const Sample=1;${forward}`, 'major'],
    ['export*as all from"../sample.js";', 'major'],
    [forward, 'major', { node, types, default: main }],
    // `export *` does not pass on a default export.
    [forward, 'major', undefined, `${named} export default Sample;`],
  ]) {
    const changes = diffPublicApi(api({ types, default: main }, '', declaration), api(route, server, declaration));
    assert.equal(minimumRequiredBump(changes), bump, `${Object.keys(route)} ${server} ${declaration}`);
  }
});
