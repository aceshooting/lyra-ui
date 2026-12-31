import { resolve, dirname } from 'node:path';
import { serializeJavaScript } from './code-serialization.mjs';
import { basePlugin } from './base-transform.mjs';
import { transformMessageCodec } from './message-transform.mjs';
import { transformWorker } from './worker-transform.mjs';
import { transformBuckets } from './bucket-transform.mjs';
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
  if (name === 'sky' || name === 'atmosphere' || name === 'fog') return 'sky';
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
  )}),import(${path('symbol/cross_tile_symbol_index.ts')})]).then(([p,c])=>Object.assign(runtimeFeatures,{PauseablePlacement:p.PauseablePlacement,CrossTileSymbolIndex:c.CrossTileSymbolIndex})).catch(e=>{symbolReady=undefined;throw e;}));}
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
  if (entries.length !== 38) throw Error(`Shader entries ${entries.length}`);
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
  if (entries.length !== 35) throw Error(`Uniform entries ${entries.length}`);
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
    code = transformBuckets(code, rel) ?? code;
    code = transformMetadata(code, rel) ?? code;
    code = transformSpriteKeys(code, rel) ?? code;
    if (rel === 'shaders/shaders.ts') code = await shaderTable(original, id);
    if (rel === 'webgl/program/program_uniforms.ts') code = uniformTable(original, id);
    if (rel === 'util/web_worker.ts') {
      // A data URL cannot resolve the bundled worker's relative module imports.
      code = replace(code,
        'async function fetchAsDataUrl(url: string): Promise<string> {\n    return `data:text/javascript;charset=utf-8,${encodeURIComponent(await fetchWorkerCode(url))}`;\n}',
        'function importAsDataUrl(url: string): string {\n    const href = new URL(url, globalThis.document?.baseURI ?? globalThis.location.href).href;\n    return `data:text/javascript;charset=utf-8,${encodeURIComponent("import " + JSON.stringify(href))}`;\n}');
      code = replace(code, 'createWorker(await fetchAsDataUrl(url), asModule)', 'createWorker(importAsDataUrl(url), asModule)');
      code = replace(
        code,
        "    const revoke = () => {\n        worker.removeEventListener('message', revoke);\n        worker.removeEventListener('error', revoke);\n        URL.revokeObjectURL(blobUrl);\n    };",
        "    let revoked = false;\n    const revoke = () => {\n        if (revoked) return;\n        revoked = true;\n        worker.removeEventListener('message', revoke);\n        worker.removeEventListener('error', revoke);\n        URL.revokeObjectURL(blobUrl);\n    };\n    const originalTerminate = worker.terminate.bind(worker);\n    worker.terminate = () => {\n        revoke();\n        originalTerminate();\n    };"
      );
    }
    if (rel === 'util/worker_pool.ts') {
      code = replace(
        code,
        "import type {ActorTarget} from './actor.ts';",
        "import {respondedWorkers, type ActorTarget} from './actor.ts';"
      );
      code = replace(
        code,
        '            promises.push(workerFactory());',
        '            promises.push(workerFactory().then(watch));'
      );
      // A worker whose script never loaded stays silent, so the set must leave the pool before the next map claims it.
      code = replace(
        code,
        '        const promises: Array<Promise<Worker>> = [];',
        `        let workers: Worker[] | undefined;
        let failed = false;
        const watch = (worker: Worker): Worker => {
            worker.addEventListener('error', () => {
                if (respondedWorkers.has(worker)) return;
                failed = true;
                if (!workers || this.workersPromise !== workersPromise) return;
                this.workersPromise = null;
                this.fire('terminate');
                for (const peer of workers) {
                    if (peer === worker) continue;
                    respondedWorkers.delete(peer);
                    peer.dispatchEvent(new globalThis.Event('error'));
                }
                for (const member of workers) member.terminate();
            });
            return worker;
        };
        const promises: Array<Promise<Worker>> = [];`
      );
      code = replace(
        code,
        '        const workers = await workersPromise;',
        '        const created = await workersPromise;'
      );
      code = replace(code, '        return workers.slice();', '        return created.slice();');
      code = replace(
        code,
        '        const workersPromise = this.workersPromise = Promise.all(promises);',
        `        const workersPromise = this.workersPromise = Promise.allSettled(promises).then(results => {
            let firstRejection: unknown;
            let hasRejection = false;
            const fulfilled: Worker[] = [];
            for (const result of results) {
                if (result.status === 'fulfilled') fulfilled.push(result.value);
                else if (!hasRejection) { hasRejection = true; firstRejection = result.reason; }
            }
            if (!hasRejection && failed) {
                hasRejection = true;
                firstRejection = new Error('Worker failed to load. Check that the worker URL is correct.');
            }
            if (hasRejection) {
                for (const worker of fulfilled) {
                    try { worker.terminate(); } catch { /* Best-effort cleanup of partially created workers. */ }
                }
                if (this.workersPromise === workersPromise) this.workersPromise = null;
                throw firstRejection;
            }
            workers = fulfilled;
            return fulfilled;
        });`
      );
    }
    if (rel === 'util/actor.ts') {
      code = replace(
        code,
        '    subscription: Subscription;',
        '    subscription: Subscription;\n    _removed: boolean;\n    _failedError: Error | null;'
      );
      code = replace(
        code,
        '        this.globalScope = isWorker(self) ? target : window;',
        '        this.globalScope = isWorker(self) ? target : window;\n        this._removed = false;\n        this._failedError = null;'
      );
      code = replace(
        code,
        '    sendAsync<T extends MessageType>(message: ActorMessage<T>, abortController?: AbortController): Promise<RequestResponseMessageMap[T][1]> {\n        return new Promise((resolve, reject) => {',
        `    sendAsync<T extends MessageType>(message: ActorMessage<T>, abortController?: AbortController): Promise<RequestResponseMessageMap[T][1]> {
        if (abortController?.signal.aborted) {
            return Promise.reject(new AbortError(abortController.signal.reason));
        }
        if (this._failedError) {
            return Promise.reject(this._failedError);
        }
        if (this._removed) {
            const removed = Promise.reject(new AbortError('Actor removed'));
            removed.catch(() => {});
            return removed;
        }
        const request = new Promise<RequestResponseMessageMap[T][1]>((resolve, reject) => {`
      );
      // Removal is no failure: a request it ends counts as handled from the start, also when its caller attaches
      // a handler later or never. A caller that waits for the request still gets the AbortError.
      code = replace(code, '    reject: (reason?: Error) => void;\n', '    reject: (reason?: Error) => void;\n    settleQuietly: () => void;\n');
      code = replace(
        code,
        '            this.resolveRejects[id] = {\n',
        '            this.resolveRejects[id] = {\n                settleQuietly: () => { request.catch(() => {}); },\n'
      );
      code = replace(
        code,
        '        });\n    }\n\n    receive(',
        '        });\n        return request;\n    }\n\n    receive('
      );
      // Request encoding and delivery share the same pending entry and abort subscription.
      code = replace(code, 'const messageToPost: MessageData = {', 'try {\n            const messageToPost: MessageData = {');
      code = replace(
        code,
        '            this.target.postMessage(messageToPost, {transfer: buffers});',
        `            this.target.postMessage(messageToPost, {transfer: buffers});
            } catch (error) {
                delete this.resolveRejects[id];
                subscription?.unsubscribe();
                reject(ensureError(error));
            }`
      );
      // A response has already consumed its callback. Reject it if decoding fails.
      code = replace(
        code,
        `            if (task.error) {
                resolveReject.reject(ensureError(deserialize(task.error)));
            } else {
                resolveReject.resolve(deserialize(task.data));
            }`,
        `            try {
                if (task.error) resolveReject.reject(ensureError(deserialize(task.error)));
                else resolveReject.resolve(deserialize(task.data));
            } catch (error) {
                resolveReject.reject(ensureError(error));
            }`
      );
      // Decode requests inside the handler guard so the sender receives an error reply.
      const params = 'const params = deserialize(task.data) as RequestResponseMessageMap[MessageType][0];';
      const dispatch = 'const data = await this.messageHandlers[task.type]';
      code = replace(code, `        ${params}\n`, '');
      code = replace(code, dispatch, `${params}\n            ${dispatch}`);
      // If the codec or structured cloning rejects an error, retry without its cause or custom fields.
      code = replace(
        code,
        `            error: err ? serialize(err) : null,
            data: serialize(data, buffers)
        };
        this.target.postMessage(responseMessage, {transfer: buffers});`,
        `        };
        if (!err) {
            responseMessage.error = null;
            responseMessage.data = serialize(data, buffers);
            this.target.postMessage(responseMessage, {transfer: buffers});
            return;
        }
        try {
            responseMessage.error = serialize(err);
            this.target.postMessage(responseMessage);
        } catch {
            const fallback = new Error('Worker task failed');
            try {
                const {message, name} = err;
                if (typeof message === 'string') fallback.message = message;
                if (typeof name === 'string') fallback.name = name;
            } catch { /* A custom error may have throwing getters. */ }
            try {
                responseMessage.error = serialize(fallback);
                this.target.postMessage(responseMessage);
            } catch (error) {
                this._fail(ensureError(error));
            }
        }`
      );
      code = replace(
        code,
        '    remove(): void {\n        this.invoker.remove();\n        this.subscription.unsubscribe();\n    }',
        `    _rejectPending(reason: Error): void {
        const pending = Object.values(this.resolveRejects);
        this.resolveRejects = {};
        for (const entry of pending) {
            entry.reject(reason);
        }
        const controllers = Object.values(this.abortControllers);
        this.abortControllers = {};
        for (const controller of controllers) {
            controller.abort();
        }
    }

    _fail(reason: Error): void {
        if (!this._failedError) this._failedError = reason;
        this._rejectPending(this._failedError);
    }

    remove(): void {
        this._removed = true;
        for (const entry of Object.values(this.resolveRejects)) entry.settleQuietly();
        this._rejectPending(new AbortError('Actor removed'));
        this.invoker.remove();
        this.subscription.unsubscribe();
    }`
      );
      code = replace(
        code,
        `export function createActors(workers: ActorTarget[], mapId: string | number, errorTarget: Evented<ErrorEventType>): {actors: Actor[]; workerErrorSubscriptions: Subscription[]} {
    const workerErrorSubscriptions = workers.map(worker => subscribe(worker, 'error', () => {
        errorTarget.fire(new ErrorEvent(new Error('Worker failed to load. Check that the worker URL is correct.')));
    }, false));
    const actors = workers.map((worker, i) => {
        const actor = new Actor(worker, mapId);
        actor.name = \`Worker \${i}\`;
        return actor;
    });
    return {actors, workerErrorSubscriptions};
}`,
        `/** Workers that have sent a message: their script loaded, so a later error is one failure, not a dead worker. */
export const respondedWorkers = new WeakSet<object>();

export function createActors(workers: ActorTarget[], mapId: string | number, errorTarget: Evented<ErrorEventType>): {actors: Actor[]; workerErrorSubscriptions: Subscription[]} {
    const actors = workers.map((worker, i) => {
        const actor = new Actor(worker, mapId);
        actor.name = \`Worker \${i}\`;
        return actor;
    });
    const workerErrorSubscriptions = workers.map((worker, i) => subscribe(worker, 'error', () => {
        const error = new Error('Worker failed to load. Check that the worker URL is correct.');
        if (!respondedWorkers.has(worker)) actors[i]._fail(error);
        errorTarget.fire(new ErrorEvent(error));
    }, false));
    for (const worker of workers) {
        workerErrorSubscriptions.push(subscribe(worker, 'message', () => { respondedWorkers.add(worker); }, false));
    }
    return {actors, workerErrorSubscriptions};
}`
      );
    }
    if (rel === 'source/geojson_source.ts') {
      code = replace(
        code,
        'this.actorPromise.then(actor => actor.sendAsync({type: MessageType.removeSource, data: {type: this.type, source: this.id}}));',
        'this.actorPromise.then(actor => actor.sendAsync({type: MessageType.removeSource, data: {type: this.type, source: this.id}})).catch(() => {});'
      );
    }
    if (rel === 'tile/tile_manager.ts') {
      code = replace(
        code,
        '    _unloadTile(tile: Tile): void {\n        if (this._source.unloadTile)\n            this._source.unloadTile(tile);\n    }\n\n    _abortTile(tile: Tile): void {\n        if (this._source.abortTile)\n            this._source.abortTile(tile);',
        '    _unloadTile(tile: Tile): void {\n        if (this._source.unloadTile)\n            Promise.resolve(this._source.unloadTile(tile)).catch(() => {});\n    }\n\n    _abortTile(tile: Tile): void {\n        if (this._source.abortTile)\n            Promise.resolve(this._source.abortTile(tile)).catch(() => {});'
      );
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
      code = transformMessageCodec(code);
    }
    if (rel === 'source/source.ts')
      code = replace(
        code,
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
      code = `import {prepareReplacement,prepareMapFeatures,beginPreparation,addPreparedFeatures,snapshotStyle} from ${serializeJavaScript(
        prepareId
      )};\n${code}`;
      code = replace(
        code,
        'setStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {',
        'setStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {\n        {const mutation=this._modularMutation;this._modularMutation=undefined;mutation?.abort();}this._modularReplacement?.abort();this._modularReplacement=undefined;this._modularStyleIntent=(this._modularStyleIntent??0)+1;this._modularPendingMeta={url:this._styleUrl,font:this._localIdeographFontFamily};'
      );
      // A diff needs a loaded style. Snapshot an object immediately, while a URL can still load in parallel.
      code = replace(code, '&& this.style && style) {', "&& this.style && style && (typeof style === 'string' || this.style._loaded)) {");
      code = replace(
        code,
        '_updateStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {',
        `addPreparedFeatures(descriptors,options={}) {return addPreparedFeatures(this,descriptors,options);}
    prepareFeatures(requirements,options={}) {return prepareMapFeatures(this,requirements,options);}
    _updateStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {
        const prevMeta=this._modularPendingMeta;this._modularPendingMeta=undefined;
        if(style&&options?.transformStyle&&!options.modularRestore&&this.style&&!this.style._loaded){
            // The transform needs the style that still loads. The map keeps the address of that style, and a newer setStyle() drops this one.
            this._diffStyleRequest?.abort();this._diffStyleRequest=null;
            const intent=this._modularStyleIntent,url=this._styleUrl,font=this._localIdeographFontFamily;
            if(prevMeta){this._styleUrl=prevMeta.url;this._localIdeographFontFamily=prevMeta.font;}
            try{style=snapshotStyle(style);}catch(error){this.fire(new ErrorEvent(ensureError(error)));return this;}
            this.style.once('style.load',()=>{
                if(this._modularStyleIntent!==intent)return;
                this._modularPendingMeta={url:this._styleUrl,font:this._localIdeographFontFamily};this._styleUrl=url;this._localIdeographFontFamily=font;
                this._updateStyle(style,options);
            });
            return this;
        }
        if(!style||!this.style?._loaded||options?.modularRestore)return this._commitStyle(style,options);
        const nextUrl=this._styleUrl,nextFont=this._localIdeographFontFamily;
        if(prevMeta){this._styleUrl=prevMeta.url;this._localIdeographFontFamily=prevMeta.font;}
        this._diffStyleRequest?.abort();this._diffStyleRequest=null;
        const target=this.style;const controller=beginPreparation(target);this._modularReplacement=controller;
        void (async()=>{try{
            let json=style;
            if(typeof style==='string'){const request=await this._requestManager.transformRequest(style,'Style');controller.signal.throwIfAborted();json=(await getJSON(request,controller)).data;}
            const state=await prepareReplacement(target,json,options??{},controller);controller.signal.throwIfAborted();
            if(!state||this.style!==target||this._removed)return;
            if(prevMeta){this._styleUrl=nextUrl;this._localIdeographFontFamily=nextFont;}
            this._commitStyle(state,{...options,transformStyle:undefined,modularPrepared:true});
        }catch(error){if(!controller.signal.aborted&&!isAbortError(error))this.fire(new ErrorEvent(ensureError(error)));}})();return this;
    }
    _commitStyle(style: StyleSpecification | string | null, options?: StyleSwapOptions & StyleOptions): this {`
      );
      // Removing the style needs no transform, so it does not wait for a style that may never load.
      code = replace(code, 'if (options.transformStyle && this.style && !this.style._loaded) {', 'if (style && options.transformStyle && this.style && !this.style._loaded) {');
      code = replace(code, 'const previousStyle = this.style && options.transformStyle ?', 'const previousStyle = style && this.style && options.transformStyle ?');
      // A snapshot rebuild (context restoration, worker restart) reinstalls images and fires the
      // restored event right after setStyle, so the replacement style must exist synchronously.
      // Its features are already prepared; Style._load still admits them before committing.
      code = replace(
        code,
        '        this.setStyle(definition, {...options, diff: false});\n\n        if (!this.style) return;\n        this.style.imageManager.images = images;',
        '        this.setStyle(definition, {...options, diff: false, modularRestore: true});\n\n        if (!this.style) return;\n        this.style.imageManager.images = images;'
      );
      code = replace(code, 'remove(): void {','remove(): void {\n        {const mutation=this._modularMutation;this._modularMutation=undefined;mutation?.abort();}this._modularReplacement?.abort();this._modularReplacement=undefined;');
      code = replace(
        code,
        '_contextLost = (event: WebGLContextEvent): void => {',
        '_contextLost = (event: WebGLContextEvent): void => {\n        {const mutation=this._modularMutation;this._modularMutation=undefined;mutation?.abort();}this._modularReplacement?.abort();this._modularReplacement=undefined;'
      );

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
      // A request that a newer setStyle() replaced clears only its own slot, never the newer request,
      // and stops after every step it waited for.
      const releaseDiff = 'if(this._diffStyleRequest===abortController)this._diffStyleRequest=null;';
      code = replace(
        code,
        'if (abortController.signal.aborted) {\n                    this._diffStyleRequest = null;\n                    return;',
        'if (abortController.signal.aborted) {\n                    return;'
      );
      code = replace(
        code,
        '                this._diffStyleRequest = null;\n                this._updateDiff(response.data, options);',
        `                if(abortController.signal.aborted)return;\n                ${releaseDiff}\n                this._updateDiff(response.data, options);`
      );
      code = replace(
        code,
        '                this._diffStyleRequest = null;\n                if (!isAbortError(error)) {',
        `                ${releaseDiff}\n                if (!abortController.signal.aborted && !isAbortError(error)) {`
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
        'async _updateDiff(style: StyleSpecification, options?: StyleSwapOptions & StyleOptions): Promise<void> { const targetStyle=this.style,intent=this._modularStyleIntent,diffMeta=this._modularDiffMeta;let admitted=false;this._modularDiffMeta=undefined;\n        if(options?.transformStyle){const transform=options.transformStyle;let called=false,result;options={...options,transformStyle:(previous,next)=>{if(!called){result=transform(previous,next);called=true;}return result;}};}'
      );
      code = replace(
        code,
        'if (this.style.setState(style, options)) {',
        'const admission={current:()=>this._modularStyleIntent===intent,admit:()=>{if(diffMeta&&this.style===targetStyle){admitted=true;this._styleUrl=diffMeta.nextUrl;this._localIdeographFontFamily=diffMeta.nextFont;}}};\n            if (await targetStyle.setState(style, {...options,modularAdmission:admission})) {'
      );
      code = replace(
        code,
        '        } catch (e) {\n            warnOnce(\n                `Unable to perform style diff:',
        '        } catch (e) {\n            // The change was not completed, so the address of the style before it applies again.\n            if(admitted&&this.style===targetStyle){this._styleUrl=diffMeta.prevMeta.url;this._localIdeographFontFamily=diffMeta.prevMeta.font;}\n            if(isAbortError(e)||this.style!==targetStyle)return;\n            // Rebuilding would abort the request of a newer setStyle().\n            if(this._modularStyleIntent!==intent)return;\n            if(e?.modularPreparationFailure){this.fire(new ErrorEvent(ensureError(e)));return;}\n            if(diffMeta){this._modularPendingMeta=diffMeta.prevMeta;this._styleUrl=diffMeta.nextUrl;this._localIdeographFontFamily=diffMeta.nextFont;}\n            warnOnce(\n                `Unable to perform style diff:'
      );
    }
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
        'const preparation=beginPreparation(this);\n        const generation=this._modularGeneration=(this._modularGeneration??0)+1;\n        const superseded=()=>generation!==this._modularGeneration||this.map.style!==this;\n        const intent=this.map._modularStyleIntent;\n        let nextState = options.transformStyle && !options.modularPrepared ? options.transformStyle(previousStyle, json) : json;\n        // A setStyle() call made by the transform replaces this style, also while its own URL still loads.\n        if(superseded()||this.map._modularStyleIntent!==intent)return;\n        if(!options.modularPrepared&&nextState!==this._modularSnapshot)nextState=snapshotStyle(nextState);\n        this._modularSnapshot=undefined;\n        if(options.validate && validateStyleAndEmit(this,nextState))return;\n        if(!options.modularPrepared)await prepareTransaction(this,nextState,preparation);\n        if(superseded())return;'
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
      // The style loads in the next frame, so the caller may change its object before that.
      code = replace(
        code,
        '        this._setDefinition(json, options);\n',
        '        let refused;\n        if(!options.modularPrepared)try{json=snapshotStyle(json);if(!options.transformStyle)this._modularSnapshot=json;}catch(error){refused={error};}\n        this._setDefinition(json, options);\n'
      );
      code = replace(code, '            options.validate = options.validate !== false;\n', '            if(refused)throw refused.error;\n            options.validate = options.validate !== false;\n');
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
        'const superseded=()=>options.modularAdmission?.current()===false;\n        nextState = options.transformStyle ? options.transformStyle(serializedStyle, nextState) : nextState;\n        if(superseded())return false;\n        nextState=snapshotStyle(nextState);\n        if((options.validate??true) && validateStyleAndEmit(this,nextState)||superseded())return false;\n        const preparation=beginPreparation(this);\n        const generation=this._modularGeneration=(this._modularGeneration??0)+1;\n        await prepareTransaction(this,nextState,preparation);\n        if(generation!==this._modularGeneration||this.map.style!==this||superseded())return false;\n        // The load event of this style can start the next one, which reads the address of the current style.\n        options.modularAdmission?.admit();'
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
        'private _detach(): void {',
        'private _detach(): void {\n        this._modularGeneration=(this._modularGeneration??0)+1;this._modularPreparation?.abort();this._modularPreparation=undefined;for(const controller of [...(this._modularFeaturePreparations??[])])controller.abort();'
      );
      // Null-prototype dictionaries prevent Object.prototype collisions for arbitrary layer/global-state ids.
      code = replace(code, 'this._initialGlobalState = options.globalState ?? {};', 'this._initialGlobalState = Object.assign(Object.create(null), options.globalState);', 2);
      code = replace(code, 'this._layers = {};', 'this._layers = Object.create(null);', 2);
      code = replace(code, 'this._initialGlobalState = {};', 'this._initialGlobalState = Object.create(null);');
      code = replace(code, 'this._globalState = {};', 'this._globalState = Object.create(null);');
      code = replace(code, 'this._serializedLayers = {};', 'this._serializedLayers = Object.create(null);', 2);
      code = replace(code, 'this._updatedLayers = {};', 'this._updatedLayers = Object.create(null);', 2);
      code = replace(code, 'this._removedLayers = {};', 'this._removedLayers = Object.create(null);');
      code = replace(code, 'this._updatedSources = {};', 'this._updatedSources = Object.create(null);', 2);
      code = replace(code, 'this._updatedPaintProps = {};', 'this._updatedPaintProps = Object.create(null);', 2);
      code = replace(code, 'const values: Record<string, any> = {};', 'const values: Record<string, any> = Object.create(null);');
      code = replace(code, 'this._setGlobalStateValues({[name]: newValue});', 'this._setGlobalStateValues(Object.assign(Object.create(null), {[name]: newValue}));');
      code = replace(code, 'const priorGlobalState = {...this._globalState};', 'const priorGlobalState = Object.assign(Object.create(null), this._globalState);');
      code = replace(code, 'const globalStateChange = {};', 'const globalStateChange = Object.create(null);');
      // Attach error handlers to fire-and-forget dispatcher calls so Actor.remove() AbortErrors stay handled.
      code = replace(
        code,
        '        this.dispatcher.registerMessageHandler(MessageType.getGlyphs, (mapId, params) => {\n            return this.getGlyphs(mapId, params);\n        });',
        '        this.dispatcher.registerMessageHandler(MessageType.getGlyphs, (mapId, params) => {\n            return this.getGlyphs(mapId, params);\n        })?.catch(() => {});'
      );
      code = replace(
        code,
        '        this.dispatcher.registerMessageHandler(MessageType.getImages, (mapId, params) => {\n            return this.getImages(mapId, params);\n        });',
        '        this.dispatcher.registerMessageHandler(MessageType.getImages, (mapId, params) => {\n            return this.getImages(mapId, params);\n        })?.catch(() => {});'
      );
      code = replace(
        code,
        '        this.dispatcher.registerMessageHandler(MessageType.getDashes, (mapId, params) => {\n            return this.getDashes(mapId, params);\n        });',
        '        this.dispatcher.registerMessageHandler(MessageType.getDashes, (mapId, params) => {\n            return this.getDashes(mapId, params);\n        })?.catch(() => {});'
      );
      code = replace(code, 'this.dispatcher.broadcast(MessageType.setReferrer, getReferrer());', 'this.dispatcher.broadcast(MessageType.setReferrer, getReferrer())?.catch(() => {});');
      code = replace(code, 'this.dispatcher.broadcast(MessageType.updateGlobalState, globalStateChange);', 'this.dispatcher.broadcast(MessageType.updateGlobalState, globalStateChange)?.catch(() => {});');
      code = replace(code, 'this.dispatcher.broadcast(MessageType.setLayers, dereferencedLayers);', 'this.dispatcher.broadcast(MessageType.setLayers, dereferencedLayers)?.catch(() => {});');
      code = replace(code, 'this.dispatcher.broadcast(MessageType.setImages, this.imageManager.listImages());', 'this.dispatcher.broadcast(MessageType.setImages, this.imageManager.listImages())?.catch(() => {});', 2);
      code = replace(
        code,
        '        this.dispatcher.broadcast(MessageType.updateLayers, {\n            layers: this._serializeByIds(updatedIds, false),\n            removedIds\n        });',
        '        this.dispatcher.broadcast(MessageType.updateLayers, {\n            layers: this._serializeByIds(updatedIds, false),\n            removedIds\n        })?.catch(() => {});'
      );
      code = replace(
        code,
        '        if (mapRemoved) {\n            this.dispatcher.broadcast(MessageType.removeMap, undefined);\n        }',
        '        if (mapRemoved) {\n            for (const actor of this.dispatcher.actors) {\n                actor.sendAsync({type: MessageType.removeMap, data: undefined})?.catch(() => {});\n            }\n        }'
      );
      code = replace(code, 'this.dispatcher.unregisterMessageHandler(MessageType.getGlyphs);', 'this.dispatcher.unregisterMessageHandler(MessageType.getGlyphs)?.catch(() => {});');
      code = replace(code, 'this.dispatcher.unregisterMessageHandler(MessageType.getImages);', 'this.dispatcher.unregisterMessageHandler(MessageType.getImages)?.catch(() => {});');
      code = replace(code, 'this.dispatcher.unregisterMessageHandler(MessageType.getDashes);', 'this.dispatcher.unregisterMessageHandler(MessageType.getDashes)?.catch(() => {});');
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
