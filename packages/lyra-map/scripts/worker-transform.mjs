import { replaceExact } from './transform-utils.mjs';

/**
 * Add lazy worker feature loading to the pinned MapLibre source distribution.
 * Exact source anchors reject incompatible upstream changes during the build.
 *
 * @param {string} code Upstream TypeScript source.
 * @param {string} relativePath Path relative to the upstream src directory.
 * @returns {string | undefined} Transformed source, or undefined for other modules.
 */
export function transformWorker(code, relativePath) {
  const supportedPaths = [
    'source/worker.ts',
    'util/actor_messages.ts',
    'render/subdivision.ts',
    'render/subdivision_granularity_settings.ts'
  ];
  if (!supportedPaths.includes(relativePath)) return undefined;
  const replace = (from, to, expected = 1) => {
    code = replaceExact(code, from, to, expected, `Worker transform in ${relativePath}: ${from.slice(0, 90)}`);
  };
  if (relativePath === 'render/subdivision.ts') {
    replace("import {register} from '../util/web_worker_transfer.ts';\n", '');
    replace(
      "register('SubdivisionGranularityExpression', SubdivisionGranularityExpression);\nregister('SubdivisionGranularitySetting', SubdivisionGranularitySetting);\n",
      ''
    );
    return code;
  }
  if (relativePath === 'render/subdivision_granularity_settings.ts') {
    replace('export class SubdivisionGranularityExpression {', 'export class SubdivisionGranularityExpression {');
    replace('export class SubdivisionGranularitySetting {', 'export class SubdivisionGranularitySetting {');
    return (
      "import {register} from '../util/web_worker_transfer.ts';\n" +
      code +
      "\nregister('SubdivisionGranularityExpression', SubdivisionGranularityExpression);\nregister('SubdivisionGranularitySetting', SubdivisionGranularitySetting);\n"
    );
  }
  if (relativePath === 'util/actor_messages.ts') {
    replace("    setLayers = 'SL',", "    prepareFeatures = 'PF',\n    setLayers = 'SL',");
    replace(
      '    [MessageType.setLayers]: [LayerSpecification[], void];',
      '    [MessageType.prepareFeatures]: [{layers: LayerSpecification[]; sources?: string[]}, void];\n    [MessageType.setLayers]: [LayerSpecification[], void];'
    );
    return code;
  }
  replace(
    'import {Actor, type ActorTarget, type IActor}',
    'import {Actor, type ActorTarget, type IActor, type MessageHandler}'
  );
  replace(
    "import {StyleLayerIndex} from '../style/style_layer_index.ts';",
    "import {StyleLayerIndex} from '../style/style_layer_index.ts';\nimport '../render/subdivision_granularity_settings.ts';"
  );
  replace("import {VectorTileWorkerSource} from './vector_tile_worker_source.ts';", '');
  replace(
    "import {RasterDEMTileWorkerSource} from './raster_dem_tile_worker_source.ts';",
    "import type {RasterDEMTileWorkerSource} from './raster_dem_tile_worker_source.ts';\nimport {prepareWorkerLayers as prepareStyleLayers} from '../data/bucket/create_bucket_builder.ts';"
  );
  replace(
    'import {GeoJSONWorkerSource, type LoadGeoJSONParameters}',
    'import type {GeoJSONWorkerSource, LoadGeoJSONParameters}'
  );
  replace(
    '/**\n * Loads an external script',
    `const workerSourceConstructors: Record<string, WorkerSourceConstructor> = Object.create(null);
const workerSourceLoaders: Record<string, () => Promise<WorkerSourceConstructor>> = {
    vector: () => import('./vector_tile_worker_source.ts').then(module => module.VectorTileWorkerSource),
    geojson: () => import('./geojson_worker_source.ts').then(module => module.GeoJSONWorkerSource)
};
const workerSourceLoads: Record<string, Promise<void>> = Object.create(null);
let demWorkerConstructor: typeof RasterDEMTileWorkerSource;
let demWorkerLoad: Promise<void> | undefined;
async function prepareWorkerSource(type: string): Promise<void> {
    if (!Object.hasOwn(workerSourceLoaders, type)) return;
    await (workerSourceLoads[type] ??= workerSourceLoaders[type]().then(constructor => {
        workerSourceConstructors[type] = constructor;
    }).catch(error => { delete workerSourceLoads[type]; throw error; }));
}
async function prepareDEMWorkerSource(): Promise<void> {
    await (demWorkerLoad ??= import('./raster_dem_tile_worker_source.ts').then(module => {
        demWorkerConstructor = module.RasterDEMTileWorkerSource;
    }).catch(error => { demWorkerLoad = undefined; throw error; }));
}

/**
 * Loads an external script`
  );
  replace(
    '    globalStates: Map<string, Record<string, any>>;',
    `    globalStates: Map<string, Record<string, any>>;
    private featureAdmissions = new Map<string | number, Promise<void>>();
    private _layerFailures = new Map<string | number, {error: unknown}>();
`
  );
  // Null-prototype worker maps prevent Object.prototype collisions from untrusted ids.
  replace('this.layerIndexes = {};', 'this.layerIndexes = Object.create(null);');
  replace('this.availableImages = {};', 'this.availableImages = Object.create(null);');
  replace('this.workerSources = {};', 'this.workerSources = Object.create(null);');
  replace('this.demWorkerSources = {};', 'this.demWorkerSources = Object.create(null);');
  replace('this.externalWorkerSourceTypes = {};', 'this.externalWorkerSourceTypes = Object.create(null);');
  replace('if (this.externalWorkerSourceTypes[name]) {', 'if (Object.hasOwn(this.externalWorkerSourceTypes, name)) {');
  replace('for (const key in params) {', 'for (const key of Object.keys(params)) {');
  replace('            state = {};', '            state = Object.create(null);');
  replace('this.workerSources[mapId] ||= {};', 'this.workerSources[mapId] ||= Object.create(null);');
  replace('this.workerSources[mapId][sourceType] ||= {};', 'this.workerSources[mapId][sourceType] ||= Object.create(null);');
  replace('this.demWorkerSources[mapId] ||= {};', 'this.demWorkerSources[mapId] ||= Object.create(null);');
  // Capture registration sites before inserting the implementation that calls Actor itself.
  replace('this.actor.registerMessageHandler(', 'this._registerFeatureHandler(', 20);
  replace(
    '        this.self.makeRequest = makeRequest;',
    `        this.self.makeRequest = makeRequest;

        // Preflight only: module registration cannot modify an active map's layer index.
        this.actor.registerMessageHandler(MessageType.prepareFeatures, async (_mapId, params) => {
            await Promise.all([
                prepareStyleLayers(params.layers),
                ...[...new Set(params.sources ?? [])].map(type => type === 'raster-dem'
                    ? prepareDEMWorkerSource() : prepareWorkerSource(type))
            ]);
        });`
  );
  replace(
    '    private _getGlobalState(',
    `    private _registerFeatureHandler<T extends MessageType>(type: T, handler: MessageHandler<T>): void {
        // Global script/referrer/plugin/liveness operations retain their upstream scheduling.
        if (type === MessageType.importScript || type === MessageType.setReferrer ||
            type === MessageType.syncRTLPluginState || type === MessageType.ping) {
            this.actor.registerMessageHandler(type, handler);
            return;
        }
        const isLayerMutation = type === MessageType.setLayers || type === MessageType.updateLayers;
        const isCleanup = type === MessageType.abortTile || type === MessageType.removeTile ||
            type === MessageType.removeDEMTile || type === MessageType.removeSource || type === MessageType.removeMap;
        this.actor.registerMessageHandler(type, (mapId, params, abortController) => {
            const failures = (this._layerFailures ??= new Map<string | number, {error: unknown}>());
            const previous = this.featureAdmissions.get(mapId) ?? Promise.resolve();
            const admission = previous.then(async () => {
                abortController?.signal.throwIfAborted();
                if (type === MessageType.setLayers || type === MessageType.removeMap) {
                    failures.delete(mapId);
                } else if (!isCleanup) {
                    const priorFailure = failures.get(mapId);
                    if (priorFailure) throw priorFailure.error;
                }
                try {
                    if (type === MessageType.setLayers) {
                        await prepareStyleLayers(params as LayerSpecification[]);
                    } else if (type === MessageType.updateLayers) {
                        await prepareStyleLayers((params as UpdateLayersParameters).layers);
                    } else if (type === MessageType.loadDEMTile || type === MessageType.removeDEMTile) {
                        await prepareDEMWorkerSource();
                    } else if (type === MessageType.loadTile || type === MessageType.reloadTile ||
                               type === MessageType.abortTile || type === MessageType.removeTile ||
                               type === MessageType.loadData || type === MessageType.getClusterExpansionZoom ||
                               type === MessageType.getClusterChildren || type === MessageType.getClusterLeaves) {
                        await prepareWorkerSource((params as WorkerTileParameters).type);
                    }
                } catch (error) {
                    if (isLayerMutation && !abortController?.signal.aborted) {
                        failures.set(mapId, {error});
                    }
                    throw error;
                }
                abortController?.signal.throwIfAborted();
                // Do not await operation completion: aborts and worker-to-main callbacks
                // must continue while tile/network work is pending.
                if (isLayerMutation) {
                    try {
                        return {rejected: false as const, result: await handler(mapId, params, abortController)};
                    } catch (error) {
                        if (!abortController?.signal.aborted) failures.set(mapId, {error});
                        throw error;
                    }
                }
                try {
                    return {rejected: false as const, result: handler(mapId, params, abortController)};
                } catch (error) {
                    return {rejected: true as const, error};
                }
            });
            const tail = admission.then(() => {}, () => {});
            this.featureAdmissions.set(mapId, tail);
            void tail.finally(() => {
                if (this.featureAdmissions.get(mapId) === tail) this.featureAdmissions.delete(mapId);
            });
            return admission.then(outcome => {
                if (outcome.rejected) throw outcome.error;
                return outcome.result;
            });
        });
    }

    private _getGlobalState(`
  );
  replace('new VectorTileWorkerSource(actor,', 'new (workerSourceConstructors.vector)(actor,');
  replace('new GeoJSONWorkerSource(actor,', 'new (workerSourceConstructors.geojson)(actor,');
  replace('new RasterDEMTileWorkerSource();', 'new demWorkerConstructor();');
  return code;
}
