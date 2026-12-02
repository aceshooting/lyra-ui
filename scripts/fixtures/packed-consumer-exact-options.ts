import { toast, type ConfirmOptions, type LyraImageEditorEditState, type LyraMapPlaybackTrackOptions, type LyraToastOptions, type McpAppToolResultOptions } from '@aceshooting/lyra-ui';
import { LyraInput } from '@aceshooting/lyra-ui/components/lr-input.js';
import type { LyraHistogram } from '@aceshooting/lyra-ui/components/lr-histogram.js';
import type { LyraImageEditor } from '@aceshooting/lyra-ui/components/lr-image-editor.js';
import type {
  LyraMap, LyraMapControls, LyraMapLineOptions, LyraMapPlaybackProgressDetail, LyraMapRasterDataLayer, LyraMapVectorDataLayer,
} from '@aceshooting/lyra-ui/components/lr-map.js';
import { getLyraEventTarget } from '@aceshooting/lyra-ui/utilities/event-target.js';
import { createScopedRegistry } from '@aceshooting/lyra-ui/utilities/scoped-registry.js';
import { lyraThemeBootstrapPlugin, type LyraThemeBootstrapPluginOptions } from '@aceshooting/lyra-ui/vite/theme-bootstrap.js';
import { defineConfig, type Plugin } from 'vite';
import type { RegisteredAnimationSpec, LyraStyle } from '@aceshooting/lyra-ui';
import { createAgentStreamState, createProviderSnapshotBudget, type ProviderSnapshotLimits } from '@aceshooting/lyra-ui/ai';
import type { LyraExportButton } from '@aceshooting/lyra-ui/components/lr-export-button.js';
import type { LyraFlagFidelity, LyraFlagUrlResolver } from '@aceshooting/lyra-ui/components/lr-flag.js';
import { lyraStyleAttributes, setLyraStyle } from '@aceshooting/lyra-ui/theme.js';
import type { LyraTreeItem } from '@aceshooting/lyra-ui/components/lr-tree-item.js';
import type { LyraTextarea } from '@aceshooting/lyra-ui/components/lr-textarea.js';
import type { LyraCodeEditor } from '@aceshooting/lyra-ui/components/lr-code-editor.js';
import type { MaplibreModule } from '@aceshooting/lyra-ui/components/media/map/map-loader.js';
import { layeredLayout } from '@aceshooting/lyra-ui/utilities/layered-layout.js';
import { virtualAnchorFromRect } from '@aceshooting/lyra-ui/utilities/positioner.js';

declare const icon: LyraToastOptions['icon'];
toast({ message: 'Saved', icon, duration: undefined });
createScopedRegistry({}, { document: undefined });
export const dialog: ConfirmOptions = { title: 'Continue?', confirmLabel: undefined };
export const controls: LyraMapControls = {
  attribution: { customAttribution: undefined },
  geolocate: { positionOptions: { timeout: undefined } },
};
export const layer: LyraMapRasterDataLayer = {
  kind: 'raster',
  sourceId: 'tiles',
  source: { tiles: ['https://example.org/{z}/{x}/{y}'], attribution: undefined, tileSize: undefined },
};
export const plugin: LyraThemeBootstrapPluginOptions = { storageKey: undefined };
export const vitePlugin: Plugin = lyraThemeBootstrapPlugin(plugin);
export const viteConfig = defineConfig({ plugins: [vitePlugin] });

declare const inputEvent: Event;
const fieldTarget = getLyraEventTarget(inputEvent, LyraInput);
export const fieldValue: string | null = fieldTarget?.value ?? null;
// @ts-expect-error A bubbled event can have a different target.
export const uncheckedValue: string = fieldTarget.value;

// @ts-expect-error Every toast needs a message.
toast({ icon: undefined });
// @ts-expect-error The raster layer kind must be explicit.
export const missingKind: LyraMapRasterDataLayer = { ...layer, kind: undefined };
// @ts-expect-error Optional fields still reject unrelated types.
toast({ message: 'Saved', icon: 10 });

// @ts-expect-error A successful tool result must omit the error key.
export const invalidResult: McpAppToolResultOptions = { frameGeneration: 1, result: true, error: undefined };
declare const vector: LyraMapVectorDataLayer;
// @ts-expect-error An explicitly supplied vector paint dictionary must contain style data.
export const invalidVector: LyraMapVectorDataLayer = { ...vector, paint: undefined };


export const animation: RegisteredAnimationSpec = {
  keyframes: [], durationProperties: [], fallbackDuration: undefined,
};
declare const exporter: LyraExportButton;
exporter.formats = [{ formatId: 'text', label: 'Text', extension: undefined }];
for (const format of exporter.formats) {
  if (typeof format === 'object' && 'extension' in format) format.extension.toUpperCase();
}
const state = createAgentStreamState({ maxMessages: undefined });
export const messageLimit: number = state.limits.maxMessages;
setLyraStyle({ accentBackground: { light: undefined, dark: 'navy' } });
declare const style: LyraStyle;
const background = style.accentBackground;
if (background && typeof background === 'object' && 'light' in background) {
  const light: string | null = background.light;
  void light;
}
// Existing application implementations may rely on the option being present only with a value.
declare const resolver: (code: string, options?: { variant?: LyraFlagFidelity }) => Promise<string | undefined>;
export const compatibleResolver: LyraFlagUrlResolver = resolver;

declare const existingLimits: Readonly<ProviderSnapshotLimits>;
createProviderSnapshotBudget(existingLimits);
createProviderSnapshotBudget({ maxDepth: undefined });
// @ts-expect-error An override keeps its numeric value type.
createProviderSnapshotBudget({ maxDepth: 'four' });

declare const treeItem: LyraTreeItem;
treeItem.getChildrenItems({ includeDisabled: undefined });
declare const textarea: LyraTextarea;
declare const codeEditor: LyraCodeEditor;
textarea.scrollPosition({ top: undefined, left: 0 });
codeEditor.scrollPosition({ top: 0, left: undefined });
const anchor = virtualAnchorFromRect({ x: 1, y: 2, width: undefined, contextElement: undefined });
if ('contextElement' in anchor) {
  const context: Element = anchor.contextElement;
  void context;
}
layeredLayout({ nodes: [], edges: [], options: undefined });
lyraStyleAttributes({ density: undefined });
declare const markerConstructor: new (options?: { color?: string }) => InstanceType<MaplibreModule['Marker']>;
export const compatibleMarkerConstructor: MaplibreModule['Marker'] = markerConstructor;

declare const imageEditor: LyraImageEditor;
const previewOptions: Pick<LyraImageEditor, 'previewCanvas'> = {};
previewOptions.previewCanvas = document.createElement('canvas');
delete previewOptions.previewCanvas;
imageEditor.previewCanvas = document.createElement('canvas');
imageEditor.previewCanvas = undefined;
// @ts-expect-error A preview surface must be a canvas.
imageEditor.previewCanvas = document.createElement('div');
const edit: LyraImageEditorEditState = imageEditor.editState;
imageEditor.editState = { ...edit, adjustments: { ...edit.adjustments, exposure: 12 } };
imageEditor.addEventListener('lr-change', event => {
  imageEditor.editState = event.detail.editState;
  // @ts-expect-error Event snapshots expose read-only adjustments.
  event.detail.editState.adjustments.exposure = 0;
});

declare const playbackMap: LyraMap;
export const linePaint: LyraMapLineOptions = { field: 'mode', opacityField: 'day', opacities: [['weekday', 0.5]] };
export const defaultOpacityField: LyraMapLineOptions = { ...linePaint, opacityField: undefined };
playbackMap.playbackFollow = true;
playbackMap.playbackFollowDuration = 250;
playbackMap.playbackFollowZoom = 12;
playbackMap.playbackFollowZoom = undefined;
playbackMap.playbackFollowMinZoom = 12;
playbackMap.playbackFollowMinZoom = undefined;
const trackOptions: LyraMapPlaybackTrackOptions = { allowEqualTimestamps: undefined };
playbackMap.setPlaybackTrack([], trackOptions);
playbackMap.setPlaybackTrack([], { allowEqualTimestamps: true });
// @ts-expect-error Track admission options are read-only.
trackOptions.allowEqualTimestamps = false;
playbackMap.playbackPaint = { headRadius: 4, trailWidth: undefined };
playbackMap.playbackPaint = undefined;
playbackMap.addEventListener('lr-map-playback-ended', event => {
  const detail: LyraMapPlaybackProgressDetail = event.detail;
  const time: number = detail.time;
  const index: number = detail.index;
  void [time, index];
  // @ts-expect-error The ended event reports a read-only observation index.
  event.detail.index = 0;
});

declare const histogram: LyraHistogram;
histogram.binEdges = [0, 20, 60, 100] as const;
histogram.binEdges = null;
histogram.categoryColors = [['Morning', 'steelblue'], ['Afternoon', 'darkorange']] as const;
// @ts-expect-error Bin edges must be numbers.
histogram.binEdges = ['0', '20'];
// @ts-expect-error Each category must be paired with a color string.
histogram.categoryColors = [['Morning', 1]];
