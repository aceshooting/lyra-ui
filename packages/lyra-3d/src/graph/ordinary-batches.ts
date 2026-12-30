import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { Lyra3dState } from '../core/contract.js';
import { disposeAll } from '../core/dispose.js';
import { markAttributeFull, markAttributeRows } from '../core/attribute-updates.js';
import { createPaintColors, type PaintColors } from '../core/paint-colors.js';
import { createPickColors, createPickMaterial } from '../core/picking.js';
import type { ResolvedLyra3dStyle } from '../core/style.js';
import type { Lyra3dViewport } from '../core/viewport.js';
import type { VisualStateRows } from '../core/visual-state.js';
import { graphItemColor } from './decorations.js';

export type GraphOrdinaryView = Pick<Lyra3dViewport, 'width' | 'height' | 'orbit' | 'style'>;
/** Native owners only; columns, state and viewports never enter a retirement record. */
interface GraphOrdinaryResources {
  readonly nodes: InstancedMesh<SphereGeometry, MeshBasicMaterial>;
  readonly nodePick: InstancedMesh<SphereGeometry, MeshBasicMaterial>;
  readonly edges: InstancedMesh<CylinderGeometry, MeshBasicMaterial>;
  readonly edgePick: InstancedMesh<CylinderGeometry, MeshBasicMaterial>;
  disposed: boolean;
}
export interface GraphOrdinaryBatch {
  updateTransforms(view: GraphOrdinaryView, positions: Float32Array, revision: number, movedNode?: number): void;
  paint(style: ResolvedLyra3dStyle, state: Lyra3dState, rows?: VisualStateRows): void;
  allocationBuffers(): readonly ArrayBufferLike[];
  dispose(): void;
}

type OrdinaryGeometry = SphereGeometry | CylinderGeometry;
type OrdinaryMesh = InstancedMesh<OrdinaryGeometry, MeshBasicMaterial>;
type OrdinaryProjection = GraphOrdinaryView & Pick<Lyra3dViewport, 'project'>;
interface OrdinaryColumns {
  readonly nodeCount: number;
  readonly source: Uint32Array;
  readonly target: Uint32Array;
  readonly sizes?: Float32Array;
  readonly categories?: Uint16Array;
}
function ordinaryColumns(data: OrdinaryColumns): OrdinaryColumns {
  return { nodeCount: data.nodeCount, source: data.source, target: data.target, sizes: data.sizes, categories: data.categories };
}
/** Build on the first single-node move. Filling backwards turns the end offsets into
 * start offsets in place and leaves each node's edge rows sorted for upload. */
function incidentEdges({ nodeCount, source, target }: OrdinaryColumns) {
  const offsets = new Uint32Array(nodeCount + 1);
  for (let edge = 0; edge < source.length; edge++) {
    const a = source[edge]!, b = target[edge]!;
    offsets[a]!++;
    if (a !== b) offsets[b]!++;
  }
  for (let node = 1; node <= nodeCount; node++) offsets[node]! += offsets[node - 1]!;
  const rows = new Uint32Array(offsets[nodeCount]!);
  for (let edge = source.length - 1; edge >= 0; edge--) {
    const a = source[edge]!, b = target[edge]!;
    rows[--offsets[a]!] = edge;
    if (a !== b) rows[--offsets[b]!] = edge;
  }
  return { offsets, rows };
}
function resourceMeshes(resources: GraphOrdinaryResources): OrdinaryMesh[] {
  return [resources.nodes, resources.nodePick, resources.edges, resources.edgePick];
}
function ordinaryBuffers(meshes: readonly OrdinaryMesh[]): ArrayBufferLike[] {
  const buffers = new Set<ArrayBufferLike>();
  for (const mesh of meshes) {
    for (const attribute of Object.values(mesh.geometry.attributes)) buffers.add(attribute.array.buffer);
    if (mesh.geometry.index) buffers.add(mesh.geometry.index.array.buffer);
    buffers.add(mesh.instanceMatrix.array.buffer);
    if (mesh.instanceColor) buffers.add(mesh.instanceColor.array.buffer);
  }
  return [...buffers];
}
function ordinaryResources(meshes: readonly OrdinaryMesh[]): GraphOrdinaryResources {
  return { nodes: meshes[0] as GraphOrdinaryResources['nodes'], nodePick: meshes[1] as GraphOrdinaryResources['nodePick'],
    edges: meshes[2] as GraphOrdinaryResources['edges'], edgePick: meshes[3] as GraphOrdinaryResources['edgePick'], disposed: false };
}
/** Attempts all native releases, even when parent removal or a disposal listener throws. */
function disposeGraphOrdinaryResources(resources: GraphOrdinaryResources): void {
  if (resources.disposed) return;
  resources.disposed = true;
  disposeAll([...resourceMeshes(resources).flatMap(mesh => [() => mesh.removeFromParent(), () => mesh.material.dispose(), () => mesh.dispose()]),
    () => resources.nodes.geometry.dispose(), () => resources.edges.geometry.dispose()]);
}

/** Shared scalar kernels for legacy initialization and live updates. */
function createOrdinaryController(data: OrdinaryColumns, meshes: readonly OrdinaryMesh[]) {
  let columns: OrdinaryColumns | undefined = ordinaryColumns(data);
  data = undefined as never;
  const color = new Color(), matrix = new Matrix4(), point = new Vector3(), scale = new Vector3();
  const rotation = new Quaternion(), direction = new Vector3(), up = new Vector3(0, 1, 0);
  const scratchA = { x: 0, y: 0, z: 0 }, scratchB = { x: 0, y: 0, z: 0 };
  let lastRevision = -1, lastWidth = -1, lastHeight = -1;
  let lastYaw = Number.NaN, lastPitch = Number.NaN, lastDistance = Number.NaN;
  let lastTargetX = Number.NaN, lastTargetY = Number.NaN, lastTargetZ = Number.NaN;
  let lastStyle: ResolvedLyra3dStyle | undefined;
  let incident: ReturnType<typeof incidentEdges> | undefined;
  const viewMatches = (view: GraphOrdinaryView, revision: number) => {
    const orbit = view.orbit;
    return lastRevision === revision && lastWidth === view.width && lastHeight === view.height &&
      lastYaw === orbit.yaw && lastPitch === orbit.pitch && lastDistance === orbit.distance &&
      lastTargetX === orbit.target.x && lastTargetY === orbit.target.y && lastTargetZ === orbit.target.z;
  };
  const rememberView = (view: GraphOrdinaryView, revision: number) => {
    const orbit = view.orbit;
    lastRevision = revision; lastWidth = view.width; lastHeight = view.height;
    lastYaw = orbit.yaw; lastPitch = orbit.pitch; lastDistance = orbit.distance;
    lastTargetX = orbit.target.x; lastTargetY = orbit.target.y; lastTargetZ = orbit.target.z;
  };
  const writeRow = (kind: number, row: number, view: OrdinaryProjection, positions: Float32Array) => {
    const data = columns!, index = kind === 0 ? row : data.source[row]!;
    const a3 = index * 3;
    scratchA.x = positions[a3]!; scratchA.y = positions[a3 + 1]!; scratchA.z = positions[a3 + 2]!;
    if (kind === 0) {
      point.set(scratchA.x, scratchA.y, scratchA.z); rotation.identity();
      const projection = view.project(scratchA);
      const radius = projection ? (data.sizes?.[row] ?? view.style.pointSize) / (2 * projection.scale) : 0;
      scale.setScalar(radius);
    } else {
      const b3 = data.target[row]! * 3;
      scratchB.x = positions[b3]!; scratchB.y = positions[b3 + 1]!; scratchB.z = positions[b3 + 2]!;
      point.set((scratchA.x + scratchB.x) / 2, (scratchA.y + scratchB.y) / 2, (scratchA.z + scratchB.z) / 2);
      direction.set(scratchB.x - scratchA.x, scratchB.y - scratchA.y, scratchB.z - scratchA.z);
      const length = direction.length();
      rotation.setFromUnitVectors(up, length ? direction.divideScalar(length) : up);
      const projection = view.project(point), radius = projection ? view.style.lineWidth / (2 * projection.scale) : 0;
      scale.set(radius, length, radius);
    }
    matrix.compose(point, rotation, scale);
    meshes[kind * 2]!.setMatrixAt(row, matrix); meshes[kind * 2 + 1]!.setMatrixAt(row, matrix);
  };
  const paintRow = (kind: number, row: number, style: ResolvedLyra3dStyle, state: Lyra3dState, paintColor?: PaintColors) => {
    const data = columns!, item = kind === 0 ? row : data.nodeCount + row;
    const base = kind === 0 ? style.palette[(data.categories?.[row] ?? 0) % style.palette.length]! : style.muted;
    meshes[kind * 2]!.setColorAt(row, graphItemColor(style, state, item, base, color, paintColor));
  };
  const pickRow = (kind: number, row: number, colors: Float32Array) => {
    const item = kind === 0 ? row : columns!.nodeCount + row;
    color.setRGB(colors[item * 3]!, colors[item * 3 + 1]!, colors[item * 3 + 2]!);
    meshes[kind * 2 + 1]!.setColorAt(row, color);
  };
  return {
    writeRow, paintRow, pickRow,
    quiesce() { columns = undefined; incident = undefined; lastRevision = -1; lastStyle = undefined; },
    allocationBuffers() {
      const buffers = ordinaryBuffers(meshes);
      if (incident) buffers.push(incident.offsets.buffer, incident.rows.buffer);
      return buffers;
    },
    updateTransforms(view: OrdinaryProjection, positions: Float32Array, revision: number, movedNode?: number) {
      if (!columns) return;
      if (viewMatches(view, revision) && lastStyle === view.style) return;
      if (movedNode !== undefined && viewMatches(view, revision - 1) && lastStyle === view.style) {
        writeRow(0, movedNode, view, positions);
        markAttributeRows(meshes[0]!.instanceMatrix, [movedNode]);
        markAttributeRows(meshes[1]!.instanceMatrix, [movedNode]);
        if (columns.source.length) {
          incident ??= incidentEdges(columns);
          const { rows, offsets } = incident;
          const edges = rows.subarray(offsets[movedNode], offsets[movedNode + 1]);
          for (const edge of edges) writeRow(1, edge, view, positions);
          markAttributeRows(meshes[2]!.instanceMatrix, edges);
          markAttributeRows(meshes[3]!.instanceMatrix, edges);
        }
        lastRevision = revision;
        return;
      }
      rememberView(view, revision); lastStyle = view.style;
      for (let kind = 0; kind < 2; kind++) {
        const mesh = meshes[kind * 2]!, pick = meshes[kind * 2 + 1]!;
        for (let row = 0; row < mesh.count; row++) writeRow(kind, row, view, positions);
        markAttributeFull(mesh.instanceMatrix); markAttributeFull(pick.instanceMatrix);
      }
    },
    paint(style: ResolvedLyra3dStyle, state: Lyra3dState, rows?: VisualStateRows) {
      if (!columns) return;
      const paintColor = createPaintColors(style);
      for (let kind = 0; kind < 2; kind++) {
        const mesh = meshes[kind * 2]!, changed: number[] = [];
        if (rows === undefined || rows === null) for (let row = 0; row < mesh.count; row++) paintRow(kind, row, style, state, paintColor);
        else for (const item of rows) {
          const row = kind === 0 ? item : item - columns.nodeCount;
          if (row < 0 || row >= mesh.count) continue;
          paintRow(kind, row, style, state, paintColor); changed.push(row);
        }
        if (mesh.instanceColor) {
          if (rows === undefined || rows === null) markAttributeFull(mesh.instanceColor);
          else markAttributeRows(mesh.instanceColor, changed);
        }
      }
    },
  };
}
type OrdinaryController = ReturnType<typeof createOrdinaryController>;
interface OrdinaryAssembly {
  geometries: OrdinaryGeometry[];
  materials: MeshBasicMaterial[];
  meshes: OrdinaryMesh[];
  resources?: GraphOrdinaryResources;
  controller?: OrdinaryController;
}
function retireAssembly(owner: OrdinaryAssembly): void {
  const { resources, geometries, materials, meshes, controller } = owner;
  owner.resources = undefined; owner.geometries = []; owner.materials = []; owner.meshes = []; owner.controller = undefined;
  controller?.quiesce();
  if (resources) disposeGraphOrdinaryResources(resources);
  else disposeAll([...meshes.flatMap(mesh => [() => mesh.removeFromParent(), () => mesh.material.dispose(), () => mesh.dispose()]),
    ...materials.filter(material => !meshes.some(mesh => mesh.material === material)).map(material => () => material.dispose()),
    ...geometries.map(geometry => () => geometry.dispose())]);
}

/** An inert owner must be published before initializeLive can dispatch any Three add event. */
export function createGraphOrdinaryBatch(viewport: Lyra3dViewport, data: OrdinaryColumns): GraphOrdinaryBatch & {
  readonly meshes: OrdinaryMesh[];
  initializeLive(): void;
  initializeStaging(positions: Float32Array, state: Lyra3dState): void;
} {
  let columns: OrdinaryColumns | undefined = ordinaryColumns(data);
  const owner: OrdinaryAssembly = { geometries: [], materials: [], meshes: [] };
  let current: Lyra3dViewport | undefined = viewport;
  viewport = undefined as never; data = undefined as never;
  let closed = false, running = false, initialized = false, atLiveAdd = false;
  owner.controller = createOrdinaryController(columns, owner.meshes);
  const checkpoint = () => { if (closed) throw new DOMException('Graph ordinary initialization was closed', 'AbortError'); };
  const dispose = () => {
    closed = true;
    // A constructor must return its handle before retirement. An add event already has a
    // registered pair, so synchronous engine disposal must release it before that event returns.
    if (running && !atLiveAdd) return;
    columns = undefined; current = undefined; retireAssembly(owner);
  };
  const initialize = (positions?: Float32Array, state?: Lyra3dState) => {
    if (closed || running || initialized) throw new DOMException('Graph ordinary initialization is closed or running', 'InvalidStateError');
    running = true;
    try {
      const view = current!, input = columns!, controller = owner.controller!, colors = createPickColors(input.nodeCount + input.source.length);
      const paintColor = positions ? createPaintColors(view.style) : undefined;
      for (let kind = 0; kind < 2; kind++) {
        owner.geometries.push(kind === 0 ? new SphereGeometry(1, 8, 6) : new CylinderGeometry(1, 1, 1, 6)); checkpoint();
        const geometry = owner.geometries[kind]!, count = kind === 0 ? input.nodeCount : input.source.length;
        owner.materials.push(new MeshBasicMaterial()); checkpoint();
        const mesh = new InstancedMesh(geometry, owner.materials[kind * 2]!, count); owner.meshes.push(mesh); checkpoint();
        owner.materials.push(createPickMaterial()); checkpoint();
        const pick = new InstancedMesh(geometry, owner.materials[kind * 2 + 1]!, count); owner.meshes.push(pick); checkpoint();
        mesh.frustumCulled = pick.frustumCulled = false;
        for (let row = 0; row < count; row++) {
          if (positions) controller.writeRow(kind, row, view, positions);
          controller.pickRow(kind, row, colors);
          if (positions) controller.paintRow(kind, row, view.style, state!, paintColor);
          checkpoint();
        }
        if (!positions) {
          atLiveAdd = true;
          try { view.world.add(mesh); } finally { atLiveAdd = false; }
          checkpoint(); atLiveAdd = true;
          try { view.pickWorld.add(pick); } finally { atLiveAdd = false; }
          checkpoint();
        }
      }
      owner.resources = ordinaryResources(owner.meshes); initialized = true;
    } catch (error) {
      running = false;
      try { dispose(); } catch { /* Preserve construction failure after attempting all native releases. */ }
      throw error;
    } finally { running = false; }
  };
  return {
    meshes: owner.meshes,
    initializeLive() { initialize(); },
    initializeStaging(positions, state) { initialize(positions, state); },
    updateTransforms(view, positions, revision, movedNode) {
      if (closed || !initialized || !current) return;
      const viewport = current;
      owner.controller!.updateTransforms({ width: view.width, height: view.height, orbit: view.orbit, style: view.style,
        project: point => viewport.project(point) }, positions, revision, movedNode);
    },
    paint(style, state, rows) { if (!closed && initialized) owner.controller!.paint(style, state, rows); },
    allocationBuffers() { return owner.controller?.allocationBuffers() ?? []; },
    dispose,
  };
}
