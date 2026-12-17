## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-media-animation-animation-catalog-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/animation/animation.class.js`.
  `getAnimationNames(): LyraMirrorAnimationName[]`
  Import: `@aceshooting/lyra-ui/components/media/animation/animation.class.js`.
  `getEasingNames(): LyraAnimationEasingName[]`

- **`components-media-attachment-chip-attachment-chip-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/attachment-chip/attachment-chip.class.js`.
  `LyraAttachmentIdDetail {
    attachmentId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/media/attachment-chip/attachment-chip.class.js`.
  `LyraAttachmentPreviewRequestDetail extends LyraAttachmentIdDetail {
    name: string;
    mimeType: string;
    src: string;
    // Inherited from LyraAttachmentIdDetail.
    attachmentId: string;
  }`

- **`components-media-attachment-trigger-attachment-trigger-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/attachment-trigger/attachment-trigger.class.js`.
  `LyraAttachmentFilesDetail {
    capability: LyraAttachmentFilesCapability;
    files: readonly File[];
    rejected: readonly LyraFileInputRejectedFile[];
    remainingFiles: number | null;
    remainingTotalSize: number | null;
  }`

- **`components-media-av-player-av-metadata-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/av-player/av-player.class.js`.
  `LyraAvCue {
    readonly cueId: string;
    readonly start: number;
    readonly end?: number;
    readonly text: string;
    readonly speaker?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/media/av-player/av-player.class.js`.
  `LyraAvTrack {
    readonly src: string;
    readonly kind: 'subtitles' | 'captions' | 'descriptions';
    readonly srclang: string;
    readonly label: string;
    readonly default?: boolean;
  }`

- **`components-media-av-player-av-player-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/av-player/av-player.class.js`.
  `LyraAvCueChangeDetail {
    readonly cueId: string | null;
    readonly index: number;
  }`

- **`components-media-avatar-group-avatar-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/avatar-group/avatar-group.class.js`.
  `LyraAvatarGroupOverflowDetail {
    readonly hiddenCount: number;
    readonly hiddenAvatars: readonly LyraAvatar[];
  }`

- **`components-media-avatar-avatar-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/avatar/avatar.class.js`.
  `LyraAvatarErrorDetail {
    image: string;
  }`

- **`components-media-drop-zone-drop-zone-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/drop-zone/drop-zone.class.js`.
  `LyraDropZoneRejectedFile {
    readonly file: File;
    readonly reason: 'type' | 'count' | 'size' | 'directory' | 'read' | 'limit' | 'maxFiles' | 'maxTotalSize';
  }`
  Import: `@aceshooting/lyra-ui/components/media/drop-zone/drop-zone.class.js`.
  `LyraDropZoneFilesDetail {
    readonly files: readonly File[];
    readonly rejected: readonly LyraDropZoneRejectedFile[];
    readonly remainingFiles: number | null;
    readonly remainingTotalSize: number | null;
  }`
  Import: `@aceshooting/lyra-ui/components/media/drop-zone/drop-zone.class.js`.
  `LyraDropZoneFilesEvent extends CustomEvent<LyraDropZoneFilesDetail> {
    readonly target: LyraDropZone;
    readonly currentTarget: LyraDropZone;
  }`
  `lr-files`'s event type on `<lr-drop-zone>`, narrowing `target`/`currentTarget` to `LyraDropZone`
  so a listener reads them without casting — same convention as `lr-file-input`'s own
  `LyraFileInputFilesEvent` below.

- **`components-media-file-icon-file-type-metadata-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-file-icon.js`.
  `createFileTypeMetadataRegistry(entries?: readonly LyraFileTypeMetadataEntry[]): LyraFileTypeMetadataRegistry`
  Import: `@aceshooting/lyra-ui/components/lr-file-icon.js`.
  `getFileTypeMetadata(mimeType: string, fileName?: string): LyraResolvedFileTypeMetadata`
  Import: `@aceshooting/lyra-ui/components/lr-file-icon.js`.
  `LyraFileTypeMetadataEntry {
    readonly mimeTypes: string | readonly string[];
    readonly metadata: LyraFileTypeMetadata;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-file-icon.js`.
  `LyraFileTypeMetadata {
    readonly label: string;
    readonly description?: string;
    readonly abbreviation?: string;
    readonly icon: LyraFileTypeIcon;
    readonly category: LyraFileTypeCategory;
    readonly extensions?: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-file-icon.js`.
  `LyraFileTypeMetadataRegistry {
    resolve(mimeType: string, fileName?: string): LyraResolvedFileTypeMetadata;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-file-icon.js`.
  `LyraResolvedFileTypeMetadata extends LyraFileTypeMetadata {
    readonly provenance: 'builtin' | 'consumer';
    // Inherited from LyraFileTypeMetadata.
    readonly label: string;
    readonly description?: string;
    readonly abbreviation?: string;
    readonly icon: LyraFileTypeIcon;
    readonly category: LyraFileTypeCategory;
    readonly extensions?: readonly string[];
  }`

- **`components-media-file-input-file-input-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/file-input/file-input.class.js`.
  `LyraFileInputFilesDetail {
    readonly files: readonly File[];
    readonly rejected: readonly LyraFileInputRejectedFile[];
    readonly remainingFiles: number | null;
    readonly remainingTotalSize: number | null;
  }`
  Import: `@aceshooting/lyra-ui/components/media/file-input/file-input.class.js`.
  `LyraFileInputObjectValidator {
    observedAttributes?: string[];
    checkValidity: (input: never) => LyraFileInputObjectValidatorResult;
    message?: string | ((input: never) => string);
  }`
  Import: `@aceshooting/lyra-ui/components/media/file-input/file-input.class.js`.
  `LyraFileInputObjectValidatorResult {
    message: string;
    isValid: boolean;
    invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
  }`
  Import: `@aceshooting/lyra-ui/components/media/file-input/file-input.class.js`.
  `LyraFileInputRejectedFile {
    readonly file: File;
    readonly reason: 'type' | 'count' | 'size' | 'directory' | 'read' | 'limit' | 'maxFiles' | 'maxTotalSize';
  }`
  Import: `@aceshooting/lyra-ui/components/media/file-input/file-input.class.js`.
  `LyraFileInputFilesEvent extends CustomEvent<LyraFileInputFilesDetail> {
    readonly target: LyraFileInput;
    readonly currentTarget: LyraFileInput;
  }`
  `lr-files`'s event type, narrowing `target`/`currentTarget` to `LyraFileInput` so a listener reads
  them without casting.

- **`components-media-flag-flag-peer-bulk-compact-contracts`** — Register one compact-tier URL table for flag lists.
  Import: `@aceshooting/lyra-ui/components/media/flag/flag-peer-bulk-compact.js`.
  `registerLyraFlagCompactBulkPeer(): Promise<LyraFlagUrlResolver | null>`

- **`components-media-flag-flag-peer-bulk-standard-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/flag/flag-peer-bulk-standard.js`.
  `registerLyraFlagStandardBulkPeer(): Promise<LyraFlagUrlResolver | null>`

- **`components-media-flag-flag-peer-bulk-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/flag/flag-peer-bulk.js`.
  `registerLyraFlagBulkPeer(): Promise<LyraFlagUrlResolver | null>`

- **`components-media-flag-flag-peer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/flag/flag-peer.js`.
  `registerLyraFlagPeer(): Promise<LyraFlagUrlResolver | null>`

- **`components-media-flag-flag-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/flag/flag.class.js`.
  `loadFlagUrl(importFlags: () => Promise<unknown>): Promise<LyraFlagUrlResolver | null>`
  Import: `@aceshooting/lyra-ui/components/media/flag/flag.class.js`.
  `loadBulkFlagUrl(importFlags: () => Promise<unknown>): Promise<LyraFlagUrlResolver | null>`
  Import: `@aceshooting/lyra-ui/components/media/flag/flag.class.js`.
  `setFlagUrlResolver(value: LyraFlagUrlResolver | Promise<LyraFlagUrlResolver | null> | null): void`

- **`components-media-flag-language-map-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/flag/language-map.js`.
  `alpha3ToAlpha2(code: string): string | undefined`
  Import: `@aceshooting/lyra-ui/components/media/flag/language-map.js`.
  `languageToCountry(language: string): string | undefined`
  Import: `@aceshooting/lyra-ui/components/media/flag/language-map.js`.
  `localeNativeName(tag: string): string`

- **`components-media-image-viewer-image-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/image-viewer/image-viewer.class.js`.
  `LyraImageRegionRect {
    x: number;
    y: number;
    width: number;
    height: number;
  }`

- **`components-media-lightbox-lightbox-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/lightbox/lightbox.class.js`.
  `LyraLightboxHideDetail {
    source: Element;
  }`
  Import: `@aceshooting/lyra-ui/components/media/lightbox/lightbox.class.js`.
  `LyraLightboxImage {
    readonly src: string;
    readonly alt?: string;
    readonly caption?: string;
    readonly thumbnail?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/media/lightbox/lightbox.class.js`.
  `LyraLightboxSource {
    readonly revision: LyraSourceRevision;
    readonly images: LyraIndexedView<LyraSourceRecord<LyraLightboxImage>>;
  }`
  Import: `@aceshooting/lyra-ui/components/media/lightbox/lightbox.class.js`.
  `LyraLightboxItemChangeDetail {
    index: number;
    previousIndex: number;
    item: LyraLightboxItem | null;
    previousItem: LyraLightboxItem | null;
  }`

- **`components-media-map-map-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `loadMaplibre(): Promise<MaplibreModule | null>` — explicit canonical-engine loader.
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `loadModularMap(): Promise<ModularMapModule | null>` — default modular-engine loader.
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `LyraMapFeatureRequirements {
    readonly sources?: Readonly<Record<string, unknown>>;
    readonly layers?: readonly unknown[];
    readonly projection?: unknown;
    readonly terrain?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `ModularMapModule {
    Map: new (options: Record<string, unknown>) => MapLibreMapCapability & { prepareFeatures(requirements: LyraMapFeatureRequirements, options?: { signal?: AbortSignal }): Promise<void>; };
    Map: new (options: Record<string, unknown>) => MapLibreMapCapability;
    Marker: new (options?: { color?: string }) => MapLibreMarkerCapability;
    Popup: new (options?: { offset?: number }) => MapLibrePopupCapability;
    NavigationControl?: MapLibreControlConstructor;
    ScaleControl?: MapLibreControlConstructor;
    GeolocateControl?: MapLibreControlConstructor;
    AttributionControl?: MapLibreControlConstructor;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `MapLibreSourceDataDiff {
    readonly removeAll?: boolean;
    readonly remove?: readonly (string | number)[];
    readonly add?: readonly Feature[];
    readonly update?: readonly {
      readonly id: string | number;
      readonly newGeometry?: Geometry;
      readonly removeAllProperties?: boolean;
      readonly removeProperties?: readonly string[];
      readonly addOrUpdateProperties?: readonly {
        readonly key: string;
        readonly value: unknown;
      }[];
    }[];
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `MapLibreGeoJsonDiff {
    readonly remove?: readonly (string | number)[];
    readonly add?: readonly Feature[];
    readonly update: readonly {
      readonly id: string | number;
      readonly addOrUpdateProperties: readonly {
        readonly key: string;
        readonly value: unknown;
      }[];
      readonly removeProperties: readonly string[];
    }[];
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `MapLibreGeoJsonSource {
    setData(data: unknown): void;
    updateData?(diff: MapLibreSourceDataDiff): void;
    getClusterExpansionZoom?(clusterId: number, callback?: (error: unknown, zoom?: number) => void): Promise<number> | void;
    getClusterLeaves?(clusterId: number, limit: number, offset: number, callback?: (error: unknown, leaves?: Feature[]) => void): Promise<Feature[]> | void;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `MapLibreMapCapability {
    prepareFeatures?(requirements: LyraMapFeatureRequirements, options?: { signal?: AbortSignal }): Promise<void>;
    getCanvas(): HTMLCanvasElement;
    getContainer?(): HTMLElement;
    getPixelRatio?(): number;
    getPadding?(): { top: number; right: number; bottom: number; left: number };
    getCenter(): { lng: number; lat: number };
    getZoom(): number;
    getBearing?(): number;
    getPitch?(): number;
    stop?(): unknown;
    setCenter(center: [number, number]): unknown;
    setZoom(zoom: number): unknown;
    resize(): unknown;
    setMinZoom?(zoom: number): unknown;
    setMaxZoom?(zoom: number): unknown;
    getMaxZoom?(): number;
    setMaxBounds?(bounds: readonly [readonly [number, number], readonly [number, number]] | null): unknown;
    fitBounds?( bounds: [[number, number], [number, number]], options: Record<string, unknown>, eventData: Record<string, unknown>, ): unknown;
    isMoving?(): boolean;
    isStyleLoaded?(): boolean;
    loaded?(): boolean;
    off?(type: string, listener: () => void): this;
    flyTo?(options: Record<string, unknown>, eventData?: Record<string, unknown>): unknown;
    easeTo?(options: Record<string, unknown>, eventData?: Record<string, unknown>): unknown;
    jumpTo?(options: Record<string, unknown>, eventData?: Record<string, unknown>): unknown;
    setPadding?(padding: { top: number; right: number; bottom: number; left: number }): unknown;
    project?(lngLat: [number, number]): { x: number; y: number };
    unproject?(point: [number, number]): { lng: number; lat: number };
    addControl?(control: unknown, position?: string): unknown;
    removeControl?(control: unknown): unknown;
    getBounds?(): { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number };
    remove(): void;
    on(type: 'error', listener: (event: { error?: unknown }) => void): this;
    on(type: 'render' | 'load' | 'style.load' | 'idle' | 'dataloading' | 'sourcedata' | 'movestart' | 'move' | 'error', listener: () => void): this;
    on(type: 'moveend', listener: (event: Readonly<Record<string, unknown>> | undefined) => void): this;
    on(type: 'move', listener: () => void): this;
    on(type: 'boxzoomend', listener: () => void): this;
    on(type: 'movestart' | 'boxzoomstart', listener: (event: Readonly<Record<string, unknown>> | undefined) => void): this;
    on(type: 'click', listener: (event: { point: unknown; lngLat: { lng: number; lat: number }; }) => void): this;
    once(type: 'style.load', listener: () => void): this;
    setStyle(style: unknown, options?: { diff?: boolean }): this;
    getStyle?(): { readonly layers?: readonly { readonly id: string }[] };
    getProjection?(): unknown;
    getTerrain?(): unknown;
    setProjection?(value: unknown): unknown;
    setTerrain?(value: unknown): unknown;
    moveLayer?(id: string, before?: string): unknown;
    getPaintProperty?(id: string, property: string): unknown;
    getLayoutProperty?(id: string, property: string): unknown;
    setLayoutProperty?(id: string, property: string, value: unknown): unknown;
    setFilter?(id: string, filter: unknown): unknown;
    setLayerZoomRange?(id: string, min: number, max: number): unknown;
    setFeatureState?(target: import('./map-feature-state.js').LyraMapFeatureIdentifier, state: import('./map-feature-state.js').LyraMapFeatureState): unknown;
    removeFeatureState?(target: import('./map-feature-state.js').LyraMapFeatureIdentifier, key: string): unknown;
    triggerRepaint?(): unknown;
    getSource(id: string): MapLibreGeoJsonSource | undefined;
    addSource(id: string, source: unknown): this;
    removeSource(id: string): this;
    getLayer(id: string): unknown;
    addLayer(layer: unknown, before?: string): this;
    removeLayer(id: string): this;
    setPaintProperty(layerId: string, name: string, value: unknown): this;
    hasImage?(id: string): boolean;
    addImage?(id: string, image: ImageData, options: { pixelRatio: number; sdf?: boolean }): unknown;
    setMissingStyleImageResolver?(resolver: ((id: string) => void | Promise<void>) | null): unknown;
    updateImage?(id: string, image: ImageData): unknown;
    removeImage?(id: string): unknown;
    queryRenderedFeatures(point: unknown, options?: { layers?: string[] }): unknown[];
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `MapLibreMarkerCapability {
    setLngLat(lngLat: [number, number]): this;
    setPopup(popup?: MapLibrePopupCapability): this;
    getPopup(): MapLibrePopupCapability | undefined;
    addTo(map: MapLibreMapCapability): this;
    remove(): void;
    getElement?(): HTMLElement;
    togglePopup?(): this;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `MaplibreModule {
    Map: new (options: Record<string, unknown>) => MapLibreMapCapability;
    Marker: new (options?: { color?: string }) => MapLibreMarkerCapability;
    Popup: new (options?: { offset?: number }) => MapLibrePopupCapability;
    NavigationControl?: MapLibreControlConstructor;
    ScaleControl?: MapLibreControlConstructor;
    GeolocateControl?: MapLibreControlConstructor;
    AttributionControl?: MapLibreControlConstructor;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map-loader.js`.
  `MapLibrePopupCapability {
    setHTML(html: string): this;
    setText(text: string): this;
    on?(type: 'open' | 'close', listener: () => void): this;
    isOpen?(): boolean;
    getElement?(): HTMLElement | undefined;
    options?: { focusAfterOpen?: boolean };
  }`

- **`components-media-map-scene-configuration-contracts`** — Declarative projection and terrain overrides.
  Import: `@aceshooting/lyra-ui/components/lr-map.js`.
  `LyraMapProjection = 'mercator' | 'globe'`
  `LyraMapTerrain {
    readonly source: string;
    readonly exaggeration?: number;
  }`
  The source names an existing raster elevation source. Exaggeration defaults to 1 and must be finite and nonnegative.

- **`components-media-map-map-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `buildGeoJsonPropertyDiff(previous: unknown, next: unknown): MapLibreGeoJsonDiff | null`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapSourceDataDiff = MapLibreSourceDataDiff`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapEngine = 'modular' | 'maplibre'`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapChoroplethLayer {
    readonly sourceId: string;
    readonly geojson: FeatureCollection;
    readonly field: string;
    readonly stops: readonly (readonly [number, string])[];
    readonly interpolation?: LyraMapChoroplethInterpolation;
    readonly stepBaseColor?: string;
    readonly noData?: LyraMapChoroplethNoData;
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapChoroplethNoData {
    readonly color?: string;
    readonly strokeColor?: string;
    readonly strokeWidth?: number;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapClusterOptions {
    readonly radius?: number;
    readonly maxZoom?: number;
    readonly radiusSteps?: readonly (readonly [number, number])[];
    readonly colorSteps?: readonly (readonly [number, string])[];
    readonly strokeColor?: string;
    readonly countFont?: readonly string[];
    readonly countColor?: string;
    readonly countHaloColor?: string;
    readonly countHaloWidth?: number;
    readonly zoomOnClick?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapGeoJsonDataLayer {
    readonly sourceId: string;
    readonly geojson: Feature | FeatureCollection;
    readonly before?: string;
    readonly minZoom?: number;
    readonly maxZoom?: number;
    readonly tone?: 'accent' | 'success' | 'warning' | 'danger' | 'neutral';
    readonly color?: string;
    readonly strokeColor?: string;
    readonly line?: LyraMapLineOptions;
    readonly point?: LyraMapPointOptions;
    readonly kind?: LyraMapDataLayerKind;
    readonly heatmap?: LyraMapHeatmapOptions;
    readonly cluster?: LyraMapClusterOptions;
    readonly label?: LyraMapLabelOptions;
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapHeatmapOptions {
    readonly weightField?: string;
    readonly weightRange?: readonly [number, number];
    readonly stops?: readonly (readonly [number, string])[];
    readonly radius?: LyraMapHeatmapZoomValue;
    readonly intensity?: LyraMapHeatmapZoomValue;
    readonly opacity?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapLineOptions {
    readonly field?: string;
    readonly stops?: readonly (readonly [number, string])[];
    readonly colors?: readonly (readonly [string, string])[];
    readonly dash?: readonly number[] | readonly (readonly [string, readonly number[]])[];
    readonly width?: number;
    readonly widthStops?: readonly (readonly [zoom: number, width: number])[];
    readonly opacity?: number;
    readonly opacityField?: string;
    readonly opacities?: readonly (readonly [category: string, opacity: number])[];
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapPointIcon {
    readonly value: string;
    readonly path: string;
    readonly viewBox?: readonly [number, number, number, number];
    readonly mode?: LyraMapPointIconMode;
    readonly strokeWidth?: number;
    readonly lineCap?: LyraMapPointIconLineCap;
    readonly lineJoin?: LyraMapPointIconLineJoin;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapPointOptions {
    readonly image?: { readonly field: string; readonly size?: number; readonly shape?: 'circle' | 'square'; readonly border?: string };
    readonly field?: string;
    readonly colors?: readonly (readonly [string, string])[];
    readonly radius?: number | LyraMapPointRadiusOptions;
    readonly strokeWidth?: number;
    readonly strokeColor?: string;
    readonly iconField?: string;
    readonly icons?: readonly LyraMapPointIcon[];
    readonly iconColor?: string;
    readonly iconSize?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapPointRadiusOptions {
    readonly field: string;
    readonly stops: readonly (readonly [number, number])[];
    readonly interpolation?: LyraMapPointRadiusInterpolation;
    readonly fallback?: number;
  }`
  `LyraMapLegendGradientTick {
    readonly value: number;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapControls {
    readonly layers?: false | LyraMapLayersControlOptions | undefined;
    readonly globe?: boolean | LyraMapGlobeControlOptions;
    readonly terrain?: false | LyraMapTerrainControlOptions;
    readonly navigation?: boolean | LyraMapNavigationControlOptions;
    readonly scale?: boolean | LyraMapScaleControlOptions;
    readonly geolocate?: boolean | LyraMapGeolocateControlOptions;
    readonly attribution?: boolean | LyraMapAttributionControlOptions;
  }`
  `LyraMapLayerIcon {
    readonly path: string;
    readonly viewBox?: readonly [number, number, number, number] | undefined;
    readonly mode?: LyraMapPointIconMode | undefined;
    readonly strokeWidth?: number | undefined;
    readonly lineCap?: LyraMapPointIconLineCap | undefined;
    readonly lineJoin?: LyraMapPointIconLineJoin | undefined;
  }`
  `LyraMapLayerChoice {
    readonly id: string;
    readonly label: string;
    readonly disabled?: boolean | undefined;
    readonly icon?: LyraMapLayerIcon | undefined;
    readonly color?: string | undefined;
  }`
  `LyraMapLayerPicker {
    readonly label?: string | undefined;
    readonly value?: string | undefined;
    readonly multiple?: boolean | undefined;
    readonly values?: readonly string[] | undefined;
    readonly disabled?: boolean | undefined;
    readonly choices: readonly LyraMapLayerChoice[];
  }`
  `LyraMapLayerOverlay {
    readonly id: string;
    readonly label: string;
    readonly disabled?: boolean | undefined;
    readonly icon?: LyraMapLayerIcon | undefined;
    readonly color?: string | undefined;
    readonly visible: boolean;
    readonly toggle?: true | undefined;
    readonly picker?: LyraMapLayerPicker | undefined;
  }`
  `LyraMapLayerStandalonePicker {
    readonly id: string;
    readonly label: string;
    readonly disabled?: boolean | undefined;
    readonly icon?: LyraMapLayerIcon | undefined;
    readonly color?: string | undefined;
    readonly toggle: false;
    readonly visible?: undefined;
    readonly picker: LyraMapLayerPicker;
  }`
  `LyraMapLayerGroup {
    readonly id: string;
    readonly label: string;
    readonly overlays: readonly (LyraMapLayerOverlay | LyraMapLayerStandalonePicker)[];
  }`
  `LyraMapLayersControlOptions {
    readonly position?: LyraMapControlPosition | undefined;
    readonly label?: string | undefined;
    readonly basemapLabel?: string | undefined;
    readonly basemap?: string | undefined;
    readonly basemaps?: readonly LyraMapLayerChoice[] | undefined;
    readonly groups?: readonly LyraMapLayerGroup[] | undefined;
  }`
  `LyraMapLayerChangeDetail =
    | { readonly kind: 'basemap'; readonly id: string }
    | { readonly kind: 'overlay'; readonly id: string; readonly visible: boolean }
    | {
      readonly kind: 'picker';
      readonly id: string;
      readonly value: string;
      readonly selected?: boolean;
      readonly values?: readonly string[];
    }`
  `LyraMapGlobeControlOptions {
    readonly position?: LyraMapControlPosition;
    readonly order?: number;
  }`
  `LyraMapTerrainControlOptions {
    readonly position?: LyraMapControlPosition;
    readonly order?: number;
    readonly source: string;
    readonly exaggeration?: number;
  }`
  `LyraMapProjectionChangeDetail {
    readonly projection: LyraMapProjection;
    readonly source: 'control';
  }`
  `LyraMapTerrainChangeDetail {
    readonly terrain: LyraMapTerrain | null;
    readonly source: 'control';
  }`
  `LyraMapCameraInterruptDetail {
    readonly reason: LyraMapCameraInterruptReason;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapNavigationControlOptions {
    readonly position?: LyraMapControlPosition;
    readonly order?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapScaleControlOptions {
    readonly position?: LyraMapControlPosition;
    readonly order?: number;
    readonly unit?: LyraMapScaleUnit;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapPointRadiusInterpolation = 'step' | 'linear'`;
  `LyraMapPointIconMode = 'fill' | 'stroke' | 'fill-stroke'`;
  `LyraMapPointIconLineCap = 'butt' | 'round' | 'square'`;
  `LyraMapPointIconLineJoin = 'miter' | 'round' | 'bevel'`.
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapInstance {
    prepareFeatures?(requirements: LyraMapFeatureRequirements, options?: { signal?: AbortSignal }): Promise<void>;
    getCanvas(): HTMLCanvasElement;
    getCenter(): {
      lng: number;
      lat: number;
    };
    getZoom(): number;
    setCenter(center: [number, number]): unknown;
    setZoom(zoom: number): unknown;
    resize(): unknown;
    setMaxBounds?(bounds?: unknown): unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapLegendEntry {
    readonly color: string;
    readonly label: string;
    readonly pattern?: LyraMapLegendPattern;
    readonly icon?: LyraMapPointIcon | Omit<LyraMapPointIcon, 'value'>;
    readonly group?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapLegendProjection {
    readonly inputCount: number;
    readonly renderedCount: number;
    readonly omittedCount: number;
    readonly truncatedLabelCount: number;
    readonly truncated: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapMarker {
    readonly id?: string;
    readonly lngLat: readonly [number, number];
    readonly color?: string;
    readonly label?: string;
    readonly unsafeHtml?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapMarkerActivationDetail {
    readonly id: string | undefined;
    readonly lngLat: readonly [number, number];
    readonly marker: LyraMapMarker;
    readonly source: LyraMapMarkerActivationSource;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapLegendToggleDetail {
    readonly value: string;
    readonly visible: boolean;
    readonly hiddenCategories: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapLegendPanelToggleDetail {
    readonly open: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapPadding {
    readonly top?: number;
    readonly right?: number;
    readonly bottom?: number;
    readonly left?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapVisibleBoundsOptions {
    readonly padded?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapFitBoundsOptions {
    readonly padding?: number | LyraMapPadding;
    readonly maxZoom?: number;
    readonly animate?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapViewChangeDetail {
    readonly center: readonly [number, number];
    readonly zoom: number;
    readonly source: LyraMapViewChangeSource;
    readonly bounds?: LyraMapBounds;
  }`
  `LyraMapViewChangeSource = 'user' | 'fit' | 'command'`.
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapMoveDetail {
    readonly center: readonly [number, number];
    readonly zoom: number;
    readonly bounds?: LyraMapBounds;
  }`
  `LyraMapPoint = readonly [number, number]`.
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapCameraOptions {
    readonly center?: readonly [number, number];
    readonly zoom?: number;
    readonly bearing?: number;
    readonly pitch?: number;
    readonly duration?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  `LyraMapStyleSpecification {
    readonly version: 8;
    readonly sources: Readonly<Record<string, unknown>>;
    readonly layers: readonly unknown[];
    readonly name?: string;
    readonly sprite?: string | readonly Readonly<{
      id: string;
      url: string;
    }>[];
    readonly glyphs?: string;
    readonly projection?: unknown;
    readonly terrain?: unknown;
  }`

- **`components-media-media-card-media-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/media-card/media-card.class.js`.
  `LyraMediaCardOpenDetail {
    src: string;
    filename: string;
  }`

- **`components-media-sequence-playback-sequence-playback-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/sequence-playback/sequence-playback.class.js`.
  `LyraSequencePlaybackRateDetail {
    rate: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/sequence-playback/sequence-playback.class.js`.
  `LyraSequencePlaybackSeekDetail {
    timeMs: number;
  }`
  Import: `@aceshooting/lyra-ui/components/media/sequence-playback/sequence-playback.class.js`.
  `LyraSequencePlaybackStepDetail {
    currentIndex: number;
  }`

- **`components-media-video-playlist-video-playlist-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/video-playlist/video-playlist.class.js`.
  `LyraVideoPlaylistChangeDetail {
    readonly previousIndex: number;
    readonly currentIndex: number;
    readonly video: LyraVideoPlaylistVideo | null;
  }`
  Import: `@aceshooting/lyra-ui/components/media/video-playlist/video-playlist.class.js`.
  `LyraVideoPlaylistItem {
    readonly title: string;
    readonly poster?: string;
    readonly duration?: number;
    readonly unavailable?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/media/video-playlist/video-playlist.class.js`.
  `LyraVideoPlaylistSource {
    readonly src: string;
    readonly type: string;
    readonly media: string;
  }`
  Import: `@aceshooting/lyra-ui/components/media/video-playlist/video-playlist.class.js`.
  `LyraVideoPlaylistTrack {
    readonly src: string;
    readonly kind: string;
    readonly srclang: string;
    readonly label: string;
    readonly default: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/media/video-playlist/video-playlist.class.js`.
  `LyraVideoPlaylistVideo {
    readonly title: string;
    readonly poster: string;
    readonly sources: readonly LyraVideoPlaylistSource[];
    readonly tracks: readonly LyraVideoPlaylistTrack[];
  }`

- **`components-media-video-video-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/media/video/video.class.js`.
  `VideoState {
    playing: boolean;
    currentTime: number;
    duration: number;
    volume: number;
    muted: boolean;
    playbackRate: number;
  }`

Numeric language regions (for example `es-419` and `en-001`) do not derive a single country flag.
Use the locale's visible label, or explicitly choose a `country` when the application needs a
particular country. Representative language mappings also include `lb` (Luxembourgish) and `fil`
(Filipino); these mappings do not imply that a Lyra translation catalog is installed.

- **`components-media-map-owned-contracts`** — Map resource, interaction, drawing and lifecycle data contracts.
  Import these types from `@aceshooting/lyra-ui/components/media/map/map.class.js`.
  External layer signatures include their inherited interaction and source options. Drawing
  coordinates use longitude/latitude pairs; length is in metres and area is in square metres.
  `LyraMapAnchorAvoidObstacle {
    readonly element: Element;
    readonly side: LyraMapAnchorAvoidSide;
  }`
  `LyraMapAnchorSafeArea {
    readonly blockStart?: number;
    readonly inlineEnd?: number;
    readonly blockEnd?: number;
    readonly inlineStart?: number;
  }`
  `LyraMapCanvasDataLayer {
    readonly kind: 'canvas';
    readonly canvas: HTMLCanvasElement;
    readonly coordinates: LyraMapSourceCoordinates;
    readonly animate?: boolean;
    readonly redrawRevision?: number;
    readonly sourceId: string;
    readonly before?: string;
    readonly minZoom?: number;
    readonly maxZoom?: number;
    readonly opacity?: number;
    readonly category?: string;
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  `LyraMapExternalDataLayerOptions {
    readonly sourceId: string;
    readonly before?: string;
    readonly minZoom?: number;
    readonly maxZoom?: number;
    readonly opacity?: number;
    readonly category?: string;
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  `LyraMapImageDataLayer {
    readonly kind: 'image';
    readonly url: string;
    readonly coordinates: LyraMapSourceCoordinates;
    readonly sourceId: string;
    readonly before?: string;
    readonly minZoom?: number;
    readonly maxZoom?: number;
    readonly opacity?: number;
    readonly category?: string;
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  `LyraMapLabelOptions {
    readonly field?: string;
    readonly expression?: readonly LyraMapLabelValue[];
    readonly placement?: 'point' | 'line';
    readonly anchor?: LyraMapLabelAnchor;
    readonly offset?: readonly [number, number];
    readonly size?: number;
    readonly color?: string;
    readonly haloColor?: string;
    readonly haloWidth?: number;
    readonly minZoom?: number;
    readonly font?: readonly string[];
    readonly allowOverlap?: boolean;
    readonly ignorePlacement?: boolean;
  }`
  `LyraMapRasterDataLayer {
    readonly kind: 'raster';
    readonly source: LyraMapTileSource & { readonly tileSize?: number };
    readonly sourceId: string;
    readonly before?: string;
    readonly minZoom?: number;
    readonly maxZoom?: number;
    readonly opacity?: number;
    readonly category?: string;
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  `LyraMapTileSource {
    readonly url?: string;
    readonly tiles?: readonly string[];
    readonly minZoom?: number;
    readonly maxZoom?: number;
    readonly attribution?: string;
    readonly scheme?: 'xyz' | 'tms';
  }`
  `LyraMapVectorDataLayer {
    readonly kind: 'vector';
    readonly source: LyraMapTileSource;
    readonly sourceLayer: string;
    readonly render: 'line' | 'circle' | 'fill' | 'symbol';
    readonly color?: string;
    readonly strokeColor?: string;
    readonly width?: number;
    readonly radius?: number;
    readonly categoryField?: string;
    readonly paint?: LyraMapVectorPaint;
    readonly layout?: LyraMapVectorLayout;
    readonly filter?: LyraMapVectorStyleExpression;
    readonly label?: LyraMapLabelOptions;
    readonly sourceId: string;
    readonly before?: string;
    readonly minZoom?: number;
    readonly maxZoom?: number;
    readonly opacity?: number;
    readonly category?: string;
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  `LyraMapVectorPaint {
    readonly 'line-color'?: LyraMapVectorColorValue;
    readonly 'line-width'?: LyraMapVectorNumericValue;
    readonly 'circle-color'?: LyraMapVectorColorValue;
    readonly 'circle-radius'?: LyraMapVectorNumericValue;
    readonly 'circle-stroke-color'?: LyraMapVectorColorValue;
    readonly 'circle-stroke-width'?: LyraMapVectorNumericValue;
    readonly 'fill-color'?: LyraMapVectorColorValue;
    readonly 'fill-outline-color'?: LyraMapVectorColorValue;
    readonly 'icon-color'?: LyraMapVectorColorValue;
    readonly 'icon-halo-color'?: LyraMapVectorColorValue;
    readonly 'icon-halo-width'?: LyraMapVectorNumericValue;
    readonly 'text-color'?: LyraMapVectorColorValue;
    readonly 'text-halo-color'?: LyraMapVectorColorValue;
    readonly 'text-halo-width'?: LyraMapVectorNumericValue;
  }`
  `LyraMapVectorLayout {
    readonly 'line-cap'?: 'butt' | 'round' | 'square';
    readonly 'line-join'?: 'bevel' | 'round' | 'miter';
    readonly 'icon-image'?: string | LyraMapVectorStyleExpression;
    readonly 'icon-size'?: LyraMapVectorNumericValue;
    readonly 'icon-allow-overlap'?: boolean;
    readonly 'icon-ignore-placement'?: boolean;
    readonly 'text-size'?: LyraMapVectorNumericValue;
    readonly 'text-allow-overlap'?: boolean;
    readonly 'text-ignore-placement'?: boolean;
    readonly 'symbol-placement'?: 'point' | 'line';
  }`
  `LyraMapDrawingMetrics {
    readonly length: number;
    readonly area: number;
    readonly centroid: readonly [number, number] | null;
  }`
  `LyraMapDrawingSnapshot {
    readonly mode: 'line' | 'polygon';
    readonly phase: 'drawing' | 'completed' | 'cancelled';
    readonly vertices: readonly (readonly [number, number])[];
    readonly metrics?: LyraMapDrawingMetrics;
    readonly geometry?: Readonly<{ type: 'LineString'; coordinates: readonly (readonly [number, number])[]; }> | Readonly<{ type: 'Polygon'; coordinates: readonly (readonly (readonly [number, number])[])[]; }>;
  }`
  `LyraMapFeatureStateTarget {
    readonly origin?: LyraMapFeatureOrigin;
    readonly source: string;
    readonly sourceLayer?: string;
    readonly id: string | number;
  }`
  `LyraMapResolvedFeatureStateTarget {
    readonly origin: LyraMapFeatureOrigin;
    readonly source: string;
    readonly sourceLayer?: string;
    readonly id: string | number;
  }`
  `LyraMapFeatureIdentifier {
    readonly source: string;
    readonly sourceLayer?: string;
    readonly id: string | number;
  }`
  `LyraMapImageExportOptions {
    readonly type?: LyraMapImageExportType;
    readonly attribution?: boolean;
  }`
  `LyraMapImage {
    readonly id: string;
    readonly source: { readonly kind: 'svg'; readonly markup: string } | { readonly kind: 'url'; readonly url: string };
    readonly width: number;
    readonly height: number;
    readonly pixelRatio: number;
    readonly sdf?: boolean;
  }`
  `LyraMapStyleOverride {
    readonly layerId?: string;
    readonly before?: string | null;
    readonly paint?: Readonly<Record<string, LyraMapStyleValue>>;
    readonly layout?: Readonly<Record<string, LyraMapStyleValue>>;
    readonly source?: string;
    readonly sourceLayer?: string;
    readonly layerType?: string;
  }`
  `LyraMapBasemapInteraction {
    readonly layerId?: string;
    readonly interactive?: boolean;
    readonly priority?: number;
    readonly source?: string;
    readonly sourceLayer?: string;
    readonly layerType?: string;
  }`
  An entry gives either `layerId` or at least one selector field, never both.
  `LyraMapStyleLayerSelector {
    readonly source?: string;
    readonly sourceLayer?: string;
    readonly layerType?: string;
  }`
  `LyraMapStyleLayer {
    readonly id: string;
    readonly type: string;
    readonly source?: string;
    readonly sourceLayer?: string;
  }`
  `LyraMapStyleSource {
    readonly id: string;
    readonly type: string;
  }`
  `LyraMapInteractionOptions {
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  `LyraMapAnchorDisconnectDetail {
    readonly reason: 'disconnect' | 'map-removed';
    readonly anchor: HTMLElement;
  }`
  `LyraMapAnchorCloseDetail {
    readonly reason: LyraMapAnchorCloseReason;
  }`
  `LyraMapDrawingCancelDetail {
    readonly reason: LyraMapDrawingCancelReason;
    readonly mode: 'line' | 'polygon';
    readonly phase: 'drawing' | 'completed' | 'cancelled';
    readonly vertices: readonly (readonly [number, number])[];
    readonly metrics?: LyraMapDrawingMetrics;
    readonly geometry?: Readonly<{ type: 'LineString'; coordinates: readonly (readonly [number, number])[]; }> | Readonly<{ type: 'Polygon'; coordinates: readonly (readonly (readonly [number, number])[])[]; }>;
  }`
  `LyraMapDrawingVertexEndDetail {
    readonly index: number;
    readonly mode: 'line' | 'polygon';
    readonly phase: 'drawing' | 'completed' | 'cancelled';
    readonly vertices: readonly (readonly [number, number])[];
    readonly metrics?: LyraMapDrawingMetrics;
    readonly geometry?: Readonly<{ type: 'LineString'; coordinates: readonly (readonly [number, number])[]; }> | Readonly<{ type: 'Polygon'; coordinates: readonly (readonly (readonly [number, number])[])[]; }>;
  }`
  `LyraMapFeatureHit {
    readonly layerId: string;
    readonly origin: LyraMapFeatureOrigin;
    readonly source: string;
    readonly sourceLayer?: string;
    readonly id?: string | number;
    readonly properties: { readonly [key: string]: LyraMapFeatureValue };
    readonly target?: LyraMapResolvedFeatureStateTarget;
  }`
  `LyraMapGeolocateErrorDetail {
    readonly code: LyraMapGeolocationErrorCode;
  }`
  `LyraMapGeolocateDetail {
    readonly lngLat: readonly [number, number];
    readonly accuracy: number;
  }`
  `LyraMapCoordinateCopyDetail {
    readonly lngLat: readonly [number, number];
    readonly text: string;
    readonly success: boolean;
  }`
  `LyraMapHoverReadoutDetail {
    readonly lngLat: readonly [number, number];
    readonly point: LyraMapPoint;
    readonly hit?: LyraMapFeatureHit;
  }`
  `LyraMapHoverReadoutFormatter = (detail: LyraMapHoverReadoutDetail) => string | null | undefined`
  `LyraMapPointerDetail {
    readonly lngLat: readonly [number, number];
    readonly point: LyraMapPoint;
  }`
  `LyraMapGeolocateControlOptions {
    readonly position?: LyraMapControlPosition;
    readonly order?: number;
    readonly trackUserLocation?: boolean;
    readonly showUserLocation?: boolean;
    readonly showAccuracyCircle?: boolean;
    readonly zoomToUserAccuracy?: boolean;
    readonly positionOptions?: { readonly enableHighAccuracy?: boolean; readonly timeout?: number; readonly maximumAge?: number };
    readonly fitBoundsOptions?: { readonly maxZoom?: number };
  }`
  `LyraMapAttributionLink { readonly label: string; readonly url: string }`
  `LyraMapAttributionControlOptions {
    readonly position?: LyraMapControlPosition;
    readonly order?: number;
    readonly compact?: boolean;
    readonly customAttribution?: string | LyraMapAttributionLink | readonly (string | LyraMapAttributionLink)[];
    readonly initialExpanded?: boolean;
    readonly attributionOrder?: LyraMapAttributionOrder;
  }`
  `LyraMapAttributionToggleDetail {
    readonly expanded: boolean;
  }`
  `LyraMapGeolocateOutOfBoundsDetail {
    readonly code: 'out-of-bounds';
  }`
  `LyraMapImageExportErrorDetail {
    readonly code: LyraMapImageExportErrorCode;
  }`
  `LyraMapInteractionDetail {
    readonly lngLat: readonly [number, number];
    readonly hit?: LyraMapFeatureHit;
    readonly feature?: LyraMapFeature;
    readonly point: LyraMapPoint;
    readonly clientX: number;
    readonly clientY: number;
  }`
  `LyraMapInteractionPosition {
    readonly point: LyraMapPoint;
    readonly clientX: number;
    readonly clientY: number;
  }`
  `LyraMapOverlayGroup {
    readonly sources?: readonly LyraMapOverlaySource[];
    readonly layers?: readonly LyraMapOverlayLayer[];
    readonly images?: readonly LyraMapImage[];
    readonly styleOverrides?: readonly LyraMapStyleOverride[];
  }`
  `LyraMapOverlayGroupOptions {
    readonly order?: number;
  }`
  `LyraMapOverlays {
    readonly sources?: readonly LyraMapOverlaySource[];
    readonly layers?: readonly LyraMapOverlayLayer[];
  }`
  `LyraMapOverlaySource {
    readonly id: string;
    readonly source: Readonly<Record<string, unknown>>;
  }`
  `LyraMapOverlayLayer {
    readonly layer: Readonly<Record<string, unknown>> & { readonly id: string; readonly type: string };
    readonly before?: string;
    readonly interactive?: boolean;
    readonly priority?: number;
  }`
  `LyraMapPickDetail {
    readonly trigger: 'pointer' | 'keyboard';
    readonly lngLat: readonly [number, number];
    readonly hit?: LyraMapFeatureHit;
    readonly feature?: LyraMapFeature;
    readonly point: LyraMapPoint;
    readonly clientX: number;
    readonly clientY: number;
  }`
  `LyraMapReadinessDetail {
    readonly generation: number;
  }`

- **`components-media-map-scene-types-contracts`** — Geographic scene input and event data.
  Import these types from `@aceshooting/lyra-ui/components/lr-map.js`.
  `LyraMapPosition {
    readonly lngLat: readonly [longitude: number, latitude: number];
    readonly altitude?: number;
    readonly altitudeReference?: 'sea-level' | 'terrain';
  }`
  `LyraMapSceneObjectBase {
    readonly id: string;
    readonly label: string;
    readonly color?: string;
    readonly opacity?: number;
    readonly interactive?: boolean;
    readonly showLabel?: boolean;
  }`
  The following object interfaces include all inherited `LyraMapSceneObjectBase` members.
  `LyraMapSceneMarker {
    readonly id: string;
    readonly label: string;
    readonly color?: string;
    readonly opacity?: number;
    readonly interactive?: boolean;
    readonly showLabel?: boolean;
    readonly kind: 'marker';
    readonly position: LyraMapPosition;
    readonly radius?: number;
  }`
  `LyraMapScenePath {
    readonly id: string;
    readonly label: string;
    readonly color?: string;
    readonly opacity?: number;
    readonly interactive?: boolean;
    readonly showLabel?: boolean;
    readonly kind: 'path';
    readonly positions: readonly LyraMapPosition[];
    readonly interpolation?: 'linear' | 'great-circle';
    readonly width?: number;
  }`
  `LyraMapSceneArc {
    readonly id: string;
    readonly label: string;
    readonly color?: string;
    readonly opacity?: number;
    readonly interactive?: boolean;
    readonly showLabel?: boolean;
    readonly kind: 'arc';
    readonly start: LyraMapPosition;
    readonly end: LyraMapPosition;
    readonly height: number;
    readonly width?: number;
  }`
  `LyraMapSceneModel {
    readonly id: string;
    readonly label: string;
    readonly color?: string;
    readonly opacity?: number;
    readonly interactive?: boolean;
    readonly showLabel?: boolean;
    readonly kind: 'model';
    readonly position: LyraMapPosition;
    readonly source: LyraMapModelSource;
    readonly metersPerUnit?: number;
    readonly orientation?: LyraMapQuaternion;
  }`
  `LyraMapScene {
    readonly objects: readonly LyraMapSceneObject[];
  }`
  `LyraMapSceneStateDetail {
    readonly revision: number;
    readonly state: 'loading' | 'ready' | 'partial' | 'empty' | 'unavailable' | 'error';
    readonly code?: LyraMapSceneErrorCode;
  }`
  `LyraMapSceneActivateDetail {
    readonly id: string;
    readonly kind: 'marker' | 'path' | 'arc' | 'model' | 'custom';
    readonly layerId?: string;
    readonly source: 'pointer' | 'keyboard';
    readonly position?: LyraMapPosition;
  }`
  Supporting aliases are exported from the same entry:
  `LyraMapQuaternion = readonly [x: number, y: number, z: number, w: number]`,
  `LyraMapModelFormat = 'gltf' | 'glb' | 'stl' | 'obj' | 'ply' | 'xyz' | 'pcd'`,
  `LyraMapModelSource = { readonly format: LyraMapModelFormat; readonly bytes: ArrayBuffer | Uint8Array } | { readonly format: LyraMapModelFormat; readonly src: string }`,
  `LyraMapSceneObject = LyraMapSceneMarker | LyraMapScenePath | LyraMapSceneArc | LyraMapSceneModel`,
  and `LyraMapSceneErrorCode = 'invalid' | 'limit' | 'model' | 'resource' | 'engine' | 'projection' | 'terrain' |
  'context-lost' | 'altitude'`.
  The state and activation types include renderer-facing alternatives; scene status emits
  `loading`, `ready`, `partial`, `empty`, `unavailable` or `error`, and codes other than
  `resource`, `projection` and `terrain`. Text activation uses the four declared object kinds without
  `layerId`. Status does not supply completed-frame visibility. See Geographic scene input and text
  fallback above for drawing semantics, defaults, limits and ownership.

- **`components-media-image-viewer-panorama-contracts`** — Shared panorama camera, hotspot and selection data for image and video viewers.
  Import types from `@aceshooting/lyra-ui/components/lr-image-viewer.js` or
  `@aceshooting/lyra-ui/components/lr-video.js`.
  `LyraPanoramaCamera {
    readonly yaw: number;
    readonly pitch: number;
    readonly fieldOfView: number;
  }`
  Angles are radians; fieldOfView is degrees. Camera writes are normalized by the viewer.
  `LyraPanoramaHotspot {
    readonly id: string;
    readonly yaw: number;
    readonly pitch: number;
    readonly label?: string;
  }`
  `LyraPanoramaHotspotSelectDetail {
    readonly hotspot: LyraPanoramaHotspot;
    readonly id: string;
    readonly index: number;
  }`
  Selection identifies the admitted hotspot and its row in the viewer's current hotspot data.


### GeoJSON row order, zoom bounds and label placement

A GeoJSON `dataLayers` row accepts `before`, `minZoom` and `maxZoom`, matching external
source rows. `before` names another row's public `sourceId` or a native layer; a concrete member
of a generated row anchors its whole group. Fill, outline, point/icon, cluster/count, heatmap and
label members keep their internal order. Missing anchors append with a development diagnostic;
self-anchors and cycles reject the proposed assignment before native mutation. While an ordering
anchor is active, the complete mixed proposal must fit the existing planner limits: 128 logical
groups and 1,024 characters per group identifier. An authored `before` target is limited to
128 characters. These ordering limits do not apply to otherwise-default rows after all anchors
have been removed and their default order restored.

Finite zoom bounds are clamped to `[0,24]`. Omitted bounds use `0` and `24`; the minimum is
inclusive and maximum exclusive. Equal bounds describe an empty interval. A reversed authored
range or invalid new field rejects the whole proposal while the previous accepted map remains
installed. Changing only order or zoom bounds retains source identity and feature state. The
row range applies to every generated member, including count labels and point icons. A label's
effective minimum is the greater of its own `minZoom` and the row minimum. Native clustering's
`cluster.maxZoom` is a source clustering threshold and does not replace the row's visibility range.

`label.anchor` accepts `center`, `left`, `right`, `top`, `bottom`, `top-left`, `top-right`,
`bottom-left` or `bottom-right`. `label.offset` is a frozen copy of two finite numbers in
`[-16,16]`, measured in ems of the effective native text size. Omission preserves the native
center anchor and `[0,0]` offset. These are physical native coordinates: positive x points right
and positive y down in label coordinates. RTL changes text shaping, not these coordinates.
Bearing, pitch and line placement follow native symbol rotation/alignment; down does not always
mean geographic south or viewport down. Collision rules can still suppress a label.

```ts
import '@aceshooting/lyra-ui/components/lr-map.js';
import type { LyraMapGeoJsonDataLayer } from '@aceshooting/lyra-ui/components/media/map/map.class.js';

// Use a glyph-capable mapStyle and localized name properties in the GeoJSON.
const places: LyraMapGeoJsonDataLayer = {
  sourceId: 'places', geojson: placeFeatures, before: 'roads', minZoom: 3, maxZoom: 18,
  label: { field: 'name', anchor: 'top', offset: [0, 1.25] },
};
map.dataLayers = [places, roads];
```

A top anchor with positive y offset places the label below its feature anchor. Choose enough
offset for the authored icon and text sizes; there is no implicit icon measurement. The same
label options apply to vector and GeoJSON point/line label routes. Removing an authored anchor
or offset restores native defaults without replacing a compatible label layer.

### Typed vector row styling

A `kind: 'vector'` row accepts optional `paint`, `layout` and `filter` objects. Their finite
vocabulary depends on `render`: line color/width and cap/join; circle color/radius/stroke;
fill color/outline; or symbol icon/text color, halo, size, overlap and placement. Row `opacity`
and category muting own alpha. Explicit primary paint/layout entries override defaults;
secondary labels on line/circle/fill rows continue to use `label` options. A row filter applies
to both its primary layer and secondary label. Omission restores defaults without replacing
an unchanged source. Unsupported properties/operators and explicitly supplied `undefined`
reject the proposed assignment before native mutation.

Expressions admit bounded `case`, `match`, `step` and linear `interpolate`, with finite numeric
or string feature reads and zoom inputs. Filters admit bounded boolean combinations, property
presence and scalar comparisons. Arithmetic, arbitrary native operators and feature-state
expressions are not accepted here; use `overlays` for the broader native descriptor API.
Only color outputs resolve CSS values against the map element. Property names, match labels,
filter strings and image IDs remain data, even when they resemble CSS tokens.

An icon-only symbol needs `layout['icon-image']` and does not require glyphs. Text symbols
require the existing glyph-capable style and `label`. Icon IDs are finite literal leaves or
bounded conditional outputs, supplied by `images` or the existing missing-image provider.
Icon color and halo affect SDF images; ordinary raster icons retain their original colors.
Neither symbols nor labels render HTML.

The compiled per-row ceilings (65,536 values, depth 20 and 8 MiB of text) are upper bounds,
subject to the existing complete native proposal admission limits: 50,000 values and 1 MiB of
text shared by owned overlays and external rows. Compilation, resolved colors, concrete order
anchors and prepared local-image URLs are checked together before generated or native writes.

```ts
import type { LyraMapVectorDataLayer } from '@aceshooting/lyra-ui/components/media/map/map.class.js';

const roads: LyraMapVectorDataLayer = {
  kind: 'vector', sourceId: 'roads', source: { url: tileJsonUrl }, sourceLayer: 'roads', render: 'line',
  paint: {
    'line-color': ['match', ['get', 'class'], 'primary', 'var(--lr-color-brand-600)', '#667788'],
    'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1, 14, 8],
  },
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  filter: ['has', 'class'],
};
map.dataLayers = [roads];
```
