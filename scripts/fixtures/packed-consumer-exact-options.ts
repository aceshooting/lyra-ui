import { toast, type ConfirmOptions, type LyraToastOptions, type McpAppToolResultOptions } from '@aceshooting/lyra-ui';
import { LyraInput } from '@aceshooting/lyra-ui/components/lr-input.js';
import type { LyraMapControls, LyraMapRasterDataLayer, LyraMapVectorDataLayer } from '@aceshooting/lyra-ui/components/lr-map.js';
import { getLyraEventTarget } from '@aceshooting/lyra-ui/utilities/event-target.js';
import { createScopedRegistry } from '@aceshooting/lyra-ui/utilities/scoped-registry.js';
import type { LyraThemeBootstrapPluginOptions } from '@aceshooting/lyra-ui/vite/theme-bootstrap.js';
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
