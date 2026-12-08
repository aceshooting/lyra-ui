type Coordinate = readonly [number, number] | { lng: number; lat: number };
type Bounds = readonly [Coordinate, Coordinate];
type Layer = { id: string; type: string; [property: string]: unknown };
type Source = { type: string; [property: string]: unknown };
type Style = { version?: 8; sources?: Record<string, Source>; layers?: readonly Layer[] };
type Camera = { center?: Coordinate; zoom?: number; bearing?: number; pitch?: number; [property: string]: unknown };
type Feature = { layer?: { id: string }; [property: string]: unknown };
type Listener = (event: { type: string; target: FakeEvents; features?: Feature[]; [property: string]: unknown }) => void;
declare class FakeEvents {
  on(type: string, listener: Listener): { unsubscribe(): void };
  on(type: string, layer: string | string[], listener: Listener): { unsubscribe(): void };
  off(type: string, listener: Listener): this;
  off(type: string, layer: string | string[], listener: Listener): this;
  once(type: string): Promise<Parameters<Listener>[0]>;
  once(type: string, listener: Listener): this;
  fire(type: string, data?: Record<string, unknown>): this;
  listenerCount(type: string): number;
  clearListeners(): void;
}
export interface FakeMapOptions extends Camera {
  container?: HTMLElement;
  document?: Document;
  bounds?: readonly [readonly [number, number], readonly [number, number]];
  style?: Style;
}
type Control = { onAdd(map: FakeMap): HTMLElement | undefined; onRemove(map: FakeMap): void };
export declare class FakeMap extends FakeEvents {
  constructor(options?: FakeMapOptions);
  readonly options: FakeMapOptions;
  features: Feature[];
  loaded(): boolean;
  isStyleLoaded(): boolean;
  getContainer(): HTMLElement | undefined;
  getCanvasContainer(): HTMLDivElement | undefined;
  getCanvas(): HTMLCanvasElement | undefined;
  prepareFeatures(requirements?: unknown, options?: { readonly signal?: AbortSignal }): Promise<void>;
  addPreparedFeatures(
    descriptors: {
      readonly sources?: Record<string, Source>;
      readonly layers?: ReadonlyArray<{ readonly layer: Layer; readonly before?: string }>;
    },
    options?: { readonly signal?: AbortSignal }
  ): Promise<this>;
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  getPitch(): number;
  getBearing(): number;
  getBounds(): { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number };
  flyTo(options: Camera): this;
  easeTo(options: Camera): this;
  jumpTo(options: Camera): this;
  fitBounds(bounds: Bounds, options?: Record<string, unknown>): this;
  project(coordinate: Coordinate): { x: number; y: number };
  unproject(point: readonly [number, number] | { x: number; y: number }): { lng: number; lat: number };
  triggerRepaint(): void;
  resize(): this;
  queryRenderedFeatures(point?: unknown, options?: unknown): Feature[];
  addSource(id: string, source: Source): this;
  getSource(id: string): { serialize(): Source; setData(data: unknown): unknown } | undefined;
  removeSource(id: string): this;
  addLayer(layer: Layer, before?: string): this;
  getLayer(id: string): Layer | undefined;
  removeLayer(id: string): this;
  setFilter(id: string, filter: unknown): this;
  setLayoutProperty(id: string, name: string, value: unknown): this;
  setPaintProperty(id: string, name: string, value: unknown): this;
  getStyle(): Required<Style>;
  setStyle(style: Style | null): this;
  addImage(id: string, image: unknown): void;
  hasImage(id: string): boolean;
  removeImage(id: string): void;
  loadImage(url: string): Promise<{ data: unknown }>;
  addControl(control: Control, position?: string): this;
  removeControl(control: Control): this;
  describe(): { style: Required<Style>; camera: Array<{ method: string; options: Camera; bounds?: Bounds }>;
    center: { lng: number; lat: number }; zoom: number; bearing: number; pitch: number;
    controls: string[]; images: string[]; removed: boolean };
  remove(): void;
}
export declare function createFakeMap(options?: FakeMapOptions): FakeMap;
export declare class FakeControl extends FakeEvents {
  constructor(options?: Record<string, unknown>);
  readonly options: Record<string, unknown>;
  element?: HTMLElement;
  onAdd(map: FakeMap): HTMLElement | undefined;
  onRemove(map?: FakeMap): void;
}
declare class FakeOverlay extends FakeEvents {
  constructor(options?: { element?: HTMLElement; [property: string]: unknown });
  getElement(): HTMLElement | undefined;
  setLngLat(value: Coordinate): this;
  getLngLat(): { lng: number; lat: number };
  addTo(map: FakeMap): this;
  isOpen(): boolean;
  remove(): this;
}
export declare class FakeMarker extends FakeOverlay {}
export declare class FakePopup extends FakeOverlay {
  maxWidth?: string;
  setMaxWidth(width: string): this;
  setDOMContent(node: Node): this;
}
type DrawMode = 'line' | 'polygon';
type Snapshot = { mode: DrawMode; phase: 'drawing' | 'completed' | 'cancelled'; vertices: readonly (readonly [number, number])[] };
export interface FakeOverlayGroup {
  readonly sources?: readonly object[] | undefined;
  readonly layers?: readonly object[] | undefined;
  readonly images?: readonly object[] | undefined;
  readonly styleOverrides?: readonly object[] | undefined;
}
/** Supply the application's overlay group type to preserve its descriptor types on reads and writes. */
export interface FakeLyraMapHost<Group extends FakeOverlayGroup = FakeOverlayGroup> extends EventTarget {
  readonly map: FakeMap;
  drawMode: DrawMode | 'none';
  drawingMeasurements: boolean;
  drawingSticky: boolean;
  drawingCompleteBehavior: 'clear' | 'edit';
  drawingFinishBehavior: 'clear' | 'keep';
  anchorLngLat: readonly [number, number] | null;
  editDrawing(snapshot: Snapshot): boolean;
  cancelDrawing(): boolean;
  completeDrawing(): boolean;
  closeAnchor(): boolean;
  /** Adds or replaces one keyed contribution; `false` for an empty key or a non-object group. */
  setOverlayGroup(key: string, group: Group, options?: { order?: number | undefined }): boolean;
  /** Removes a keyed contribution; whether the key was present. */
  removeOverlayGroup(key: string): boolean;
  /** Reads the merged property and group sources and layers; assignment sets the property value. */
  overlays: Pick<Group, 'sources' | 'layers'>;
  /** Reads the merged property and group images; assignment sets the property value. */
  images: NonNullable<Group['images']>;
  /** Reads the merged property and group overrides; assignment sets the property value. */
  styleOverrides: NonNullable<Group['styleOverrides']>;
  whenIdle(): Promise<void>;
  whenStyleReady(): Promise<void>;
  whenControlsReady(): Promise<void>;
}
export declare function createFakeLyraMapHost<Group extends FakeOverlayGroup = FakeOverlayGroup>(options: { document: Document; map?: FakeMap }): HTMLDivElement & FakeLyraMapHost<Group>;
export declare function createFakeLyraMapHost<Group extends FakeOverlayGroup = FakeOverlayGroup>(options?: { document?: Document; map?: FakeMap }): FakeLyraMapHost<Group>;
