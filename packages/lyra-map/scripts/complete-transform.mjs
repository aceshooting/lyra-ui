import { resolve, dirname } from 'node:path';
import { serializeJavaScript } from './code-serialization.mjs';
import { basePlugin } from './base-transform.mjs';
import { transformWorker } from './worker-transform.mjs';
import { transformMetadata } from './metadata-transform.mjs';
import { transformSpriteKeys } from './sprite-key-transform.mjs';
import { addPreparedFeatures } from './prepared-mutations.mjs';
import { snapshotFeatureRequirements } from './feature-requirements.mjs';
import { createPreparationRuntime } from './preparation-runtime.mjs';
import { relativeSourcePath, replaceExact, upstreamSrc } from './transform-utils.mjs';

export const src = upstreamSrc;
export const virtual = new Map();
export const changed = new Map();
const moduleId = (name) => resolve(src, 'modular', name + '.ts');
const path = (p) => serializeJavaScript(resolve(src, p));
const runtimeId = moduleId('runtime');
const prepareId = moduleId('prepare');
const globeCameraId = moduleId('globe-camera');
const tileTransferRegistrations = `register('CanonicalTileID', CanonicalTileID);
register('OverscaledTileID', OverscaledTileID, {omit: ['terrainRttPosMatrix32f']});`;
const replace = (code, old, value, count = 1) => replaceExact(code, old, value, count);
function family(name) {
  if (name === 'prelude' || name === 'projectionMercator' || name === 'clippingMask' || name === 'depth') return 'core';
  if (name.startsWith('projectionGlobe')) return 'globe';
  if (name.startsWith('fillExtrusion')) return 'fill-extrusion';
  if (name.startsWith('hillshade')) return 'hillshade';
  if (name.startsWith('colorRelief')) return 'color-relief';
  if (name.startsWith('collision') || name.startsWith('symbol')) return 'symbol';
  if (name.startsWith('terrain')) return 'terrain';
  if (name === 'sky' || name === 'atmosphere') return 'sky';
  for (const p of ['background', 'circle', 'heatmap', 'fill', 'line', 'raster', 'debug'])
    if (name.startsWith(p)) return p;
  if (name === 'layerComposite') return 'layer-composite';
  throw Error(`Unclassified program ${name}`);
}

// The camera math, motion and solver factories are synchronous. Populate their
// globe-only imports before the style installs a non-Mercator projection.
virtual.set(globeCameraId, `export let GlobeCameraMath, VerticalPerspectiveCameraMath,
  VerticalPerspectiveCameraMotions, VerticalPerspectiveCameraSolver, createVerticalPerspectiveProjectedCamera;
export function installGlobeCamera(globe, vertical, motions, solver) {
  GlobeCameraMath = globe.GlobeCameraMath;
  VerticalPerspectiveCameraMath = vertical.VerticalPerspectiveCameraMath;
  createVerticalPerspectiveProjectedCamera = vertical.createVerticalPerspectiveProjectedCamera;
  VerticalPerspectiveCameraMotions = motions.VerticalPerspectiveCameraMotions;
  VerticalPerspectiveCameraSolver = solver.VerticalPerspectiveCameraSolver;
}`);

function deferCameraImplementations(code, relative) {
  const replaceImport = (name, file) => {
    code = replace(code, `import {${name}} from './${file}.ts';`, `import {${name}} from ${serializeJavaScript(globeCameraId)};`);
  };
  if (relative === 'camera/project_camera.ts') {
    replaceImport('createVerticalPerspectiveProjectedCamera', 'vertical_perspective_camera_math');
  } else if (relative === 'camera/camera_math_factory.ts') {
    replaceImport('GlobeCameraMath', 'globe_camera_math');
    replaceImport('VerticalPerspectiveCameraMath', 'vertical_perspective_camera_math');
    code = replace(code, 'const verticalPerspectiveCameraMath = new VerticalPerspectiveCameraMath();',
      'let verticalPerspectiveCameraMath;\nconst verticalMath = () => verticalPerspectiveCameraMath ??= new VerticalPerspectiveCameraMath();');
    code = replace(code, 'const globeCameraMath = new GlobeCameraMath(mercatorCameraMath, verticalPerspectiveCameraMath);', 'let globeCameraMath;');
    code = replace(code, 'return verticalPerspectiveCameraMath;', 'return verticalMath();');
    code = replace(code, 'return globeCameraMath;', 'return globeCameraMath ??= new GlobeCameraMath(mercatorCameraMath, verticalMath());');
  } else if (relative === 'camera/camera_motions_factory.ts') {
    replaceImport('VerticalPerspectiveCameraMotions', 'vertical_perspective_camera_motions');
    code = replace(code, 'const verticalPerspectiveCameraMotions = new VerticalPerspectiveCameraMotions(mercatorCameraMotions);',
      'let verticalPerspectiveCameraMotions;');
    code = replace(code, '? verticalPerspectiveCameraMotions :', '? (verticalPerspectiveCameraMotions ??= new VerticalPerspectiveCameraMotions(mercatorCameraMotions)) :');
  } else if (relative === 'camera/camera_solver_factory.ts') {
    replaceImport('VerticalPerspectiveCameraSolver', 'vertical_perspective_camera_solver');
    code = replace(code, 'const verticalPerspectiveCameraSolver = new VerticalPerspectiveCameraSolver();', 'let verticalPerspectiveCameraSolver;');
    code = replace(code, 'return verticalPerspectiveCameraSolver;', 'return verticalPerspectiveCameraSolver ??= new VerticalPerspectiveCameraSolver();');
  }
  return code;
}

virtual.set(
  runtimeId,
  `export const runtimeFeatures={};
let symbolReady,terrainReady;
export async function prepareSymbols(){return symbolReady??=(Promise.all([import(${path(
    'style/pauseable_placement.ts'
  )}),import(${path('symbol/cross_tile_symbol_index.ts')}),import(${path(
    'data/bucket/symbol_bucket.ts'
  )})]).then(([p,c,b])=>Object.assign(runtimeFeatures,{PauseablePlacement:p.PauseablePlacement,CrossTileSymbolIndex:c.CrossTileSymbolIndex,SymbolBucket:b.SymbolBucket})).catch(e=>{symbolReady=undefined;throw e;}));}
export async function prepareTerrain(){return terrainReady??=(Promise.all([import(${path(
    'render/terrain.ts'
  )}),import(${path(
    'webgl/render_to_texture.ts'
  )})]).then(([t,r])=>Object.assign(runtimeFeatures,{Terrain:t.Terrain,RenderToTexture:r.RenderToTexture})).catch(e=>{terrainReady=undefined;throw e;}));}`
);
virtual.set(
  prepareId,
  `import {derefLayers} from '@maplibre/maplibre-gl-style-spec';import {MessageType} from ${path(
    'util/actor_messages.ts'
  )};import {prepareStyleLayers} from ${path('style/create_style_layer.ts')};
import {prepareSources} from ${path('source/source.ts')};
import {prepareDraws} from ${path('webgl/draw/index.ts')};
import {prepareShaders} from ${path('shaders/shaders.ts')};
import {prepareUniforms} from ${path('webgl/program/program_uniforms.ts')};
import {prepareProjection} from ${path('geo/projection/projection_factory.ts')};
import {prepareSymbols,prepareTerrain} from ${serializeJavaScript(runtimeId)};
export ${addPreparedFeatures.toString()}
${snapshotFeatureRequirements.toString()}
import {validateStyleAndEmit} from ${path('style/validate_style.ts')};
${createPreparationRuntime.toString()}
const preparation=createPreparationRuntime({derefLayers,MessageType,prepareStyleLayers,prepareSources,prepareDraws,prepareShaders,prepareUniforms,prepareProjection,prepareSymbols,prepareTerrain,validateStyleAndEmit,snapshotFeatureRequirements});
export const {snapshotStyle,prepareReplacement,prepareMapFeatures,beginPreparation,prepareTransaction,prepareStyle}=preparation;`
);

async function shaderTable(code, id) {
  const imports = new Map(
    [...code.matchAll(/^import (\w+) from '([^']+)';$/gm)].map((m) => [m[1], resolve(dirname(id), m[2])])
  );
  const marker = '} = {';
  const start = code.indexOf('export const shaders:');
  const objectStart = code.indexOf(marker, start) + marker.length;
  const end = code.indexOf('\n};', objectStart);
  if (start < 0 || objectStart < marker.length || end < 0) throw Error('Shader table drift');
  const entries = [...code.slice(objectStart, end).matchAll(/(\w+): prepare\((\w+), (\w+)\)/g)];
  if (entries.length !== 37) throw Error(`Shader entries ${entries.length}`);
  const groups = Object.groupBy(entries, (m) => family(m[1]));
  const core = groups.core;
  delete groups.core;
  const importCode = (items) =>
    [...new Set(items.flatMap((m) => [m[2], m[3]]))]
      .map((n) => `import ${n} from ${serializeJavaScript(imports.get(n))};`)
      .join('\n');
  const objectCode = (items) => items.map((m) => `${m[1]}:prepare(${m[2]},${m[3]})`).join(',');
  const loaders = [];
  for (const [group, items] of Object.entries(groups)) {
    const v = moduleId('shader-' + group);
    virtual.set(
      v,
      `${importCode(items)}\nimport {prepare} from ${serializeJavaScript(id)};export default {${objectCode(items)}};`
    );
    loaders.push(`${serializeJavaScript(group)}:()=>import(${serializeJavaScript(v)})`);
  }
  const tail = code.slice(end + 3).replace('function prepare(', 'export function prepare(');
  return `${importCode(core)}\nexport const shaders={${objectCode(
    core
  )}};${tail}\nconst loaders=Object.assign(Object.create(null),{${loaders}});const pending=Object.create(null);export async function prepareShaders(groups){await Promise.all([...new Set(groups)].map(g=>!Object.hasOwn(loaders,g)?undefined:pending[g]??=(loaders[g]().then(m=>Object.assign(shaders,m.default)).catch(e=>{delete pending[g];throw e;}))));}`;
}
function uniformTable(code, id) {
  const imports = new Map();
  for (const m of code.matchAll(/^import \{([^}]+)\} from '([^']+)';$/gm))
    for (const name of m[1]
      .split(',')
      .map((x) => x.trim())
      .filter((x) => !x.startsWith('type ')))
      imports.set(name, resolve(dirname(id), m[2]));
  const start = code.indexOf('} = {');
  const end = code.indexOf('\n};', start);
  if (start < 0 || end < 0) throw Error('Uniform table drift');
  const entries = [...code.slice(start + 5, end).matchAll(/(\w+): (\w+)/g)];
  if (entries.length !== 34) throw Error(`Uniform entries ${entries.length}`);
  const groups = Object.groupBy(entries, (m) => family(m[1]));
  const core = groups.core ?? [];
  delete groups.core;
  const generate = (items) => {
    const defs = [...new Set(items.map((m) => m[2]).filter((n) => n !== 'emptyUniforms'))]
      .map((n) => `import {${n}} from ${serializeJavaScript(imports.get(n))};`)
      .join('\n');
    return `${defs}\nconst emptyUniforms=()=>({});export default {${items.map((m) => `${m[1]}:${m[2]}`)}};`;
  };
  const loaders = [];
  for (const [group, items] of Object.entries(groups)) {
    const v = moduleId('uniform-' + group);
    virtual.set(v, generate(items));
    loaders.push(`${serializeJavaScript(group)}:()=>import(${serializeJavaScript(v)})`);
  }
  return `const emptyUniforms=()=>({});export const programUniforms={${core.map(
    (m) => `${m[1]}:${m[2]}`
  )}};const loaders=Object.assign(Object.create(null),{${loaders}});const pending=Object.create(null);export async function prepareUniforms(groups){await Promise.all([...new Set(groups)].map(g=>!Object.hasOwn(loaders,g)?undefined:pending[g]??=(loaders[g]().then(m=>Object.assign(programUniforms,m.default)).catch(e=>{delete pending[g];throw e;}))));}`;
}

export const completePlugin = {
  name: 'complete-modular-renderer',
  resolveId(id) {
    if (virtual.has(id)) return id;
  },
  load(id) {
    return virtual.get(id);
  },
  async transform(original, id) {
    if (virtual.has(id)) return;
    const rel = relativeSourcePath(id, src);
    if (!rel) return;
    let code = (await basePlugin.transform(original, id))?.code ?? original;
    if (rel === 'util/config.ts')
      code = replace(code, '    REGISTERED_PROTOCOLS: {},', '    REGISTERED_PROTOCOLS: Object.create(null),');
    if (rel === 'source/protocol_crud.ts')
      code = replace(
        code,
        "    return config.REGISTERED_PROTOCOLS[url.substring(0, url.indexOf('://'))];",
        "    const protocol = url.substring(0, url.indexOf('://'));\n    return Object.hasOwn(config.REGISTERED_PROTOCOLS, protocol) ? config.REGISTERED_PROTOCOLS[protocol] : undefined;"
      );
    if (rel === 'ui/control/geolocate_control.ts') {
      // The event constructor copies own properties, while native geolocation exposes
      // these attributes through prototype getters.
      for (const type of ['geolocate', 'outofmaxbounds']) {
        code = replace(code,
          `new GeolocatePositionEvent('${type}', position)`,
          `new GeolocatePositionEvent('${type}', {coords: position.coords, timestamp: position.timestamp})`);
      }
      code = replace(code,
        "new GeolocateErrorEvent('error', error)",
        "new GeolocateErrorEvent('error', {code: error.code, message: error.message})");
    }
    code = transformMetadata(code, rel) ?? code;
    code = transformSpriteKeys(code, rel) ?? code;
    if (rel === 'webgl/draw/draw_terrain.ts') {
      // Globe terrain bypasses fog blending; its transform has no fog matrix.
      code = "import {mat4} from 'gl-matrix';\n" + replace(
        code,
        'const fogMatrix = getCameraMath(projectedCamera).calculateFogMatrix(projectedCamera, tile.tileID.toUnwrapped());',
        'const fogMatrix = isRenderingGlobe ? mat4.create() : getCameraMath(projectedCamera).calculateFogMatrix(projectedCamera, tile.tileID.toUnwrapped());'
      );
    }
    if (rel === 'shaders/shaders.ts') code = await shaderTable(original, id);
    if (rel === 'webgl/program/program_uniforms.ts') code = uniformTable(original, id);
    if (rel === 'util/web_worker.ts') {
      // A data URL cannot resolve the bundled worker's relative module imports.
      code = replace(code,
        'async function fetchAsDataUrl(url: string): Promise<string> {\n    return `data:text/javascript;charset=utf-8,${encodeURIComponent(await fetchWorkerCode(url))}`;\n}',
        'function importAsDataUrl(url: string): string {\n    const href = new URL(url, globalThis.document?.baseURI ?? globalThis.location.href).href;\n    return `data:text/javascript;charset=utf-8,${encodeURIComponent("import " + JSON.stringify(href))}`;\n}');
      code = replace(code, 'createWorker(await fetchAsDataUrl(url), asModule)', 'createWorker(importAsDataUrl(url), asModule)');
    }
    if (rel === 'util/smart_wrap.ts') {
      // The two covering-tile providers allow world copies only on the rendered Mercator camera.
      code = replace(code, "import {getCoveringTilesDetailsProvider} from '../geo/projection/covering_tiles_details_provider_factory.ts';",
        "import {isGlobeRendering} from '../camera/projected_camera.ts';");
      code = replace(code, '!getCoveringTilesDetailsProvider(projectedCamera).allowWorldCopies()', 'isGlobeRendering(projectedCamera)');
    }
    if (rel === 'tile/tile_id.ts') {
      code = replace(code, "import {register} from '../util/web_worker_transfer.ts';\n", '');
      code = replace(code, tileTransferRegistrations, '');
    }
    if (rel === 'util/web_worker_transfer.ts') {
      // Register the classes when the codec initializes in either realm. A control that
      // uses tile geometry without a worker does not need the style expression codecs.
      code = "import {CanonicalTileID, OverscaledTileID} from '../tile/tile_id.ts';\n" +
        replace(code, "register('TransferableGridIndex', TransferableGridIndex);",
          "register('TransferableGridIndex', TransferableGridIndex);\n" + tileTransferRegistrations);
    }
    if (rel === 'source/source.ts')
      code = code.replace(
        "if(!Object.hasOwn(loaders,t))throw new Error('Unknown feature '+t);",
        "if(!Object.hasOwn(loaders,t)){if(!Object.hasOwn(Object.prototype,t)&&getSourceType(t))return;throw new Error('Unknown feature '+t);}"
      );
    if (rel.startsWith('camera/')) code = deferCameraImplementations(code, rel);
    if (rel === 'geo/projection/projection_factory.ts') {
      const loaders = [];
      code = code.replace(
        /^import \{([^}]+)\} from '(\.\/(?:globe|vertical_perspective)[^']+)';$/gm,
        (line, name, p) => {
          loaders.push(`import(${serializeJavaScript(p)}).then(m=>{${name}=m.${name};})`);
          return `let ${name};`;
        }
      );
      if (loaders.length !== 2) throw Error('Projection imports drift');
      // Only projection preparation imports the implementations. A control consuming
      // the ready camera registry needs neither motion solvers nor their modules.
      loaders.push(`Promise.all([
        import(${serializeJavaScript(globeCameraId)}), import(${path('camera/globe_camera_math.ts')}),
        import(${path('camera/vertical_perspective_camera_math.ts')}), import(${path('camera/vertical_perspective_camera_motions.ts')}),
        import(${path('camera/vertical_perspective_camera_solver.ts')})
      ]).then(([registry, globe, vertical, motions, solver]) => registry.installGlobeCamera(globe, vertical, motions, solver))`);
      code += `\nlet projectionReady;export async function prepareProjection(name){if(name==='mercator')return;return projectionReady??=(Promise.all([${loaders}]).catch(e=>{projectionReady=undefined;throw e;}));}`;
    }
    if (rel === 'ui/map.ts') {
      code = `import {prepareReplacement,prepareMapFeatures,beginPreparation,addPreparedFeatures} from ${serializeJavaScript(
        prepareId
      )};\n${code}`;
      code = replace(
        code,
        'setStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {',
        'setStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {\n        {const mutation=this._modularMutation;this._modularMutation=undefined;mutation?.abort();}this._modularReplacement?.abort();this._modularReplacement=undefined;this._modularPendingMeta={url:this._styleUrl,font:this._localIdeographFontFamily};'
      );
      code = replace(
        code,
        '_updateStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {',
        `addPreparedFeatures(descriptors,options={}) {return addPreparedFeatures(this,descriptors,options);}
    prepareFeatures(requirements,options={}) {return prepareMapFeatures(this,requirements,options);}
    _updateStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {
        const prevMeta=this._modularPendingMeta;this._modularPendingMeta=undefined;
        if(!style||!this.style?._loaded||options?.modularRestore)return this._commitStyle(style,options);
        const nextUrl=this._styleUrl,nextFont=this._localIdeographFontFamily;
        if(prevMeta){this._styleUrl=prevMeta.url;this._localIdeographFontFamily=prevMeta.font;}
        this._diffStyleRequest?.abort();this._diffStyleRequest=null;
        const target=this.style;const controller=beginPreparation(target);this._modularReplacement=controller;
        void (async()=>{try{
            let json=style;
            if(typeof style==='string'){const request=await this._requestManager.transformRequest(style,ResourceType.Style);controller.signal.throwIfAborted();json=(await getJSON(request,controller)).data;}
            const state=await prepareReplacement(target,json,options??{},controller);controller.signal.throwIfAborted();
            if(!state||this.style!==target||this._removed)return;
            if(prevMeta){this._styleUrl=nextUrl;this._localIdeographFontFamily=nextFont;}
            this._commitStyle(state,{...options,transformStyle:undefined,modularPrepared:true});
        }catch(error){if(!isAbortError(error))this.fire(new ErrorEvent(ensureError(error)));}})();return this;
    }
    _commitStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {`
      );
      // A snapshot rebuild (context restoration, worker restart) reinstalls images and fires the
      // restored event right after setStyle, so the replacement style must exist synchronously.
      // Its features are already prepared; Style._load still admits them before committing.
      code = replace(
        code,
        '        this.setStyle(style, {diff: false});\n\n        if (!this.style) return;\n        this.style.imageManager.images = images;',
        '        this.setStyle(style, {diff: false, modularRestore: true});\n\n        if (!this.style) return;\n        this.style.imageManager.images = images;'
      );
      code = replace(code, 'remove(): void {','remove(): void {\n        {const mutation=this._modularMutation;this._modularMutation=undefined;mutation?.abort();}this._modularReplacement?.abort();');

      code = replace(
        code,
        "import {Terrain} from '../render/terrain.ts';",
        `import {runtimeFeatures} from ${serializeJavaScript(runtimeId)};`
      );
      code = replace(code, "import {RenderToTexture} from '../webgl/render_to_texture.ts';", '');
      code = replace(code, 'new Terrain(', 'new runtimeFeatures.Terrain(');
      code = replace(code, 'new RenderToTexture(', 'new runtimeFeatures.RenderToTexture(');
      code = replace(
        code,
        'this.style.placement.symbolFadeChange(now())',
        'this.style.placement?.symbolFadeChange(now()) ?? 1'
      );
      code = replace(code, 'this.style.placement.variableOffsets', 'this.style.placement?.variableOffsets ?? {}');
      code = replace(
        code,
        'async _diffStyle(style: StyleSpecification | string, options?: StyleSwapOptions & StyleOptions): Promise<void> {',
        'async _diffStyle(style: StyleSpecification | string, options?: StyleSwapOptions & StyleOptions): Promise<void> {\n        const prevMeta=this._modularPendingMeta;this._modularPendingMeta=undefined;\n        const nextUrl=this._styleUrl,nextFont=this._localIdeographFontFamily;\n        if(prevMeta){this._styleUrl=prevMeta.url;this._localIdeographFontFamily=prevMeta.font;}'
      );
      code = replace(
        code,
        'this._updateDiff(response.data, options);',
        'this._modularDiffMeta=prevMeta?{prevMeta,nextUrl,nextFont}:undefined;this._updateDiff(response.data, options);'
      );
      code = replace(
        code,
        'this._updateDiff(style, options);',
        'this._modularDiffMeta=prevMeta?{prevMeta,nextUrl,nextFont}:undefined;this._updateDiff(style, options);'
      );
      code = replace(
        code,
        '_updateDiff(style: StyleSpecification, options?: StyleSwapOptions & StyleOptions): void {',
        'async _updateDiff(style: StyleSpecification, options?: StyleSwapOptions & StyleOptions): Promise<void> { const targetStyle=this.style,diffMeta=this._modularDiffMeta;this._modularDiffMeta=undefined;\n        if(options?.transformStyle){const transform=options.transformStyle;let called=false,result;options={...options,transformStyle:(previous,next)=>{if(!called){result=transform(previous,next);called=true;}return result;}};}'
      );
      code = replace(
        code,
        'if (this.style.setState(style, options)) {',
        'const admission={};const changed=await targetStyle.setState(style, {...options,modularAdmission:admission});\n            if(diffMeta&&admission.admitted&&this.style===targetStyle){this._styleUrl=diffMeta.nextUrl;this._localIdeographFontFamily=diffMeta.nextFont;}\n            if (changed) {'
      );
      code = replace(
        code,
        '        } catch (e) {\n            warnOnce(\n                `Unable to perform style diff:',
        '        } catch (e) {\n            if(isAbortError(e)||this.style!==targetStyle)return;\n            if(e?.modularPreparationFailure){this.fire(new ErrorEvent(ensureError(e)));return;}\n            if(diffMeta){this._modularPendingMeta=diffMeta.prevMeta;this._styleUrl=diffMeta.nextUrl;this._localIdeographFontFamily=diffMeta.nextFont;}\n            warnOnce(\n                `Unable to perform style diff:'
      );
    }
    if (rel === 'tile/tile.ts') {
      code = replace(
        code,
        "import {SymbolBucket} from '../data/bucket/symbol_bucket.ts';",
        `import {runtimeFeatures} from ${serializeJavaScript(runtimeId)};`
      );
      code = replace(
        code,
        'bucket instanceof SymbolBucket',
        'runtimeFeatures.SymbolBucket && bucket instanceof runtimeFeatures.SymbolBucket',
        2
      );
    }
    if (rel === 'data/bucket/symbol_bucket.ts')
      code += `\nimport {runtimeFeatures} from ${serializeJavaScript(runtimeId)};runtimeFeatures.SymbolBucket=SymbolBucket;`;
    if (rel === 'style/style.ts') {
      code = replace(
        code,
        "import {PauseablePlacement} from './pauseable_placement.ts';",
        `import {runtimeFeatures} from ${serializeJavaScript(
          runtimeId
        )};import {beginPreparation,prepareTransaction,snapshotStyle} from ${serializeJavaScript(prepareId)};`
      );
      code = replace(code, "import {CrossTileSymbolIndex} from '../symbol/cross_tile_symbol_index.ts';", '');
      code = replace(
        code,
        'this.crossTileSymbolIndex = new CrossTileSymbolIndex();',
        'this.crossTileSymbolIndex = undefined;'
      );
      code = replace(
        code,
        'new (this.crossTileSymbolIndex?.constructor || Object)()',
        'runtimeFeatures.CrossTileSymbolIndex ? new runtimeFeatures.CrossTileSymbolIndex() : undefined'
      );
      code = replace(code, 'new PauseablePlacement(', 'new runtimeFeatures.PauseablePlacement(');
      code = replace(
        code,
        'let symbolBucketsChanged = false;',
        'if (!runtimeFeatures.PauseablePlacement) return false;\n        this.crossTileSymbolIndex ??= new runtimeFeatures.CrossTileSymbolIndex();\n        let symbolBucketsChanged = false;'
      );
      code = replace(
        code,
        '_load(json: StyleSpecification, options: StyleSwapOptions & StyleSetterOptions, previousStyle?: StyleSpecification): void {',
        'async _load(json: StyleSpecification, options: StyleSwapOptions & StyleSetterOptions, previousStyle?: StyleSpecification): Promise<void> {'
      );
      code = replace(
        code,
        'let nextState = options.transformStyle ? options.transformStyle(previousStyle, json) : json;',
        'const preparation=beginPreparation(this);\n        const generation=this._modularGeneration=(this._modularGeneration??0)+1;\n        let nextState = options.modularPrepared ? json : snapshotStyle(options.transformStyle ? options.transformStyle(previousStyle, json) : json);\n        if(options.validate && validateStyleAndEmit(this,nextState))return;\n        if(!options.modularPrepared)await prepareTransaction(this,nextState,preparation);\n        if(generation!==this._modularGeneration||this.map.style!==this)return;'
      );
      code = replace(
        code,
        '        if (options.validate && validateStyleAndEmit(this, nextState)) {\n            return;\n        }',
        ''
      );
      code = replace(
        code,
        'if (error && !abortController.signal.aborted) {',
        'if (error && !abortController.signal.aborted && !isAbortError(error)) {'
      );
      code = replace(
        code,
        'this._load(response.data, options, previousStyle);',
        'await this._load(response.data, options, previousStyle);'
      );
      code = replace(
        code,
        'this._load(json, options, previousStyle);',
        'return this._load(json, options, previousStyle);'
      );
      code = replace(
        code,
        '}).catch(() => {}); // ignore abort',
        '}).catch(error => { if (!isAbortError(error)) this.fire(new ErrorEvent(ensureError(error))); }); // report non-abort preparation failures'
      );
      code = `import {isAbortError} from '../util/abort_error.ts';\n${code}`;
      code = replace(
        code,
        'this._load(empty, {validate: false});',
        'this._modularReady=this._load(empty, {validate: false});void this._modularReady.catch(error=>{if(!isAbortError(error))this.fire(new ErrorEvent(ensureError(error)));});'
      );
      code = replace(
        code,
        'setState(nextState: StyleSpecification, options: StyleSwapOptions & StyleSetterOptions = {}): boolean {',
        'async setState(nextState: StyleSpecification, options: StyleSwapOptions & StyleSetterOptions = {}): Promise<boolean> {'
      );
      code = replace(
        code,
        'nextState = options.transformStyle ? options.transformStyle(serializedStyle, nextState) : nextState;',
        'nextState = options.transformStyle ? options.transformStyle(serializedStyle, nextState) : nextState;\n        nextState=snapshotStyle(nextState);\n        if((options.validate??true) && validateStyleAndEmit(this,nextState))return false;\n        const preparation=beginPreparation(this);\n        const generation=this._modularGeneration=(this._modularGeneration??0)+1;\n        await prepareTransaction(this,nextState,preparation);\n        if(generation!==this._modularGeneration||this.map.style!==this)return false;\n        if(options.modularAdmission)options.modularAdmission.admitted=true;'
      );
      code = replace(code, 'nextState = clone(nextState);', '');
      code = replace(
        code,
        'const changes = diffStyles(serializedStyle, nextState);',
        'const changes = diffStyles(this.serialize(), nextState);'
      );
      code = replace(
        code,
        '        const validate = options.validate ?? true;\n        if (validate && validateStyleAndEmit(this, nextState)) return false;',
        ''
      );
      code = replace(
        code,
        '_remove(mapRemoved: boolean = true): void {',
        '_remove(mapRemoved: boolean = true): void {\n        this._modularGeneration=(this._modularGeneration??0)+1;this._modularPreparation?.abort();for(const controller of this._modularFeaturePreparations??[])controller.abort();'
      );
    }
    if (
      [
        'source/worker.ts',
        'util/actor_messages.ts',
        'render/subdivision.ts',
        'render/subdivision_granularity_settings.ts'
      ].includes(rel)
    )
      code = transformWorker(original, rel) ?? original;
    if (code !== original) {
      changed.set(rel, { original: Buffer.byteLength(original), transformed: Buffer.byteLength(code) });
      return { code };
    }
  }
};
