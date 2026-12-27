import { replaceExact } from './transform-utils.mjs';

/** The class of each layer type that turns vector features into geometry, with its worker-side builder. */
const buckets = {
  circle: ['CircleBucket', 'circle_bucket', 'CircleBucketBuilder'],
  fill: ['FillBucket', 'fill_bucket', 'FillBucketBuilder'],
  'fill-extrusion': ['FillExtrusionBucket', 'fill_extrusion_bucket', 'FillExtrusionBucketBuilder'],
  heatmap: ['HeatmapBucket', 'heatmap_bucket', 'CircleBucketBuilder'],
  line: ['LineBucket', 'line_bucket', 'LineBucketBuilder'],
  symbol: ['SymbolBucket', 'symbol_bucket', 'SymbolBucketBuilder']
};

/** An exported function that loads the listed layer types once and ignores the types without geometry. */
const prepareFunction = (name, loaders) =>
  `const loaders={${loaders.join(',')}};const pending=Object.create(null);
export async function ${name}(layers){await Promise.all([...new Set(layers.map(layer=>typeof layer==='string'?layer:layer.type))].filter(type=>Object.hasOwn(loaders,type)).map(type=>pending[type]??=loaders[type]().catch(error=>{delete pending[type];throw error;})));}\n`;

/**
 * Load bucket classes and their worker-side builders with the layer types that use them. Upstream
 * imports all of them in one module, which would put every layer type in the initial download.
 *
 * @param {string} code Module source, after the layer registries were made lazy.
 * @param {string} relativePath Path relative to the upstream src directory.
 * @returns {string | undefined} Transformed source, or undefined for other modules.
 */
export function transformBuckets(code, relativePath) {
  const replace = (from, to, expected = 1) => {
    code = replaceExact(code, from, to, expected, `Bucket transform in ${relativePath}: ${from.slice(0, 90)}`);
  };
  if (relativePath === 'data/bucket.ts') {
    const names = Object.values(buckets).map(([name]) => name);
    const loaders = [];
    for (const [type, [name, file]] of Object.entries(buckets)) {
      replace(`import {${name}} from './bucket/${file}.ts';\n`, '');
      // The class is known to the worker transfer as soon as it exists, before any tile can carry it.
      const registration = code.match(new RegExp(`^register\\('${name}', ${name}, \\{[^}]*\\}\\);\\n`, 'mu'))?.[0] ?? `register('${name}', ${name}, {`;
      replace(registration, '');
      loaders.push(`${JSON.stringify(type)}:()=>import('./bucket/${file}.ts').then(module=>{${name}=module.${name};${registration.trim()}})`);
    }
    replace(`export {${names.join(', ')}};`, `export let ${names.join(', ')};\n${prepareFunction('prepareBuckets', loaders)}`);
    return code;
  }
  if (relativePath === 'data/bucket/create_bucket_builder.ts') {
    const builders = new Set(Object.values(buckets).map(([, , builder]) => builder));
    const file = (builder) => builder.replace(/(?!^)[A-Z]/gu, '_$&').toLowerCase();
    for (const builder of builders) replace(`import {${builder}} from './${file(builder)}.ts';\n`, '');
    const loaders = Object.entries(buckets).map(
      ([type, [, , builder]]) => `${JSON.stringify(type)}:()=>import('./${file(builder)}.ts').then(module=>{${builder}=module.${builder};})`
    );
    return `${code}
import {prepareStyleLayers} from '../../style/create_style_layer.ts';
let ${[...builders].join(',')};
${prepareFunction('prepareBuilders', loaders)}
/** Everything a worker needs before it lays out tiles with these layers. */
export async function prepareWorkerLayers(layers){await Promise.all([prepareStyleLayers(layers),prepareBuilders(layers)]);}
`;
  }
  if (relativePath === 'style/create_style_layer.ts') {
    replace('export async function prepareStyleLayers(types){', 'async function prepareLayerClasses(types){');
    return `${code}
import {prepareBuckets} from '../data/bucket.ts';
export async function prepareStyleLayers(types){await Promise.all([prepareLayerClasses(types),prepareBuckets(types)]);}
`;
  }
  if (relativePath === 'tile/tile.ts') {
    replace('bucket instanceof SymbolBucket', 'SymbolBucket && bucket instanceof SymbolBucket', 2);
    return code;
  }
  return undefined;
}
