import { disposeAll } from '../core/dispose.js';
import { withinClickSlop } from '../core/shown-item.js';
import { isAbortError } from '../core/errors.js';
import { isThreeInstancedMesh } from '../core/three-brands.js';
import { Group, Scene, type InstancedMesh, type MeshBasicMaterial, type Object3D, type Texture } from 'three';
import { LYRA_3D_CONTRACT, type Lyra3dEngine, type Lyra3dHost, type Lyra3dState, type Lyra3dStyle } from '../core/contract.js';
import { DEFAULT_ORBIT_CAMERA, LYRA_3D_WORLD_LIMIT, focusOrbitCamera, normalizeOrbitCamera, panBy, type Lyra3dOrbitCamera } from '../core/orbit.js';
import { clientLayoutScale, createLyra3dViewport, viewportDraw, type Lyra3dViewport, type ViewportDrawOptions } from '../core/viewport.js';
import { DEFAULT_LYRA_3D_STYLE, resolveLyra3dStyle, snapshotLyra3dStyle } from '../core/style.js';
import { copyTypedArray, inspectTypedArray } from '../core/typed-arrays.js';
import { startLyra3dTask, type Lyra3dTask, type Lyra3dTaskOptions } from '../core/worker.js';
import { snapshotGraphLayoutInput } from './layout-admission.js';
import { graphStorageBudgetError } from './node-mesh-storage.js';
import { createGraphIncrementalTaskKernel, type GraphTaskInput, type GraphTaskOutput } from './layout-task.js';
import type { GraphLayoutInput, GraphLayoutPinUpdate } from './types.js';
import { admitGraphSpatialAppearance, graphSpatialNodeMeshData, validateGraphSpatialSizes, type GraphSpatialAppearance } from './spatial-appearance.js';
import type { GraphNodeMesh } from './node-mesh.js';
import { createGraphSpatialNodes } from './spatial-nodes.js';
import { spatialPrimitiveCount } from './spatial-paths.js';
import { fitGraphCamera } from './graph-fit.js';
import { createGraphSpatialEdges } from './spatial-edges.js';
import { createGraphSpatialComposite, preflightGraphSpatialMeshes } from './spatial-composite.js';
import { admitGraphDecorations, createGraphDecorations, type GraphDecorationData } from './decorations.js';
import { changedVisualRows, snapshotVisualState, type VisualStateRows } from '../core/visual-state.js';
import { createGraphOrdinaryBatch } from './ordinary-batches.js';

/** Renderable graph inputs use the core world range: every coordinate is within ±10,000,000.
 * The standalone numerical layout kernel accepts a wider finite Float32 range. */
export interface GraphEngineData extends GraphLayoutInput, GraphDecorationData {
  /** Interleaved xyz coordinates within ±10,000,000; invalid replacements leave current data intact. */
  readonly positions?: Float32Array;
  /** Node diameters in CSS pixels. */
  sizes?: Float32Array;
  /** Optional screen-facing glyph and stroke paint for spatial diagram presentation. */
  spatialAppearance?: GraphSpatialAppearance;
  categories?: Uint16Array;
}
/** Presentation replacements for an admitted spatial graph, including curved strokes and arrows.
 * Layout, positions, sizes, categories and topology are not accepted. Omitted top-level fields
 * retain their values; a supplied spatialAppearance replaces that entire appearance object. */
export interface GraphEngineAppearance extends GraphDecorationData {
  readonly spatialAppearance?: GraphSpatialAppearance;
}
export interface GraphEngine extends Lyra3dEngine<GraphEngineData, Lyra3dOrbitCamera> {
  /** Applies pins atomically. Coordinates outside ±10,000,000 throw without changing positions or pins.
   * Each field is read once; a getter that disposes or replaces the graph retires the transaction. */
  setPins(update: GraphLayoutPinUpdate): void;
  /** Replaces spatial presentation atomically without restarting layout, changing pins or fitting the camera. */
  setAppearance(appearance: GraphEngineAppearance): void;
  /** Replaces bounded custom spatial node bodies without restarting layout. Undefined clears. */
  setNodeMeshes(meshes: readonly (GraphNodeMesh | null)[] | undefined): void;
  /** Enables a lazily loaded static glow; false cancels setup and releases effect attachments. */
  setGlow(enabled: boolean): Promise<void>;
}
export interface GraphEngineServices {
  viewport?: typeof createLyra3dViewport;
  labelCanvas?: () => HTMLCanvasElement;
  task?: (options: Lyra3dTaskOptions<GraphTaskInput, GraphTaskOutput>) => Lyra3dTask<GraphTaskInput>;
  /** Receives byte-addressable presentation storage at a custom replacement boundary. */
  storage?: (snapshot: GraphPresentationStorageReport) => void;
}

export interface GraphPresentationStorageReport {
  readonly previousCpuBytes: number;
  readonly candidateCpuBytes: number;
  readonly peakCpuBytes: number;
  readonly previousGpuAttributeBytes: number;
  readonly candidateGpuAttributeBytes: number;
  readonly peakGpuAttributeBytes: number;
  readonly previousGpuTextureBytes: number;
  readonly candidateGpuTextureBytes: number;
  readonly peakGpuTextureBytes: number;
  readonly canvasBackingEstimateBytes: number;
  readonly previousNonBufferAllowanceBytes: number;
  readonly candidateNonBufferAllowanceBytes: number;
  readonly peakNonBufferAllowanceBytes: number;
  readonly customAccountedBytes: number;
}

function renderablePositions(positions: Float32Array): boolean {
  return positions.every((value) => Number.isFinite(value) && Math.abs(value) <= LYRA_3D_WORLD_LIMIT);
}

/** Owns one scene and one replaceable layout task; host item order is nodes followed by edges.
 * A layout frame outside the core world range stops layout and reports an error while retaining
 * the last valid rendered positions. */
export function createGraphEngine(services: GraphEngineServices = {}): GraphEngine {
  let viewport: Lyra3dViewport | undefined;
  let host: Lyra3dHost | undefined;
  let disposed = false;
  let mounted = false;
  let glowRequested = false;
  let presentationOwner: { cancelled: boolean; published: boolean } | undefined;
  let presentationGeneration = 0;
  let publicationFailureReported = false;
  let revision = -1;
  let notifyDraw: ((revision: number) => void) | undefined;
  let generation = 0;
  let epoch = 0;
  let data: GraphEngineData | undefined;
  let positions: Float32Array = new Float32Array();
  let pins: Uint8Array = new Uint8Array();
  let unpinned = 0;
  let style: Lyra3dStyle = DEFAULT_LYRA_3D_STYLE;
  let camera = DEFAULT_ORBIT_CAMERA;
  let state: Lyra3dState = { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 };
  let task: Lyra3dTask<GraphTaskInput> | undefined;
  let meshes: InstancedMesh[] = [];
  let ordinary: ReturnType<typeof createGraphOrdinaryBatch> | undefined;
  let spatialNodes: ReturnType<typeof createGraphSpatialNodes> | undefined;
  let spatialComposite: ReturnType<typeof createGraphSpatialComposite> | undefined;
  let spatialEdges: ReturnType<typeof createGraphSpatialEdges> | undefined;
  let lastTransformState: Lyra3dState | undefined;
  let lastSpatialRevision = -1;
  let decorations: ReturnType<typeof createGraphDecorations> | undefined;
  let positionRevision = 0;
  let fittedDistance = DEFAULT_ORBIT_CAMERA.distance;
  let lastTransformStyle: Lyra3dViewport['style'] | undefined;
  let unframe: (() => void) | undefined;
  let detach: ReturnType<typeof attachDrag> | undefined;
  let cancelDrag: (() => void) | undefined;
  let observer: IntersectionObserver | undefined;
  let visible = true;
  let pendingSize: { width: number; height: number } | undefined;
  // A force layout resumes after a restored context only when the loss interrupted it.
  let layoutSettled = false, resumeLayoutOnRestore = false;
  const abortPresentation = () => { const error = new Error('Graph presentation replacement was superseded'); error.name = 'AbortError'; return error; };
  const refuseNestedPresentation = () => {
    if (!presentationOwner) return;
    if (!presentationOwner.published) { presentationOwner.cancelled = true; presentationGeneration++; }
    throw abortPresentation();
  };
  const failPublication = (current: Lyra3dViewport) => {
    if (disposed || viewport !== current || publicationFailureReported) return;
    publicationFailureReported = true;
    const reportingHost = host;
    // Publication already succeeded. Close the failed renderer before its deferred notification
    // can reenter the host, rather than reporting the accepted data as invalid geometry.
    try { disposeEngine(); } catch { /* Every owner was attempted; report one fixed engine failure. */ }
    queueMicrotask(() => reportingHost?.lost('error', 'Graph presentation cleanup failed'));
  };
  const presentationStorage = (roots: readonly Object3D[], composite: typeof spatialComposite, input: GraphEngineData | undefined, coordinates: Float32Array,
    pinBytes: Uint8Array, owners: readonly { allocationBuffers(): readonly ArrayBufferLike[] }[]) => {
    const buffers = new Set<ArrayBufferLike>(), attributes = new Set<object>(), textures = new Set<object>(); let gpu = 0, textureBytes = 0, canvasBytes = 0;
    const add = (value: unknown) => { if (ArrayBuffer.isView(value)) buffers.add(value.buffer); };
    add(coordinates); add(pinBytes);
    if (input) {
      for (const value of [input.source, input.target, input.sizes, input.categories, input.directed]) add(value);
      if (input.spatialAppearance) {
        for (const value of Object.values(input.spatialAppearance)) add(value);
        for (const body of graphSpatialNodeMeshData(input.spatialAppearance)?.nodeMeshes ?? []) if (body) { add(body.positions); add(body.normals); }
      }
    }
    const visit = (root: Object3D) => root.traverse(object => {
      const geometry = (object as InstancedMesh).geometry;
      if (!geometry) return;
      for (const attribute of [...Object.values(geometry.attributes), ...(geometry.index ? [geometry.index] : [])]) {
        const array = attribute.array;
        add(array);
        if (!attributes.has(attribute)) { attributes.add(attribute); gpu += array.byteLength; }
      }
      if (isThreeInstancedMesh(object)) for (const attribute of [object.instanceMatrix, object.instanceColor]) if (attribute) {
        add(attribute.array); if (!attributes.has(attribute)) { attributes.add(attribute); gpu += attribute.array.byteLength; }
      }
      const material = (object as InstancedMesh).material;
      for (const item of Array.isArray(material) ? material : material ? [material] : []) {
        const uniforms = (item as MeshBasicMaterial & { uniforms?: Record<string, { value: unknown }> }).uniforms;
        const values: unknown[] = [...Object.values(item), ...Object.values(uniforms ?? {}).map(uniform => uniform.value)];
        for (const value of values) {
          if (!value || typeof value !== 'object' || !('isTexture' in value) || value.isTexture !== true || textures.has(value)) continue;
          textures.add(value);
          const image = (value as Texture).image as { data?: unknown; width?: unknown; height?: unknown } | undefined;
          if (!image) continue;
          if (ArrayBuffer.isView(image.data)) { add(image.data); textureBytes += image.data.byteLength; }
          else if (typeof image.width === 'number' && typeof image.height === 'number' && Number.isSafeInteger(image.width) && Number.isSafeInteger(image.height)) {
            const bytes = image.width * image.height * 4; textureBytes += bytes; canvasBytes += bytes;
          }
        }
      }
    });
    for (const root of roots) visit(root);
    for (const owner of owners) for (const buffer of owner.allocationBuffers()) buffers.add(buffer);
    const allocation = composite?.allocations();
    if (allocation) for (const buffer of allocation.buffers) buffers.add(buffer);
    const cpu = [...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0);
    if (![cpu, gpu, textureBytes, canvasBytes].every(Number.isSafeInteger)) throw graphStorageBudgetError('Graph presentation storage exceeds its supported range');
    const custom = input?.spatialAppearance && graphSpatialNodeMeshData(input.spatialAppearance);
    // The host snapshot is outside engine traversal; reserve its payload plus row/color slots
    // explicitly rather than presenting these non-ArrayBuffer quantities as measured heap.
    const allowance = custom ? custom.payloadBytes + 16 * custom.customNodeCount + 16 * input!.nodeCount : 0;
    return { cpu, gpu, textureBytes, canvasBytes, buffers, allowance, custom: allocation?.customStorage?.accountedBytes ?? 0 };
  };
  const recordReplacementStorage = (current: Lyra3dViewport, next: GraphEngineData, coordinates: Float32Array,
    roots: readonly Object3D[], composite: typeof spatialComposite, candidatePins = pins,
    candidateOwners: readonly { allocationBuffers(): readonly ArrayBufferLike[] }[] = []) => {
    if (!(next.spatialAppearance && graphSpatialNodeMeshData(next.spatialAppearance)) && !data?.spatialAppearance?.nodeMeshes) return;
    const previousOwners = [...(ordinary ? [ordinary] : []), ...(spatialNodes ? [spatialNodes] : []), ...(spatialEdges ? [spatialEdges] : []), ...(decorations ? [decorations] : [])];
    const previous = presentationStorage([current.scene, current.pickScene], spatialComposite, data, positions, pins, previousOwners);
    const candidate = presentationStorage(roots, composite, next, coordinates, candidatePins, candidateOwners);
    const unique = new Set([...previous.buffers, ...candidate.buffers]);
    const peakCpuBytes = [...unique].reduce((sum, buffer) => sum + buffer.byteLength, 0);
    const customAccountedBytes = previous.custom + candidate.custom;
    if (!Number.isSafeInteger(peakCpuBytes) || customAccountedBytes > 96 * 1024 * 1024) throw graphStorageBudgetError('Graph custom replacement storage exceeds its budget');
    services.storage?.({ previousCpuBytes: previous.cpu, candidateCpuBytes: candidate.cpu, peakCpuBytes,
      previousGpuAttributeBytes: previous.gpu, candidateGpuAttributeBytes: candidate.gpu,
      peakGpuAttributeBytes: previous.gpu + candidate.gpu, previousGpuTextureBytes: previous.textureBytes, candidateGpuTextureBytes: candidate.textureBytes,
      peakGpuTextureBytes: previous.textureBytes + candidate.textureBytes, canvasBackingEstimateBytes: previous.canvasBytes + candidate.canvasBytes,
      previousNonBufferAllowanceBytes: previous.allowance, candidateNonBufferAllowanceBytes: candidate.allowance,
      peakNonBufferAllowanceBytes: previous.allowance + candidate.allowance, customAccountedBytes });
  };
  const stop = () => { generation += 1; const old = task; task = undefined; old?.stop(); };
  const clear = () => {
    const previous = { composite: spatialComposite, nodes: spatialNodes, edges: spatialEdges, decorations, ordinary };
    spatialComposite = undefined; spatialNodes = undefined; spatialEdges = undefined; decorations = undefined; ordinary = undefined; meshes = [];
    lastTransformState = undefined; lastSpatialRevision = -1; lastTransformStyle = undefined;
    disposeAll([() => previous.composite?.dispose(), () => previous.nodes?.dispose(), () => previous.edges?.dispose(), () => previous.decorations?.dispose(),
      () => previous.ordinary?.dispose()]);
  };
  const positionOf = (item: number) => {
    if (!data || !Number.isInteger(item) || item < 0 || item >= data.nodeCount) return null;
    return { x: positions[item * 3]!, y: positions[item * 3 + 1]!, z: positions[item * 3 + 2]! };
  };
  const paint = (rows?: VisualStateRows) => {
    if (!viewport || !data) return;
    if (spatialNodes) { transforms(rows); viewport.invalidate(); return; }
    if (meshes.length === 0) return;
    ordinary?.paint(viewport.style, state, rows);
    viewport.invalidate();
  };
  const transforms = (stateRows?: VisualStateRows, movedNode?: number) => {
    if (!viewport || !data || (!spatialNodes && meshes.length === 0)) return;
    if (spatialNodes && spatialEdges) {
      // Geometry, style and visual state have independent invalidations. Camera-only frames
      // update uniforms and may reorder translucent payloads without repainting source batches.
      if (lastTransformState === undefined) {
        spatialNodes.update(viewport, positions, state); spatialEdges.update(viewport, positionOf, state);
      } else {
        if (lastSpatialRevision !== positionRevision) {
          spatialNodes.updatePositions(viewport, positions); spatialEdges.updatePositions(viewport, positionOf);
        }
        if (lastTransformStyle !== viewport.style) {
          spatialNodes.updateStyle(viewport, state);
          spatialEdges.updateStyle(viewport, state, lastSpatialRevision === positionRevision);
        } else if (lastTransformState !== state) {
          const rows = stateRows === undefined ? changedVisualRows(lastTransformState, state, data.nodeCount + data.source.length) : stateRows;
          spatialNodes.updateState(viewport, state, rows); spatialEdges.updateState(viewport, state, rows);
        }
        spatialNodes.setView(viewport); spatialEdges.setView(viewport);
      }
      lastSpatialRevision = positionRevision; lastTransformStyle = viewport.style; lastTransformState = state;
      spatialComposite?.update(viewport); return;
    }
    ordinary?.updateTransforms(viewport, positions, positionRevision, movedNode);
  };
  const preparePresentation = (current: Lyra3dViewport, next: GraphEngineData, coordinates: Float32Array, isCurrent: () => boolean, candidatePins = pins) => {
    refuseNestedPresentation();
    const owner = { cancelled: false, published: false }; presentationOwner = owner;
    const live = () => !owner.cancelled && isCurrent();
    let handedOff = false;
    const releaseOwner = () => { if (presentationOwner === owner) presentationOwner = undefined; };
    let staging: Lyra3dViewport;
    let nodes: typeof spatialNodes, edges: typeof spatialEdges, composite: typeof spatialComposite, ornaments: typeof decorations;
    let ordinaryOwner: typeof ordinary;
    let legacy: InstancedMesh[] = [];
    const nextPositionOf = (row: number) => Number.isInteger(row) && row >= 0 && row < next.nodeCount
      ? { x: coordinates[row * 3]!, y: coordinates[row * 3 + 1]!, z: coordinates[row * 3 + 2]! } : null;
    let retired = false;
    const dispose = () => {
      if (retired) return; retired = true;
      try {
        disposeAll([() => ornaments?.dispose(), () => composite?.dispose(), () => edges?.dispose(), () => nodes?.dispose(),
          () => ordinaryOwner?.dispose()]);
      } finally { releaseOwner(); }
    };
    try {
      staging = Object.assign(Object.create(current) as Lyra3dViewport, { world: new Group(), pickWorld: new Group(), scene: new Scene() });
      if (next.spatialAppearance) {
        const input = { ...next, spatialAppearance: next.spatialAppearance }, custom = graphSpatialNodeMeshData(next.spatialAppearance);
        nodes = createGraphSpatialNodes(input, custom); edges = createGraphSpatialEdges(input); composite = createGraphSpatialComposite(nodes, edges, custom);
        nodes.pick.renderOrder = 1; nodes.update(current, coordinates, state); edges.update(current, nextPositionOf, state); composite.update(current);
        if (custom) composite.allocations();
      } else {
        ordinaryOwner = createGraphOrdinaryBatch(current, next); legacy = ordinaryOwner.meshes;
        ordinaryOwner.initializeStaging(coordinates, state);
      }
      const createCanvas = services.labelCanvas ? () => { const canvas = services.labelCanvas!(); if (!live()) throw abortPresentation(); return canvas; } : undefined;
      ornaments = createGraphDecorations(staging, next, createCanvas);
      if (!live()) { dispose(); return undefined; }
      ornaments.update({ positionOf: nextPositionOf, state, fittedDistance, revision: positionRevision + 1, time: 0 });
      recordReplacementStorage(current, next, coordinates, [...legacy, ...(nodes ? [nodes.pick] : []), ...(edges ? [edges.pick] : []),
        ...(composite ? [composite.mesh, ...(composite.customPick ? [composite.customPick] : [])] : []), staging.world, staging.pickWorld, staging.scene], composite, candidatePins,
        [...(nodes ? [nodes] : []), ...(edges ? [edges] : []), ornaments]);
      if (!live()) { dispose(); return undefined; }
      handedOff = true;
      return { staging, nodes, edges, composite, ornaments, ordinary: ordinaryOwner, legacy, dispose, owner, releaseOwner };
    } catch (error) {
      try { dispose(); } catch { /* Keep the construction error; every owner was attempted. */ }
      if (!live()) return undefined;
      throw error;
    } finally { if (!handedOff) releaseOwner(); }
  };
  const attachPresentation = (current: Lyra3dViewport, prepared: NonNullable<ReturnType<typeof preparePresentation>>) => {
    current.invalidate(true);
    // Reading the item under a press can lose the context, and the host may answer with a disposal.
    if (disposed) { prepared.dispose(); return; }
    const previous = { nodes: spatialNodes, edges: spatialEdges, composite: spatialComposite, decorations, ordinary };
    spatialNodes = prepared.nodes; spatialEdges = prepared.edges; spatialComposite = prepared.composite; decorations = prepared.ornaments; ordinary = prepared.ordinary; meshes = prepared.legacy;
    lastTransformState = undefined; lastSpatialRevision = -1; lastTransformStyle = undefined;
    current.world.add(...prepared.legacy.filter((_, index) => index % 2 === 0), ...(prepared.composite ? [prepared.composite.mesh] : []), ...prepared.staging.world.children);
    current.pickWorld.userData['nodeCount'] = data!.nodeCount;
    current.pickWorld.add(...prepared.legacy.filter((_, index) => index % 2 === 1), ...(prepared.nodes ? [prepared.nodes.pick] : []), ...(prepared.edges ? [prepared.edges.pick] : []), ...prepared.staging.pickWorld.children);
    if (prepared.composite?.customPick) { prepared.composite.customPick.renderOrder = 1; current.pickWorld.add(prepared.composite.customPick); }
    if (prepared.staging.scene.children.length) current.scene.add(...prepared.staging.scene.children);
    disposeAll([() => previous.composite?.dispose(), () => previous.nodes?.dispose(), () => previous.edges?.dispose(), () => previous.decorations?.dispose(),
      () => previous.ordinary?.dispose()]);
  };
  /** A label canvas callback can dispose or replace the engine; never adopt decorations it orphaned. */
  const attachDecorations = (current: Lyra3dViewport): boolean => {
    const next = data!, created = createGraphDecorations(current, next, services.labelCanvas);
    if (disposed || viewport !== current || data !== next) { created.dispose(); return false; }
    decorations = created; return true;
  };
  const build = () => {
    if (data?.spatialAppearance) {
      const custom = graphSpatialNodeMeshData(data.spatialAppearance);
      if (custom) preflightGraphSpatialMeshes(data.nodeCount, spatialPrimitiveCount({ ...data, spatialAppearance: data.spatialAppearance }), custom);
    }
    if (viewport && data?.spatialAppearance && graphSpatialNodeMeshData(data.spatialAppearance)) {
      const current = viewport, next = data, prepared = preparePresentation(current, next, positions, () => !disposed && viewport === current && data === next);
      if (!prepared) { if (!disposed && viewport === current && data === next) throw abortPresentation(); return; }
      prepared.owner.published = true;
      try { attachPresentation(current, prepared); } catch { failPublication(current); }
      finally { prepared.releaseOwner(); }
      return;
    }
    viewport?.invalidate(true);
    clear();
    if (!viewport || !data) return;
    viewport.pickWorld.userData['nodeCount'] = data.nodeCount;
    if (data.spatialAppearance) {
      const spatialData = { ...data, spatialAppearance: data.spatialAppearance };
      const custom = graphSpatialNodeMeshData(data.spatialAppearance);
      spatialNodes = createGraphSpatialNodes(spatialData, custom); spatialEdges = createGraphSpatialEdges(spatialData);
      spatialNodes.pick.renderOrder = 1;
      spatialComposite = createGraphSpatialComposite(spatialNodes, spatialEdges, custom);
      viewport.world.add(spatialComposite.mesh); viewport.pickWorld.add(spatialEdges.pick, spatialNodes.pick);
      if (spatialComposite.customPick) { spatialComposite.customPick.renderOrder = 1; viewport.pickWorld.add(spatialComposite.customPick); }
      if (!attachDecorations(viewport)) return;
      transforms(); paint(); return;
    }
    ordinary = createGraphOrdinaryBatch(viewport, data); meshes = ordinary.meshes;
    ordinary.initializeLive();
    if (!attachDecorations(viewport)) return;
    transforms(); paint();
  };
  const setAppearance = (appearance: GraphEngineAppearance) => {
    if (disposed) return;
    refuseNestedPresentation();
    if (!data?.spatialAppearance) throw new Error('Graph appearance requires spatial data');
    const previousData = data, previousViewport = viewport, previousGeneration = presentationGeneration;
    if (!appearance || typeof appearance !== 'object') throw new TypeError('Invalid graph appearance');
    const allowed = new Set(['spatialAppearance', 'labels', 'edgeLabels', 'nodeLabels', 'withEdgeLabels', 'edgeLabelMinZoom', 'directed', 'particlesPerEdge', 'particleSpeed']);
    const values: Record<string, unknown> = {};
    for (const key of Reflect.ownKeys(appearance)) {
      if (typeof key !== 'string' || !allowed.has(key)) throw new TypeError('Invalid graph appearance field');
      const descriptor = Object.getOwnPropertyDescriptor(appearance, key);
      if (!descriptor || !('value' in descriptor)) throw new TypeError('Invalid graph appearance field');
      values[key] = descriptor.value;
    }
    if (disposed || data !== previousData || viewport !== previousViewport) return;
    const merged = { ...previousData, ...values } as GraphEngineData;
    if (!merged.spatialAppearance) throw new TypeError('Invalid graph appearance');
    const currentTransaction = () => !disposed && data === previousData && viewport === previousViewport && presentationGeneration === previousGeneration;
    let spatialAppearance: GraphSpatialAppearance;
    try { spatialAppearance = admitGraphSpatialAppearance(merged.spatialAppearance, previousData.nodeCount, previousData.source.length, currentTransaction); }
    catch (error) { if (!currentTransaction()) return; throw error; }
    const next = { ...merged, ...admitGraphDecorations(merged, previousData.nodeCount, previousData.source.length), spatialAppearance };
    validateGraphSpatialSizes(next.sizes, next.nodeCount, spatialAppearance);
    const edgePrimitives = spatialPrimitiveCount(next), custom = graphSpatialNodeMeshData(spatialAppearance);
    if (custom) preflightGraphSpatialMeshes(next.nodeCount, edgePrimitives, custom);
    if (spatialAppearance.dangling) for (let edge = 0; edge < next.source.length; edge++) if (spatialAppearance.dangling[edge] && next.source[edge] !== next.target[edge]) throw new RangeError('Dangling layout endpoints must share the source row');
    if (disposed || data !== previousData || viewport !== previousViewport) return;
    if (!viewport) { data = next; return; }
    const current = viewport;
    const prepared = preparePresentation(current, next, positions, currentTransaction);
    if (!prepared) return;
    if (!currentTransaction()) { prepared.dispose(); return; }
    prepared.owner.published = true;
    data = next;
    try { attachPresentation(current, prepared); }
    catch { failPublication(current); }
    finally { prepared.releaseOwner(); }
  };
  const start = () => {
    stop(); epoch = 0; layoutSettled = false;
    if (!viewport || !data || disposed || unpinned === 0) return;
    if (viewport.lost) { resumeLayoutOnRestore = true; return; }
    const active = generation;
    const current = viewport, nodeCount = data.nodeCount;
    const next = (services.task ?? startLyra3dTask)({
      input: { type: 'start', data: { nodeCount: data.nodeCount, source: data.source, target: data.target, options: data.options, positions: positions.slice(), pinned: pins.slice() } },
      kernel: createGraphIncrementalTaskKernel,
      worker: () => new Worker(new URL('./layout.worker.js', import.meta.url), { type: 'module' }),
      onOutput(output, done) {
        if (disposed || generation !== active || viewport !== current || output.epoch !== epoch) return;
        // Accept only an attached owned frame of exactly one xyz row per node.
        const frame = inspectTypedArray(output.positions, ['Float32Array']);
        if (!frame || frame.length !== nodeCount * 3) { stop(); host?.lost('error', 'Graph layout failed'); return; }
        if (!renderablePositions(frame.view)) {
          stop(); host?.lost('error', 'Graph layout exceeded the supported world range'); return;
        }
        layoutSettled = done === true;
        if (current.style.reducedMotion && !done) return;
        positions = frame.view; positionRevision += 1; transforms(); current.invalidate();
      },
      onError() { if (!disposed && generation === active) { stop(); host?.lost('error', 'Graph layout failed'); } },
    });
    if (disposed || generation !== active) next.stop(); else task = next;
  };
  const setPins = (update: GraphLayoutPinUpdate) => {
    if (disposed || !data) return;
    refuseNestedPresentation();
    if (update === null || typeof update !== 'object') throw new TypeError('Invalid graph pin transaction');
    // Each field is read once; a reentrant disposal or replacement in a getter retires this transaction.
    const current = data, rawIndices: unknown = update.indices, rawPositions: unknown = update.positions, rawPinned: unknown = update.pinned;
    if (disposed || data !== current) return;
    // Validate only the transaction; a drag must not copy the entire graph to validate one node.
    const checkedIndices = inspectTypedArray(rawIndices, ['Uint32Array']);
    const checkedPositions = inspectTypedArray(rawPositions, ['Float32Array']);
    const checkedPinned = inspectTypedArray(rawPinned, ['Uint8Array']);
    if (
      !checkedIndices || checkedIndices.length > current.nodeCount ||
      !checkedPositions || checkedPositions.length !== checkedIndices.length * 3 ||
      !checkedPinned || checkedPinned.length !== checkedIndices.length
    ) {
      throw new RangeError('Invalid graph pin transaction');
    }
    const copy = {
      indices: copyTypedArray(checkedIndices),
      positions: copyTypedArray(checkedPositions),
      pinned: copyTypedArray(checkedPinned),
    };
    if (!copy.positions.every(Number.isFinite) || !copy.pinned.every((value) => value === 0 || value === 1)) {
      throw new RangeError('Invalid graph pin transaction');
    }
    if (!renderablePositions(copy.positions)) throw new RangeError('Graph pin coordinates exceed the supported world range');
    const seen = new Set<number>();
    for (const index of copy.indices) {
      if (index >= current.nodeCount || seen.has(index)) throw new RangeError('Invalid graph pin index');
      seen.add(index);
    }
    for (let i = 0; i < copy.indices.length; i += 1) {
      const index = copy.indices[i]!;
      unpinned += pins[index]! - copy.pinned[i]!;
      positions.set(copy.positions.subarray(i * 3, i * 3 + 3), index * 3); pins[index] = copy.pinned[i]!;
    }
    epoch += 1; positionRevision += 1;
    const movedNode = !task && unpinned === 0 && copy.indices.length === 1 ? copy.indices[0] : undefined;
    if (task) { layoutSettled = false; task.update({ type: 'pins', update: copy }); }
    else if (unpinned) start();
    transforms(undefined, movedNode); viewport?.invalidate();
  };
  type NodePress = { id: number; item: number; startX: number; startY: number; scaleX: number; scaleY: number; position: { x: number; y: number; z: number }; pinned: number; moved: boolean };
  const attachDrag = (current: Lyra3dViewport, replaced?: NodePress) => {
    let drag = replaced;
    const cancel = () => {
      if (!drag) return;
      const previous = drag; drag = undefined;
      if (previous.moved && !disposed && data) {
        setPins({ indices: new Uint32Array([previous.item]), positions: new Float32Array([previous.position.x, previous.position.y, previous.position.z]), pinned: new Uint8Array([previous.pinned]) });
      }
      if (current.canvas.hasPointerCapture(previous.id)) current.canvas.releasePointerCapture(previous.id);
    };
    const pressed = (event: PointerEvent) => {
      const rect = current.canvas.getBoundingClientRect();
      const { scaleX, scaleY } = clientLayoutScale(rect, current);
      const x = (event.clientX - rect.left) * scaleX, y = (event.clientY - rect.top) * scaleY;
      const item = current.clickedItem ? current.clickedItem(x, y) : current.pickAt(x, y);
      return { item, scaleX, scaleY };
    };
    const down = (event: PointerEvent) => {
      if (drag && drag !== replaced) { event.stopImmediatePropagation(); return; }
      if (event.button !== 0 || !event.isPrimary || event.shiftKey || current.lost) return;
      const { item, scaleX, scaleY } = pressed(event);
      const position = item == null ? null : positionOf(item);
      if (!position || item == null) return;
      event.stopImmediatePropagation();
      drag = { id: event.pointerId, item, startX: event.clientX, startY: event.clientY, scaleX, scaleY, position, pinned: pins[item]!, moved: false };
      try {
        current.canvas.setPointerCapture(event.pointerId);
      } catch {
        // An uncapturable pointer still drags while it stays over the canvas.
      }
    };
    const move = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      event.stopImmediatePropagation();
      if (!drag.moved && withinClickSlop(event, drag)) return;
      const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
      // The pressed node was replaced, so there is nothing to drag.
      if (drag === replaced) { cancel(); return; }
      drag.moved = true;
      const nodeProjection = current.project(drag.position);
      const targetProjection = current.project(current.orbit.target);
      if (!nodeProjection || !targetProjection) return;
      const depthScale = targetProjection.scale / nodeProjection.scale;
      const shifted = panBy(current.orbit, -dx * drag.scaleX * depthScale, -dy * drag.scaleY * depthScale, current);
      const target = current.orbit.target;
      try {
        setPins({ indices: new Uint32Array([drag.item]), positions: new Float32Array([drag.position.x + shifted.target.x - target.x, drag.position.y + shifted.target.y - target.y, drag.position.z + shifted.target.z - target.z]), pinned: new Uint8Array([1]) });
      } catch {
        // A drag past the supported world range keeps the node at its last accepted position.
      }
    };
    const end = (event: PointerEvent) => {
      // The replacement itself gave up the capture of a press that goes on.
      if (!drag || drag.id !== event.pointerId || (drag === replaced && event.type === 'lostpointercapture')) return;
      event.stopImmediatePropagation();
      const previous = drag; drag = undefined;
      if (event.type !== 'pointerup' && previous.moved) setPins({ indices: new Uint32Array([previous.item]), positions: new Float32Array(Object.values(previous.position)), pinned: new Uint8Array([previous.pinned]) });
      if (current.canvas.hasPointerCapture(event.pointerId)) current.canvas.releasePointerCapture(event.pointerId);
      if (event.type !== 'pointerup' || previous.moved || !withinClickSlop(event, previous)) return;
      const item = previous === replaced ? pressed(event).item : previous.item;
      if (item !== undefined) host?.pick(item, { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey, double: false });
    };
    current.canvas.addEventListener('pointerdown', down, true);
    current.canvas.addEventListener('pointermove', move, true);
    current.canvas.addEventListener('webglcontextlost', cancel, true);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) current.canvas.addEventListener(name, end as EventListener, true);
    cancelDrag = cancel;
    // A press that has not moved yet goes on after a replacement, so data on every frame leaves clicks working.
    return (replacing = false) => {
      if (cancelDrag === cancel) cancelDrag = undefined;
      const previous = drag; drag = undefined;
      if (previous && current.canvas.hasPointerCapture(previous.id)) current.canvas.releasePointerCapture(previous.id);
      current.canvas.removeEventListener('pointerdown', down, true); current.canvas.removeEventListener('pointermove', move, true);
      current.canvas.removeEventListener('webglcontextlost', cancel, true);
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) current.canvas.removeEventListener(name, end as EventListener, true);
      return replacing && !previous?.moved ? previous : undefined;
    };
  };
  function disposeEngine(): void {
    if (disposed) return;
    notifyDraw = undefined;
    disposed = true; presentationGeneration++; if (presentationOwner) presentationOwner.cancelled = true;
    const current = viewport, previousDetach = detach, previousFrame = unframe, previousObserver = observer;
    viewport = undefined; detach = undefined; cancelDrag = undefined; unframe = undefined; observer = undefined; host = undefined; data = undefined;
    positions = new Float32Array(); pins = new Uint8Array();
    disposeAll([stop, () => previousObserver?.disconnect(), () => previousDetach?.(), () => previousFrame?.(), clear, () => current?.dispose()]);
  }
  const engine: GraphEngine = {
    contract: LYRA_3D_CONTRACT,
    async mount(container, nextHost) {
      if (disposed || mounted) throw new Error('Graph engine cannot be mounted twice');
      mounted = true;
      host = nextHost;
      let drawing = -1, drawn = -1;
      const options: ViewportDrawOptions = {
        [viewportDraw]() {
          if (drawing !== revision || drawing === drawn) return;
          drawn = drawing;
          notifyDraw?.(drawn);
        },
      };
      const createViewport = (): Lyra3dViewport => (services.viewport ?? createLyra3dViewport)(container, {
        hover: (item) => { if (!disposed) host?.hover(item); },
        pick: (item, modifiers) => { if (!disposed) host?.pick(item, modifiers); },
        camera: (value) => { if (!disposed) host?.camera(value); },
        rendering: (info) => { if (!disposed) host?.rendering?.(info); },
        lost: (reason, detail) => {
          cancelDrag?.(); resumeLayoutOnRestore ||= task !== undefined && !layoutSettled; stop();
          if (!disposed) host?.lost(reason, detail);
        },
        restored: () => {
          if (disposed) return;
          const resume = resumeLayoutOnRestore; resumeLayoutOnRestore = false;
          if (resume) start();
          host?.restored?.();
        },
      }, options);
      let current: Lyra3dViewport;
      try { current = createViewport(); } catch (error) { host = undefined; throw error; }
      if (disposed) { current.dispose(); return; }
      viewport = current;
      try {
        current.setStyle(style); current.setOrbit(camera);
        if (pendingSize) current.resize(pendingSize.width, pendingSize.height);
        if (disposed || viewport !== current) return;
        unframe = current.onFrame((time) => {
          drawing = revision;
          transforms();
          if (decorations?.update({ positionOf, state, fittedDistance, revision: positionRevision, time }) && visible) current.invalidate();
        });
        detach = attachDrag(current); build();
        // Publication cleanup or a label canvas callback can retire this mount synchronously.
        if (disposed || viewport !== current) return;
        const Observer = container.ownerDocument?.defaultView?.IntersectionObserver;
        if (Observer) {
          observer = new Observer((entries) => {
            if (disposed) return;
            const entry = entries.at(-1);
            if (!entry) return;
            const wasVisible = visible;
            visible = entry.isIntersecting;
            if (visible && !wasVisible) viewport?.invalidate();
          });
          observer.observe(container);
        }
        const mountData = data;
        if (glowRequested) {
          try { await current.setGlow(true); }
          catch (error) {
            // Disabling glow, a style or context change, or disposal supersedes setup; the mount
            // itself stays valid, and a context loss resumes through the restore path.
            if (!isAbortError(error)) throw error;
          }
        }
        if (disposed || viewport !== current) return;
        if (data === mountData && !task && !layoutSettled && !resumeLayoutOnRestore) start();
      } catch (error) {
        if (viewport === current) {
          const prevDetach = detach, prevFrame = unframe, prevObserver = observer;
          viewport = undefined; detach = undefined; cancelDrag = undefined; unframe = undefined; observer = undefined; host = undefined;
          disposeAll([stop, () => prevObserver?.disconnect(), () => prevDetach?.(), () => prevFrame?.(), clear, () => current.dispose()]);
        }
        throw error;
      }
    },
    setData(input, nextRevision) {
      if (disposed) return;
      refuseNestedPresentation();
      const previousData = data, previousViewport = viewport, previousRevision = revision, previousGeneration = presentationGeneration;
      const currentTransaction = () => !disposed && data === previousData && viewport === previousViewport && revision === previousRevision && presentationGeneration === previousGeneration;
      if (!Number.isSafeInteger(nextRevision) || nextRevision <= revision) throw new RangeError('Graph revision must increase');
      const layout = snapshotGraphLayoutInput(input);
      if (!currentTransaction()) return;
      if (layout.positions && !renderablePositions(layout.positions)) throw new RangeError('Graph positions exceed the supported world range');
      const decorationData = admitGraphDecorations(input, layout.nodeCount, layout.source.length);
      if (!currentTransaction()) return;
      const rawSizes = input.sizes;
      let sizes: Float32Array | undefined;
      if (rawSizes !== undefined) {
        const checkedSizes = inspectTypedArray(rawSizes, ['Float32Array']);
        if (!checkedSizes || checkedSizes.length !== layout.nodeCount) throw new RangeError('Invalid graph node sizes');
        sizes = copyTypedArray(checkedSizes);
      }
      const rawCategories = input.categories;
      let categories: Uint16Array | undefined;
      if (rawCategories !== undefined) {
        const checkedCategories = inspectTypedArray(rawCategories, ['Uint16Array']);
        if (!checkedCategories || checkedCategories.length !== layout.nodeCount) throw new RangeError('Invalid graph categories');
        categories = copyTypedArray(checkedCategories);
      }
      const rawSpatialAppearance = input.spatialAppearance;
      let spatialAppearance: GraphSpatialAppearance | undefined;
      try { spatialAppearance = rawSpatialAppearance === undefined ? undefined : admitGraphSpatialAppearance(rawSpatialAppearance, layout.nodeCount, layout.source.length, currentTransaction); }
      catch (error) { if (!currentTransaction()) return; throw error; }
      if (!currentTransaction()) return;
      if (spatialAppearance) validateGraphSpatialSizes(sizes, layout.nodeCount, spatialAppearance);
      if (spatialAppearance) {
        const edgePrimitives = spatialPrimitiveCount({ ...layout, directed: decorationData.directed, spatialAppearance });
        const custom = graphSpatialNodeMeshData(spatialAppearance);
        if (custom) preflightGraphSpatialMeshes(layout.nodeCount, edgePrimitives, custom);
      }
      if (spatialAppearance?.dangling) for (let edge = 0; edge < layout.source.length; edge++) {
        if (spatialAppearance.dangling[edge] && layout.source[edge] !== layout.target[edge]) throw new RangeError('Dangling layout endpoints must share the source row');
      }
      if (sizes && !sizes.every((value) => Number.isFinite(value) && value >= 0)) throw new RangeError('Invalid graph node sizes');
      const nextPositions = layout.positions ?? new Float32Array(layout.nodeCount * 3);
      if (!layout.positions) {
        let seed = layout.options.seed;
        const radius = Math.max(10, Math.cbrt(layout.nodeCount) * 10);
        for (let i = 0; i < nextPositions.length; i += 1) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; nextPositions[i] = (seed / 4294967296 - 0.5) * radius; }
      }
      const nextData: GraphEngineData = {
        nodeCount: layout.nodeCount, source: layout.source, target: layout.target, options: { ...layout.options },
        ...decorationData, spatialAppearance, sizes, categories,
      };
      const nextPins = layout.pinned ?? new Uint8Array(layout.nodeCount).fill(layout.positions ? 1 : 0);
      if (!currentTransaction()) return;
      if (viewport) {
        const current = viewport;
        const prepared = preparePresentation(current, nextData, nextPositions, currentTransaction, nextPins);
        if (!currentTransaction() || !prepared) { prepared?.dispose(); return; }
        const previousDetach = detach, previousTask = task;
        detach = undefined; cancelDrag = undefined; task = undefined; generation++;
        prepared.owner.published = true;
        revision = nextRevision; data = nextData; positions = nextPositions; pins = nextPins; unpinned = layout.unpinned; positionRevision++;
        let failed = false, press: NodePress | undefined;
        try {
          // New ownership is reachable by dispose before any retired-owner callback runs.
          try { attachPresentation(current, prepared); } catch { failed = true; }
          try { press = previousDetach?.(true); } catch { failed = true; }
          try { previousTask?.stop(); } catch { failed = true; }
          if (!failed && !disposed && viewport === current && data === nextData) {
            try { detach = attachDrag(current, press); start(); } catch { failed = true; }
          }
        } finally { prepared.releaseOwner(); }
        if (failed) failPublication(current);
        return;
      }
      revision = nextRevision;
      data = nextData;
      positionRevision += 1;
      positions = nextPositions; pins = nextPins; unpinned = layout.unpinned;
    },
    setStyle(next) {
      if (disposed) return;
      const owned = snapshotLyra3dStyle(next);
      // Inspecting a proxy can dispose the engine.
      if (disposed) return;
      style = owned; viewport?.setStyle(owned); transforms(); paint();
    },
    setState(next) {
      if (disposed) return;
      const update = snapshotVisualState(next, state, data ? data.nodeCount + data.source.length : 0);
      if (!update.changed) return;
      state = update.state; paint(update.rows);
    },
    setCamera(next) { if (!disposed) { camera = normalizeOrbitCamera(next); viewport?.setOrbit(camera); } },
    fit(padding) {
      // World-unit glyphs default to the pending style's point size before mounting, exactly as the
      // mounted viewport resolves it.
      const { pointSize } = viewport?.style ?? resolveLyra3dStyle(style);
      camera = fitGraphCamera(data, positions, pointSize, viewport ?? pendingSize ?? { width: 1, height: 1 }, padding);
      fittedDistance = camera.distance; viewport?.setOrbit(camera); return camera;
    },
    focus(item, zoom) { const point = positionOf(item); if (!point) return null; camera = focusOrbitCamera(viewport?.orbit ?? camera, point, zoom); viewport?.setOrbit(camera); return camera; },
    pick: (x, y) => viewport?.pickAt(x, y) ?? null,
    project(item) { const point = positionOf(item); return point ? viewport?.project(point) ?? null : null; },
    positionOf,
    // A dragged node pins through the inner function and stays under the pointer.
    setPins(update) { viewport?.invalidate(true); setPins(update); },
    setAppearance,
    setNodeMeshes(meshes) {
      if (disposed) return;
      if (!data?.spatialAppearance) throw new Error('Graph node meshes require spatial data');
      setAppearance({ spatialAppearance: { ...data.spatialAppearance, nodeMeshes: meshes } });
    },
    async setGlow(enabled) {
      if (typeof enabled !== 'boolean') throw new TypeError('Glow must be a boolean');
      if (disposed) return;
      glowRequested = enabled;
      await viewport?.setGlow(enabled);
    },
    resize(width, height) {
      if (disposed) return;
      if (Number.isFinite(width) && width >= 0 && Number.isFinite(height) && height >= 0) pendingSize = { width, height };
      viewport?.resize(width, height);
    },
    dispose: disposeEngine,
  };
  // The graph host detects this capability across package versions without changing contract 1.
  return Object.defineProperty(engine, Symbol.for('@aceshooting/lyra-3d/graph.onDraw'), {
    value(notify: (revision: number) => void) { if (!disposed) notifyDraw = notify; },
  });
}
