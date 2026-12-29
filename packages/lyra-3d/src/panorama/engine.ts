import { BackSide, ClampToEdgeWrapping, Color, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture } from 'three';
import { LYRA_3D_CONTRACT, type Lyra3dHost, type Lyra3dState, type Lyra3dStyle } from '../core/contract.js';
import { disposeAll } from '../core/dispose.js';
import { markAttributeFull, markAttributeRows } from '../core/attribute-updates.js';
import { createPickColors, createPickMaterial } from '../core/picking.js';
import type { Lyra3dOrbitCamera } from '../core/orbit.js';
import { DEFAULT_LYRA_3D_STYLE, snapshotLyra3dStyle } from '../core/style.js';
import { snapshotVisualState } from '../core/visual-state.js';
import { copyTypedArray, inspectTypedArray } from '../core/typed-arrays.js';
import { createLyra3dViewport, type Lyra3dViewport } from '../core/viewport.js';
import { normalizePanoramaCamera, panoramaOrbit, panoramaPoint, projectPanoramaPoint } from './camera.js';
import { inspectPanoramaMedia, probePanoramaMedia, type PanoramaMedia } from './media.js';
import { watchPanoramaVideo } from './video.js';
import type { PanoramaData, PanoramaEngine } from './types.js';
interface PanoramaEngineServices { viewport?: typeof createLyra3dViewport; inspectMedia?: typeof inspectPanoramaMedia; probe?: typeof probePanoramaMedia }
interface Admitted { input: PanoramaData; media: PanoramaMedia; angles: Float32Array; sizes?: Float32Array; categories?: Uint16Array }
/** Uses native video uploads; watchPanoramaVideo exclusively owns frame observation. */
class ObservedVideoTexture extends Texture {
  readonly isVideoTexture = true;
  update(): void {
    const video = this.image as HTMLVideoElement;
    // A paused seek can become uploadable after its last presentation notification.
    // Refresh on an already requested render without scheduling stationary playback.
    if (video.paused && video.readyState >= 2 && !video.seeking) this.needsUpdate = true;
  }
}
function admit(input: PanoramaData, inspect: typeof inspectPanoramaMedia, probe: typeof probePanoramaMedia): Admitted {
  const rawAngles = input.hotspotAngles;
  let angles: Float32Array;
  if (rawAngles === undefined) {
    angles = new Float32Array();
  } else {
    const checkedAngles = inspectTypedArray(rawAngles, ['Float32Array']);
    if (!checkedAngles || checkedAngles.length % 2 || checkedAngles.length > 20000) throw new RangeError('Invalid panorama hotspot angles');
    angles = copyTypedArray(checkedAngles);
    for (let i = 0; i < angles.length; i++) if (!Number.isFinite(angles[i]) || (i % 2 === 1 && Math.abs(angles[i]!) > Math.fround(Math.PI / 2))) throw new RangeError('Invalid panorama hotspot angle');
  }
  const rawSizes = input.hotspotSizes, rawCategories = input.hotspotCategories;
  let sizes: Float32Array | undefined;
  if (rawSizes !== undefined) {
    const checkedSizes = inspectTypedArray(rawSizes, ['Float32Array']);
    if (!checkedSizes || checkedSizes.length !== angles.length / 2) throw new RangeError('Invalid panorama hotspot sizes');
    sizes = copyTypedArray(checkedSizes);
    for (const size of sizes) if (!Number.isFinite(size) || size < 0 || size > 256) throw new RangeError('Invalid panorama hotspot size');
  }
  let categories: Uint16Array | undefined;
  if (rawCategories !== undefined) {
    const checkedCategories = inspectTypedArray(rawCategories, ['Uint16Array']);
    if (!checkedCategories || checkedCategories.length !== angles.length / 2) throw new RangeError('Invalid panorama hotspot categories');
    categories = copyTypedArray(checkedCategories);
  }
  const rawSource = input.source;
  const kind = rawSource && typeof rawSource === 'object' ? rawSource.kind : undefined;
  const source: PanoramaData['source'] = kind === 'image'
    ? { kind: 'image', image: (rawSource as Extract<PanoramaData['source'], { kind: 'image' }>).image }
    : kind === 'video'
      ? { kind: 'video', video: (rawSource as Extract<PanoramaData['source'], { kind: 'video' }>).video }
      : rawSource;
  const media = inspect(source); probe(media);
  return { input: { source }, media, angles, sizes, categories };
}
/** Renders loaded equirectangular media without taking ownership of playback or the source. */
export function createPanoramaEngine(services: PanoramaEngineServices = {}): PanoramaEngine {
  const inspect = services.inspectMedia ?? inspectPanoramaMedia;
  let viewport: Lyra3dViewport | undefined, host: Lyra3dHost | undefined;
  let mounted = false, disposed = false, failed = false, revision = -1, generation = 0, visible = true;
  let pendingSize: { width: number; height: number } | undefined;
  let data: Admitted | undefined, camera = normalizePanoramaCamera({}), style = DEFAULT_LYRA_3D_STYLE;
  let state: Lyra3dState = { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 };
  let texture: Texture | undefined, sphere: Mesh<SphereGeometry, ShaderMaterial> | undefined;
  let hotspots: InstancedMesh<SphereGeometry, MeshBasicMaterial> | undefined, picks: InstancedMesh<SphereGeometry, MeshBasicMaterial> | undefined;
  let watcher: ReturnType<typeof watchPanoramaVideo> | undefined, observer: IntersectionObserver | undefined, unframe: (() => void) | undefined;
  const scratchMatrix = new Matrix4();
  let hotspotPoints = new Float64Array();
  const scratchColor = new Color();
  let matricesDirty = true, colorsDirty = true;
  let dirtyColorRows: Set<number> | null = null;
  let lastYaw = Number.NaN, lastPitch = Number.NaN, lastFov = Number.NaN, lastWidth = -1, lastHeight = -1;
  const stopVideo = () => { generation++; watcher?.dispose(); watcher = undefined; };
  const fail = () => { if (failed || disposed) return; failed = true; stopVideo(); if (sphere) sphere.visible = false; if (hotspots) hotspots.visible = false; if (picks) picks.visible = false; host?.lost('error', 'Panorama media is no longer available'); };
  /** An adaptive stream changes the size of its video at every quality step; an image keeps its size. */
  const intact = ({ input, media }: Admitted) => { const now = inspect(input.source); return now.kind === 'video' || now.width === media.width && now.height === media.height; };
  const positionOf = (item: number) => data && Number.isInteger(item) && item >= 0 && item < data.angles.length / 2 ? panoramaPoint(data.angles[item * 2]!, Math.max(-Math.PI / 2, Math.min(Math.PI / 2, data.angles[item * 2 + 1]!))) : null;
  const frame = () => {
    if (!viewport || disposed || failed) return;
    if (data && (data.media.kind !== 'video' || (data.media.element as HTMLVideoElement).readyState >= 2)) {
      try { if (!intact(data)) { fail(); return; } }
      catch { fail(); return; }
    }
    const fovChanged = camera.fieldOfView !== lastFov;
    if (fovChanged) {
      viewport.camera.fov = camera.fieldOfView;
      viewport.camera.updateProjectionMatrix();
      lastFov = camera.fieldOfView;
    }
    if (!data || !hotspots || !picks) return;
    const viewChanged =
      fovChanged ||
      camera.yaw !== lastYaw ||
      camera.pitch !== lastPitch ||
      viewport.width !== lastWidth ||
      viewport.height !== lastHeight;
    const updateMatrices = matricesDirty || viewChanged;
    const fullColors = colorsDirty;
    const sparseColors = !fullColors && dirtyColorRows !== null && dirtyColorRows.size > 0;
    if (!updateMatrices && !fullColors && !sparseColors) return;
    const currentStyle = viewport.style;
    const count = data.angles.length / 2;
    const paintHotspot = (i: number) => {
      const rgba = i === state.focus ? currentStyle.focus : state.selected.has(i) || i === state.hover ? currentStyle.accent : !currentStyle.forcedColors && state.dimmed.has(i) ? currentStyle.muted : currentStyle.forcedColors ? currentStyle.foreground : currentStyle.palette[(data!.categories?.[i] ?? 0) % currentStyle.palette.length]!;
      scratchColor.setRGB(rgba.r, rgba.g, rgba.b, SRGBColorSpace); hotspots!.setColorAt(i, scratchColor);
    };
    if (updateMatrices || fullColors) {
      // The camera terms of projectPanoramaPoint, evaluated once per frame for every hotspot.
      const sy = Math.sin(camera.yaw), cy = Math.cos(camera.yaw), sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
      const tanHalf = Math.tan(camera.fieldOfView * Math.PI / 360), visibleView = viewport.width > 0 && viewport.height > 0;
      const xyz = hotspotPoints;
      for (let i = 0; i < count; i++) {
        if (updateMatrices) {
          const x = xyz[i * 3]!, y = xyz[i * 3 + 1]!, z = xyz[i * 3 + 2]!;
          const depth = x * sy * cp - y * sp - z * cy * cp;
          const size = data.sizes?.[i] ?? Math.min(256, currentStyle.pointSize);
          const radius = depth <= 0.01 || !visibleView ? 0 : size / (2 * (viewport.height / (2 * tanHalf * depth)));
          scratchMatrix.makeScale(radius, radius, radius); scratchMatrix.setPosition(x, y, z);
          hotspots.setMatrixAt(i, scratchMatrix); picks.setMatrixAt(i, scratchMatrix);
        }
        if (fullColors) paintHotspot(i);
      }
      if (updateMatrices) {
        hotspots.instanceMatrix.needsUpdate = true; picks.instanceMatrix.needsUpdate = true;
        matricesDirty = false;
        lastYaw = camera.yaw; lastPitch = camera.pitch;
        lastWidth = viewport.width; lastHeight = viewport.height;
      }
      if (fullColors) {
        if (hotspots.instanceColor) markAttributeFull(hotspots.instanceColor);
        colorsDirty = false; dirtyColorRows = null;
      }
    }
    if (sparseColors) {
      for (const row of dirtyColorRows!) paintHotspot(row);
      if (hotspots.instanceColor) markAttributeRows(hotspots.instanceColor, dirtyColorRows!);
      dirtyColorRows = null;
    }
  };
  const startVideo = () => {
    stopVideo(); if (!viewport || !data || data.media.kind !== 'video' || failed || disposed || viewport.lost) return;
    const token = generation; const current = data, video = current.media.element as HTMLVideoElement;
    // The canvas document presents the panorama: its visibility and window govern observation.
    const presenting = viewport.canvas.ownerDocument as Document | undefined;
    const owner = presenting && typeof presenting.addEventListener === 'function' ? presenting : video.ownerDocument;
    watcher = watchPanoramaVideo(video, owner, () => {
      if (token !== generation || disposed || failed) return;
      try { if (!intact(current)) { fail(); return; } if (texture) texture.needsUpdate = true; viewport?.invalidate(); } catch { fail(); }
    });
    watcher.setVisible(visible);
  };
  const clear = () => {
    const previousSphere = sphere;
    const previousTexture = texture;
    const previousHotspots = hotspots;
    const previousPicks = picks;
    sphere = undefined; texture = undefined; hotspots = undefined; picks = undefined;
    hotspotPoints = new Float64Array(); dirtyColorRows = null;
    disposeAll([
      stopVideo,
      () => { previousSphere?.removeFromParent(); },
      () => { previousSphere?.geometry.dispose(); },
      () => { previousSphere?.material.dispose(); },
      () => { previousTexture?.dispose(); },
      () => { previousHotspots?.removeFromParent(); },
      () => { previousPicks?.removeFromParent(); },
      () => { previousHotspots?.geometry.dispose(); },
      () => { previousHotspots?.material.dispose(); },
      () => { previousPicks?.material.dispose(); },
      () => { previousHotspots?.dispose(); },
      () => { previousPicks?.dispose(); },
    ]);
  };
  const build = () => {
    viewport?.invalidate(true);
    clear(); if (!viewport || !data || disposed) return;
    const video = data.media.kind === 'video';
    const created: (() => void)[] = [];
    try {
      const nextTexture = video ? new ObservedVideoTexture(data.media.element) : new Texture(data.media.element);
      created.push(() => nextTexture.dispose());
      nextTexture.flipY = false; nextTexture.colorSpace = SRGBColorSpace; nextTexture.minFilter = LinearFilter; nextTexture.magFilter = LinearFilter; nextTexture.generateMipmaps = false; nextTexture.wrapS = RepeatWrapping; nextTexture.wrapT = ClampToEdgeWrapping; nextTexture.needsUpdate = true;
      // Video uploads use an unencoded GPU format, so decode source sRGB before output conversion.
      const material = new ShaderMaterial({ side: BackSide, depthWrite: false, defines: video ? { PANORAMA_VIDEO: 1 } : {}, uniforms: { panorama: { value: nextTexture } },
        vertexShader: 'varying vec3 direction; void main(){ direction=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `uniform sampler2D panorama; varying vec3 direction;
          void main(){ vec3 d=normalize(direction); vec2 uv=vec2(atan(d.x,-d.z)/6.28318530718+0.5,0.5-asin(clamp(d.y,-1.0,1.0))/3.14159265359); gl_FragColor=texture2D(panorama,uv);
          #ifdef PANORAMA_VIDEO
          gl_FragColor.rgb = mix(gl_FragColor.rgb / 12.92, pow((gl_FragColor.rgb + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), gl_FragColor.rgb));
          #endif
          #include <colorspace_fragment>
          }` });
      created.push(() => material.dispose());
      const sphereGeometry = new SphereGeometry(100, 64, 32);
      created.push(() => sphereGeometry.dispose());
      const nextSphere = new Mesh(sphereGeometry, material); nextSphere.renderOrder = -1;
      created.push(() => nextSphere.removeFromParent());
      const geometry = new SphereGeometry(1, 12, 8), count = data.angles.length / 2;
      created.push(() => geometry.dispose());
      const hotspotMaterial = new MeshBasicMaterial();
      created.push(() => hotspotMaterial.dispose());
      const pickMaterial = createPickMaterial();
      created.push(() => pickMaterial.dispose());
      // Hotspot directions are fixed for a revision; only their screen-constant radius follows the camera.
      const nextPoints = new Float64Array(count * 3);
      for (let i = 0; i < count; i++) {
        const point = positionOf(i)!;
        nextPoints[i * 3] = point.x; nextPoints[i * 3 + 1] = point.y; nextPoints[i * 3 + 2] = point.z;
      }
      const nextHotspots = new InstancedMesh(geometry, hotspotMaterial, count);
      created.push(() => nextHotspots.dispose());
      created.push(() => nextHotspots.removeFromParent());
      const nextPicks = new InstancedMesh(geometry, pickMaterial, count);
      created.push(() => nextPicks.dispose());
      created.push(() => nextPicks.removeFromParent());
      nextHotspots.frustumCulled = false; nextPicks.frustumCulled = false;
      const colors = createPickColors(count);
      for (let i = 0; i < count; i++) nextPicks.setColorAt(i, scratchColor.setRGB(colors[i * 3]!, colors[i * 3 + 1]!, colors[i * 3 + 2]!));
      viewport.scene.add(nextSphere); viewport.world.add(nextHotspots); viewport.pickWorld.add(nextPicks);
      texture = nextTexture; sphere = nextSphere; hotspots = nextHotspots; picks = nextPicks; hotspotPoints = nextPoints;
      matricesDirty = true; colorsDirty = true; dirtyColorRows = null; frame(); startVideo(); viewport.invalidate();
    } catch (error) {
      if (!sphere && !texture && !hotspots && !picks) {
        try { disposeAll(created); } catch { /* Preserve the build failure. */ }
      }
      throw error;
    }
  };
  const constrain = (orbit: Lyra3dOrbitCamera) => {
    camera = normalizePanoramaCamera({ yaw: -orbit.yaw, pitch: orbit.pitch, fieldOfView: 360 / Math.PI * Math.atan(Math.tan(camera.fieldOfView * Math.PI / 360) * orbit.distance) });
    return panoramaOrbit(camera);
  };
  /**
   * Picks run outside a frame, so they first bring the field of view and hotspot matrices up to
   * date. That refresh can detect a media failure, after which no GPU read is issued.
   */
  const pickAt = (x: number, y: number): number | null => {
    if (failed || disposed || !viewport) return null;
    frame();
    return failed || disposed ? null : viewport?.pickAt(x, y) ?? null;
  };
  const writeCamera = (next: typeof camera) => { camera = normalizePanoramaCamera(next); matricesDirty = true; viewport?.setOrbit(panoramaOrbit(camera)); viewport?.invalidate(); return camera; };
  return {
    contract: LYRA_3D_CONTRACT,
    async mount(container, nextHost) {
      if (disposed || mounted) throw new Error('Panorama engine cannot be mounted twice'); mounted = true; host = nextHost;
      let current: Lyra3dViewport;
      try {
        current = (services.viewport ?? createLyra3dViewport)(container, {
          hover: (item) => { if (!disposed && !failed) host?.hover(item); }, pick: (item, modifiers) => { if (!disposed && !failed) host?.pick(item, modifiers); },
          camera: () => { if (!disposed && !failed) host?.camera({ ...camera }); },
          rendering: (info) => { if (!disposed) host?.rendering?.(info); },
          lost: (reason, detail) => { if (!disposed) { stopVideo(); host?.lost(reason, detail); } },
          restored: () => { if (!disposed && !failed) { if (texture) texture.needsUpdate = true; matricesDirty = true; colorsDirty = true; startVideo(); frame(); host?.restored?.(); } },
        }, {
          constrain,
          pick: pickAt,
        });
      } catch (error) {
        host = undefined;
        throw error;
      }
      if (disposed) { current.dispose(); return; }
      viewport = current;
      try {
        current.setStyle(style); writeCamera(camera);
        if (pendingSize) current.resize(pendingSize.width, pendingSize.height);
        unframe = current.onFrame(frame);
        build();
        const Observer = container.ownerDocument?.defaultView?.IntersectionObserver;
        if (Observer) {
          observer = new Observer((entries) => {
            if (disposed) return;
            const entry = entries.at(-1);
            if (!entry) return;
            visible = entry.isIntersecting;
            watcher?.setVisible(visible);
          });
          observer.observe(container);
        }
      } catch (error) {
        const previousObserver = observer;
        const stopFrame = unframe;
        observer = undefined; unframe = undefined; viewport = undefined; host = undefined;
        try {
          disposeAll([
            () => { previousObserver?.disconnect(); },
            () => { stopFrame?.(); },
            clear,
            () => { current.dispose(); },
          ]);
        } catch { /* Preserve the mount failure. */ }
        throw error;
      }
    },
    setData(input, nextRevision) {
      if (disposed) return; if (!Number.isSafeInteger(nextRevision) || nextRevision <= revision) throw new RangeError('Panorama revision must increase');
      const next = admit(input, inspect, services.probe ?? probePanoramaMedia);
      if (disposed) return;
      if (nextRevision <= revision) throw new RangeError('Panorama revision must increase');
      data = next; revision = nextRevision; failed = false;
      try { build(); } catch { clear(); fail(); }
    },
    setStyle(next: Lyra3dStyle) {
      if (disposed) return;
      const owned = snapshotLyra3dStyle(next);
      if (disposed) return;
      style = owned; matricesDirty = true; colorsDirty = true; viewport?.setStyle(style); viewport?.invalidate();
    },
    setState(next) {
      if (disposed) return;
      const update = snapshotVisualState(next, state, (data?.angles.length ?? 0) / 2);
      if (disposed || !update.changed) return;
      state = update.state;
      if (!colorsDirty) {
        if (update.rows === null) { colorsDirty = true; dirtyColorRows = null; }
        else {
          dirtyColorRows ??= new Set();
          for (const row of update.rows) dirtyColorRows.add(row);
        }
      }
      viewport?.invalidate();
    },
    setCamera(next) { if (!disposed) writeCamera(next); },
    fit() { return disposed ? camera : writeCamera(normalizePanoramaCamera({})); },
    focus(item, zoom) { if (disposed || !data || !positionOf(item)) return null; return writeCamera({ yaw: data.angles[item * 2]!, pitch: data.angles[item * 2 + 1]!, fieldOfView: zoom ?? camera.fieldOfView }); },
    positionOf,
    project(item) { const point = positionOf(item); return point && viewport && !failed ? projectPanoramaPoint(point, camera, viewport) : null; },
    pick: pickAt,
    resize(width, height) {
      if (disposed) return;
      if (Number.isFinite(width) && width >= 0 && Number.isFinite(height) && height >= 0) pendingSize = { width, height };
      matricesDirty = true; viewport?.resize(width, height); viewport?.invalidate();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const previousObserver = observer;
      const stopFrame = unframe;
      const previousViewport = viewport;
      observer = undefined; unframe = undefined; viewport = undefined; data = undefined; host = undefined;
      disposeAll([
        () => { previousObserver?.disconnect(); },
        () => { stopFrame?.(); },
        clear,
        () => { previousViewport?.dispose(); },
      ]);
    },
  };
}
