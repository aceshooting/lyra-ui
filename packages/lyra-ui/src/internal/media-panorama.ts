import { html, nothing, type TemplateResult } from 'lit';
import { literalSetConverter } from './converters.js';
import { snapshotPublicCollection } from './collection-snapshot.js';
import { isObjectValue, readOwnDataValue } from './data-descriptors.js';
import { finiteRange } from './numbers.js';
import { shouldIgnoreNavigationKey } from './key-guards.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from './dev-warning.js';
import { ENGINE_3D_CONTRACT, engine3dContractViolation, isEngine3dModule, type Engine3dInstance, type Engine3dLoader, type Engine3dModule } from './engine-3d-loader.js';
import { createOptionalPeerLoader } from './optional-peer-capabilities.js';
import { Engine3dSelection, ENGINE_3D_REASON_MESSAGE, ENGINE_3D_SHOWING_MESSAGE, engine3dFailureReason, webgl2Available, type Engine3dFallbackDetail, type Engine3dFallbackReason } from './engine-3d.js';
import { AnnouncementSinkController } from './announcer.js';
import { observeAdmission } from './engine-admission.js';
import { resolveEngineStyle, watchEngineStyle, type EngineStyle } from './engine-style.js';
import type { LyraMessageKey } from './localization.js';
import { tag } from './prefix.js';

export type LyraMediaProjection = 'flat' | 'equirectangular';
export interface LyraPanoramaCamera { readonly yaw: number; readonly pitch: number; readonly fieldOfView: number }
export interface LyraPanoramaHotspot { readonly id: string; readonly yaw: number; readonly pitch: number; readonly label?: string }
export interface LyraPanoramaHotspotSelectDetail { readonly hotspot: LyraPanoramaHotspot; readonly id: string; readonly index: number }
export const PANORAMA_PROJECTION = literalSetConverter<LyraMediaProjection>(['flat', 'equirectangular'], 'flat');
export const PANORAMA_DEFAULT_CAMERA: LyraPanoramaCamera = Object.freeze({ yaw: 0, pitch: 0, fieldOfView: 75 });
const PANORAMA_SPECIFIER = '@aceshooting/lyra-3d/panorama';

function panoramaHostLabel(hostTag?: string): string {
  return hostTag ? `<${hostTag}>` : `<${tag('image-viewer')}> / <${tag('video')}>`;
}

function warnPanoramaUnavailable(hostTag?: string): void {
  if (DEV_DIAGNOSTICS) {
    devWarnOnce(
      'lyra-3d-panorama-unavailable',
      `${panoramaHostLabel(hostTag)} could not load its optional \`${PANORAMA_SPECIFIER}\` engine — install it with ` +
        '`pnpm add @aceshooting/lyra-3d three`.',
    );
  }
}

function warnPanoramaIncompatible(hostTag?: string): void {
  if (DEV_DIAGNOSTICS) {
    devWarnOnce(
      'lyra-3d-panorama-incompatible',
      `${panoramaHostLabel(hostTag)} cannot use the installed \`${PANORAMA_SPECIFIER}\` engine: it does not implement ` +
        `engine contract ${ENGINE_3D_CONTRACT}. Install a matching @aceshooting/lyra-3d version.`,
    );
  }
}

function createPanoramaLoader(): Engine3dLoader & { create(hostTag?: string): Promise<Engine3dInstance | null> } {
  const peer = createOptionalPeerLoader<Engine3dModule>({
    load: () => import('@aceshooting/lyra-3d/panorama'),
    isCapability: isEngine3dModule,
    warningKey: 'lyra-3d-panorama-unavailable',
    warning:
      `${panoramaHostLabel()} could not load its optional \`${PANORAMA_SPECIFIER}\` engine — install it with ` +
      '`pnpm add @aceshooting/lyra-3d three`.',
    sharedDiagnostics: false,
  });
  let generation = 0;
  const clear = () => {
    generation += 1;
    peer.clear();
  };
  const get = async (): Promise<Engine3dModule | null> => {
    const module = await peer.get();
    if (!module) warnPanoramaUnavailable();
    return module;
  };
  return {
    loadWith: peer.loadWith,
    get,
    load: get,
    clear,
    reset: clear,
    override(importer) {
      generation += 1;
      peer.override(importer);
    },
    entry: 'panorama',
    async create(hostTag?: string) {
      const owner = generation;
      const module = await peer.get();
      if (!module) {
        warnPanoramaUnavailable(hostTag);
        return null;
      }
      try {
        const engine = module.createEngine();
        if (engine3dContractViolation(engine) === undefined) return engine as Engine3dInstance;
      } catch {
        // A factory or a contract member getter can fail before an engine is usable.
      }
      if (owner === generation) clear();
      warnPanoramaIncompatible(hostTag);
      return null;
    },
  };
}

/** @internal */
export const panoramaLoader = createPanoramaLoader();
/** @internal */
export const panoramaEnvironment = { available: (owner: Document) => webgl2Available(() => owner.createElement('canvas')) };

export function normalizePanoramaCamera(value: unknown): LyraPanoramaCamera {
  if (!isObjectValue(value)) return PANORAMA_DEFAULT_CAMERA;
  const number = (key: string): number => { const entry = readOwnDataValue(value, key); return typeof entry === 'number' ? entry : NaN; };
  const yaw = finiteRange(number('yaw'), 0);
  return Object.freeze({ yaw: ((yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI,
    pitch: finiteRange(number('pitch'), 0, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01),
    fieldOfView: finiteRange(number('fieldOfView'), 75, 20, 100) });
}

/** First valid ID wins; invalid coordinates and blank IDs are omitted from the bounded snapshot. */
export function snapshotPanoramaHotspots(value: unknown, owner: Window | null): readonly LyraPanoramaHotspot[] {
  const source = snapshotPublicCollection(value, owner);
  if (!Array.isArray(source)) return Object.freeze([]);
  const seen = new Set<string>();
  const result: LyraPanoramaHotspot[] = [];
  for (const item of source) {
    const id = readOwnDataValue(item, 'id'), yaw = readOwnDataValue(item, 'yaw'), pitch = readOwnDataValue(item, 'pitch'), label = readOwnDataValue(item, 'label');
    if (typeof id !== 'string' || !id.trim() || seen.has(id) || typeof yaw !== 'number' || !Number.isFinite(yaw) || typeof pitch !== 'number' || !Number.isFinite(pitch) || Math.abs(pitch) > Math.PI / 2) continue;
    seen.add(id);
    const normalizedLabel = typeof label === 'string' ? label.trim() : '';
    result.push(Object.freeze({ id, yaw: normalizePanoramaCamera({ yaw }).yaw, pitch, ...(normalizedLabel ? { label: normalizedLabel } : {}) }));
  }
  return Object.freeze(result);
}

type Media = HTMLImageElement | HTMLVideoElement;

function disposePanoramaEngine(engine: Engine3dInstance | null | undefined): void {
  try { engine?.dispose(); }
  catch { /* Retired renderer failures must not block fallback or replacement. */ }
}

interface PanoramaOptions {
  readonly changed: () => void;
  readonly updated: () => Promise<unknown>;
  readonly localize: (key: LyraMessageKey) => string;
  readonly direction: () => 'ltr' | 'rtl';
  readonly camera: (camera: LyraPanoramaCamera) => void;
  readonly pick: (detail: LyraPanoramaHotspotSelectDetail) => void;
  readonly fallback: (detail: Engine3dFallbackDetail) => void;
}

/** Optional spherical rendering around a caller-owned native image or video. */
export class PanoramaController {
  private readonly selection = new Engine3dSelection(true);
  private readonly announcements: AnnouncementSinkController;
  ready = false;
  loading = false;
  notice: Engine3dFallbackDetail | null = null;
  private software = false;
  private enabled = false;
  private media: Media | null = null;
  private mediaRevision = -1;
  private hotspots: readonly LyraPanoramaHotspot[] = [];
  private camera: LyraPanoramaCamera = PANORAMA_DEFAULT_CAMERA;
  private container: HTMLElement | null = null;
  private engine?: Engine3dInstance;
  private generation = 0;
  private revision = 0;
  private attempted = false;
  private pending = false;
  /** The mounted engine has its style, data, camera and size; a restore before then is left to startup. */
  private configured = false;
  private contextLost = false;
  /** Re-measures the engine box after a restore; a viewport hidden behind the fallback is skipped. */
  private resizeEngine?: () => void;
  private admission?: () => void;
  private resize?: ResizeObserver;
  private cleanups: (() => void)[] = [];
  private cursor = 0;

  constructor(private readonly host: HTMLElement, private readonly options: PanoramaOptions) {
    this.announcements = new AnnouncementSinkController(host, { eager: ['assertive'] });
  }

  private release(): void {
    this.generation++;
    this.admission?.(); this.admission = undefined;
    this.resize?.disconnect(); this.resize = undefined;
    for (const cleanup of this.cleanups) cleanup(); this.cleanups = [];
    const engine = this.engine; this.engine = undefined;
    this.ready = this.loading = this.pending = this.configured = this.contextLost = false;
    this.resizeEngine = undefined;
    disposePanoramaEngine(engine);
  }

  invalidate(): void {
    this.release(); this.attempted = false; this.notice = null; this.software = false;
    this.selection.prefer(this.enabled ? 'webgl' : 'builtin');
  }
  disconnect(): void { this.invalidate(); this.media = null; this.container = null; }
  adopted(): void { this.disconnect(); this.announcements.adopted(); }

  update(enabled: boolean, media: Media | null, mediaRevision: number, hotspots: readonly LyraPanoramaHotspot[], camera: LyraPanoramaCamera, container: HTMLElement | null): void {
    const replace = enabled !== this.enabled || media !== this.media || mediaRevision !== this.mediaRevision || hotspots !== this.hotspots || container !== this.container;
    if (replace) {
      // Hotspot buttons are shown without an engine too, and only the current generation's work.
      const visible = enabled || this.enabled || hotspots.length > 0;
      this.invalidate(); this.enabled = enabled; this.media = media; this.mediaRevision = mediaRevision;
      this.hotspots = hotspots; this.container = container; this.cursor = Math.min(this.cursor, Math.max(0, hotspots.length - 1));
      this.selection.prefer(enabled ? 'webgl' : 'builtin');
      if (visible) this.options.changed();
    }
    const cameraChanged = camera !== this.camera; this.camera = camera;
    if (!enabled || !media || !container || !this.host.isConnected) return;
    if (this.ready) { if (cameraChanged) this.command(() => this.engine?.setCamera(camera)); return; }
    if (this.pending || this.attempted || this.admission) return;
    const generation = this.generation;
    // Only pending admission observes author fences; no polling or subtree/document observer.
    this.admission = observeAdmission(this.host, container, {
      isReady: () => generation === this.generation && !this.pending && !this.attempted,
      onAdmit: () => { this.admission = undefined; void this.start(); },
    });
  }

  private fail(reason: Engine3dFallbackReason): void {
    const detail = this.selection.renderer === 'webgl' ? this.selection.fail(reason) : null;
    this.ready = this.loading = false;
    if (reason === 'context-lost') this.contextLost = true;
    else { this.release(); this.attempted = true; }
    if (!detail) return;
    this.notice = detail; this.options.changed();
    this.announcements.announceAssertive(this.options.localize(ENGINE_3D_REASON_MESSAGE[detail.reason]));
    this.announcements.announcePolite(this.options.localize(ENGINE_3D_SHOWING_MESSAGE[detail.to]));
    this.options.fallback(detail);
  }

  private command(run: () => void): void {
    const generation = this.generation;
    const engine = this.engine;
    try { run(); } catch { if (generation === this.generation && engine === this.engine) this.fail('error'); }
  }

  private async start(): Promise<void> {
    const owner = this.host.ownerDocument, container = this.container, media = this.media, hotspots = this.hotspots;
    if (!this.enabled || !container || !media || !this.host.isConnected) return;
    const generation = this.generation;
    const current = () => generation === this.generation && this.host.isConnected && this.host.ownerDocument === owner;
    this.pending = this.attempted = true;
    if (!panoramaEnvironment.available(owner)) { this.fail('unsupported'); return; }
    this.loading = true; this.options.changed();
    let engine: Engine3dInstance | null = null;
    let owned = false;
    try {
      engine = await panoramaLoader.create(this.host.localName);
      if (!current()) { disposePanoramaEngine(engine); return; }
      if (!engine) { this.fail('unavailable'); return; }
      this.engine = engine; owned = true;
      await engine.mount(container, {
        hover: index => { if (current() && this.ready) this.command(() => engine!.setState?.({ selected: new Set(), dimmed: new Set(), hover: index ?? -1, focus: this.cursor })); },
        pick: index => { if (current() && this.ready && index !== null) this.activate(index); },
        camera: value => { if (current() && this.ready) { this.camera = normalizePanoramaCamera(value); this.options.camera(this.camera); } },
        lost: reason => { if (current()) this.fail(reason); },
        restored: () => {
          if (!current() || !this.engine) return;
          this.contextLost = false;
          // A restore during mount is finished by startup, which applies style, data and size.
          if (!this.configured || !this.selection.restore()) return;
          this.command(() => {
            engine!.setStyle(this.style());
            if (!current() || this.contextLost) return;
            engine!.setCamera(this.camera);
            if (!current() || this.contextLost) return;
            // The box may have changed while the context was lost.
            this.resizeEngine?.();
            if (!current() || this.contextLost) return;
            engine!.setState?.({ selected: new Set(), dimmed: new Set(), hover: -1, focus: this.cursor });
            if (!current()) return;
            this.ready = true; this.notice = null; this.options.changed();
          });
        },
        rendering: value => { if (current()) { this.software = value.software; this.options.changed(); } },
      });
      if (!current()) return;
      engine.setStyle(this.style());
      if (!current()) return;
      const angles = new Float32Array(hotspots.length * 2);
      hotspots.forEach((hotspot, index) => { angles[index * 2] = hotspot.yaw; angles[index * 2 + 1] = hotspot.pitch; });
      engine.setData({ source: media.localName === 'video' ? { kind: 'video', video: media } : { kind: 'image', image: media }, hotspotAngles: angles }, ++this.revision);
      if (!current()) return;
      engine.setCamera(this.camera);
      if (!current()) return;
      const resize = () => { if (!current()) return; const box = container.getBoundingClientRect(); engine!.resize(Math.max(1, box.width), Math.max(1, box.height)); };
      resize();
      if (!current()) return;
      // A context loss hides the viewport behind the fallback notice, so at restore it has no layout
      // size; measuring it then would shrink the drawing buffer to one pixel. The resize observer saw
      // the hidden box as zero, so it reports the real size once the viewport is shown.
      this.resizeEngine = () => {
        if (!current()) return;
        const box = container.getBoundingClientRect();
        if (box.width > 0 && box.height > 0) resize();
      };
      const view = owner.defaultView;
      if (view?.ResizeObserver) { this.resize = new view.ResizeObserver(() => { if (current() && this.ready) this.command(resize); }); this.resize.observe(container); }
      // Theme attributes and the style media queries only, never every ancestor attribute.
      this.cleanups.push(watchEngineStyle(this.host, () => {
        if (!current() || !this.ready) return;
        // The resolver returns the same object until an input changes; skip the identical push.
        const previous = this.lastStyle, style = this.style();
        if (style !== previous) this.command(() => engine!.setStyle(style));
      }));
      this.pending = this.loading = false; this.configured = true;
      // A context lost during startup keeps the fallback until restored; one restored during startup
      // returns to WebGL now that the engine is configured.
      if (!this.contextLost && this.selection.restore()) this.notice = null;
      this.ready = !this.contextLost && this.selection.renderer === 'webgl'; this.options.changed();
    } catch (error) { if (!current()) { if (!owned) disposePanoramaEngine(engine); return; } this.fail(engine3dFailureReason(error)); }
  }

  private lastStyle?: EngineStyle;

  private style(): EngineStyle {
    return this.lastStyle = resolveEngineStyle(this.host, { palette: ['--lr-color-brand'], pointSize: 24, lineWidth: 1 });
  }

  private activate(index: number): void {
    const hotspot = this.hotspots[index]; if (!hotspot || !Number.isSafeInteger(index)) return;
    this.cursor = index; this.options.changed(); this.options.pick({ hotspot, id: hotspot.id, index });
  }

  keydown(event: KeyboardEvent, direction: 'ltr' | 'rtl'): void {
    if (!this.ready || event.target !== event.currentTarget || shouldIgnoreNavigationKey(event)) return;
    const sign = direction === 'rtl' ? -1 : 1;
    let { yaw, pitch, fieldOfView } = this.camera;
    switch (event.key) {
      case 'ArrowLeft': yaw -= sign * Math.PI / 18; break;
      case 'ArrowRight': yaw += sign * Math.PI / 18; break;
      case 'ArrowUp': pitch += Math.PI / 18; break;
      case 'ArrowDown': pitch -= Math.PI / 18; break;
      case '+': case '=': fieldOfView -= 5; break;
      case '-': case '_': fieldOfView += 5; break;
      case 'Home': yaw = pitch = 0; fieldOfView = 75; break;
      default: return;
    }
    event.preventDefault(); event.stopPropagation();
    this.camera = normalizePanoramaCamera({ yaw, pitch, fieldOfView });
    const generation = this.generation;
    this.command(() => this.engine?.setCamera(this.camera));
    if (generation === this.generation && this.ready) this.options.camera(this.camera);
  }

  renderViewport(label: string, enabled: boolean): TemplateResult | typeof nothing {
    return enabled ? html`<div part="panorama" role="group" aria-label=${label} aria-description=${this.options.localize('panoramaInstructions')}
      tabindex=${this.ready ? '0' : '-1'} ?data-ready=${this.ready} ?hidden=${this.notice !== null}
      @keydown=${(event: KeyboardEvent) => this.keydown(event, this.options.direction())}><div part="panorama-engine" aria-hidden="true"></div></div>` : nothing;
  }

  renderNotice(): TemplateResult | typeof nothing {
    const notice = this.notice;
    if (notice) return html`<div part="panorama-notice"><p>${this.options.localize(ENGINE_3D_REASON_MESSAGE[notice.reason])}</p><p>${this.options.localize(ENGINE_3D_SHOWING_MESSAGE[notice.to])}</p></div>`;
    if (!this.loading && !this.software) return nothing;
    return html`<p part="panorama-notice">${this.options.localize(this.loading ? 'engine3dLoading' : 'engine3dSoftwareRendering')}</p>`;
  }

  renderHotspots(enabled: boolean): TemplateResult | typeof nothing {
    if (!enabled || !this.hotspots.length) return nothing;
    const start = Math.floor(this.cursor / 200) * 200, end = Math.min(this.hotspots.length, start + 200);
    const generation = this.generation;
    const current = () => this.host.isConnected && generation === this.generation;
    const move = (index: number, focus = false) => {
      if (!current()) return;
      const next = Math.max(0, Math.min(this.hotspots.length - 1, index));
      if (next === this.cursor && !focus) return;
      this.cursor = next; this.options.changed();
      if (this.ready) this.command(() => this.engine?.setState?.({ selected: new Set(), dimmed: new Set(), hover: -1, focus: this.cursor }));
      if (focus) void this.options.updated().then(() => { if (current()) this.host.shadowRoot?.querySelector<HTMLElement>(`[data-panorama-index="${this.cursor}"]`)?.focus(); });
    };
    return html`<div part="panorama-hotspots" role="group" aria-label=${this.options.localize('panoramaHotspotsLabel')}>
      ${this.hotspots.slice(start, end).map((hotspot, offset) => { const index = start + offset; return html`<button part="panorama-hotspot" type="button" data-panorama-index=${index} tabindex=${index === this.cursor ? '0' : '-1'}
        @focus=${() => move(index)} @click=${() => { if (current()) this.activate(index); }}
        @keydown=${(event: KeyboardEvent) => {
          if (shouldIgnoreNavigationKey(event)) return;
          const forward = this.options.direction() === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
          const backward = this.options.direction() === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
          let next = index;
          if (event.key === forward || event.key === 'ArrowDown') next++;
          else if (event.key === backward || event.key === 'ArrowUp') next--;
          else if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = this.hotspots.length - 1;
          else return;
          event.preventDefault(); move(next, true);
        }}>${hotspot.label?.trim() || hotspot.id}</button>`; })}
      ${this.hotspots.length > 200 ? html`<div role="group" aria-label=${this.options.localize('paginationLabel')}><button part="panorama-page" type="button" ?disabled=${start === 0} @click=${(event: Event) => {
        const nextStart = Math.max(0, start - 200);
        move(nextStart, nextStart === 0 && this.host.shadowRoot?.activeElement === event.currentTarget);
      }}>${this.options.localize('previous')}</button><button part="panorama-page" type="button" ?disabled=${end === this.hotspots.length} @click=${(event: Event) => {
        const nextStart = start + 200;
        move(nextStart, nextStart + 200 >= this.hotspots.length && this.host.shadowRoot?.activeElement === event.currentTarget);
      }}>${this.options.localize('next')}</button></div>` : nothing}
    </div>`;
  }
}
