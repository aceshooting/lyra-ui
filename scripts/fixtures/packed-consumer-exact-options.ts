import { styleMap, type StyleInfo } from '@aceshooting/lyra-ui/utilities/style-map.js';
import { adoptStyles } from '@aceshooting/lyra-ui/utilities/adopted-styles.js';
import { toast, type ConfirmOptions, type LyraImageEditorEditState, type LyraMapPlaybackTrackOptions, type LyraToastOptions, type McpAppToolResultOptions } from '@aceshooting/lyra-ui';
import type { LyraDateTimeInput } from '@aceshooting/lyra-ui/components/lr-date-time-input.js';
import type { LyraNumberInput } from '@aceshooting/lyra-ui/components/lr-number-input.js';
import { LyraInput } from '@aceshooting/lyra-ui/components/lr-input.js';
import type { LyraHistogram } from '@aceshooting/lyra-ui/components/lr-histogram.js';
import type { LyraImageEditor } from '@aceshooting/lyra-ui/components/lr-image-editor.js';
import type {
  LyraMap, LyraMapControls, LyraMapLineOptions, LyraMapPlaybackProgressDetail, LyraMapRasterDataLayer, LyraMapVectorDataLayer,
} from '@aceshooting/lyra-ui/components/lr-map.js';
import { getLyraEventTarget } from '@aceshooting/lyra-ui/utilities/event-target.js';
import { createScopedRegistry } from '@aceshooting/lyra-ui/utilities/scoped-registry.js';
import { lyraThemeBootstrapIntegrity, lyraThemeBootstrapPlugin, type LyraThemeBootstrapPluginOptions } from '@aceshooting/lyra-ui/vite/theme-bootstrap.js';
import { defineConfig, type Plugin } from 'vite';
import type { RegisteredAnimationSpec, LyraStyle } from '@aceshooting/lyra-ui';
import { createAgentStreamState, createProviderSnapshotBudget, type ProviderSnapshotLimits } from '@aceshooting/lyra-ui/ai';
import type { LyraExportButton } from '@aceshooting/lyra-ui/components/lr-export-button.js';
import type { LyraFlagFidelity, LyraFlagUrlResolver } from '@aceshooting/lyra-ui/components/lr-flag.js';
import { lyraStyleAttributes, selectLyraStyle, setLyraStyle, type LyraStyleCookieStorage, type LyraStyleStorageAdapter } from '@aceshooting/lyra-ui/theme.js';
import type { LyraTreeItem } from '@aceshooting/lyra-ui/components/lr-tree-item.js';
import type { LyraTextarea } from '@aceshooting/lyra-ui/components/lr-textarea.js';
import type { LyraCodeEditor } from '@aceshooting/lyra-ui/components/lr-code-editor.js';
import type { MaplibreModule } from '@aceshooting/lyra-ui/components/media/map/map-loader.js';
import { formatNumber, formatScaledUnit, type LyraFormatNumberOptions, type LyraScaledUnitOptions } from '@aceshooting/lyra-ui/utilities/format.js';
import type { LyraFormatNumberOptions as UtilityFormatNumberOptions } from '@aceshooting/lyra-ui/utilities';
import { layeredLayout } from '@aceshooting/lyra-ui/utilities/layered-layout.js';
import { virtualAnchorFromRect } from '@aceshooting/lyra-ui/utilities/positioner.js';

import type { LyraBoxPlot } from '@aceshooting/lyra-ui/components/lr-box-plot.js';
import type { LyraChart, LyraChartZoomAxis, LyraChartZoomLimits } from '@aceshooting/lyra-ui/components/lr-chart.js';
import type { LyraChartZoomAxis as RootZoomAxis, LyraChartZoomLimits as RootZoomLimits } from '@aceshooting/lyra-ui';
import type { LyraLiteChart } from '@aceshooting/lyra-ui/components/lr-lite-chart.js';
import type { LyraToolSelectDialog } from '@aceshooting/lyra-ui/components/lr-tool-select-dialog.js';
import type { LyraPromptInput } from '@aceshooting/lyra-ui/components/lr-prompt-input.js';
import type { LyraTable } from '@aceshooting/lyra-ui/components/lr-table.js';
import type { LyraCard } from '@aceshooting/lyra-ui/components/lr-card.js';
import type { LyraPollStatus } from '@aceshooting/lyra-ui/components/lr-poll-status.js';
import type { LyraCountryPicker } from '@aceshooting/lyra-ui/components/lr-country-picker.js';
import type { LyraCurrencyPicker } from '@aceshooting/lyra-ui/components/lr-currency-picker.js';
import type { LyraTimeZonePicker } from '@aceshooting/lyra-ui/components/lr-time-zone-picker.js';
import type { LyraUnitPicker } from '@aceshooting/lyra-ui/components/lr-unit-picker.js';
import type { LyraColorPicker } from '@aceshooting/lyra-ui/components/lr-color-picker.js';
import type { LyraStylePanel } from '@aceshooting/lyra-ui/components/lr-style-panel.js';
import type { LyraSlider } from '@aceshooting/lyra-ui/components/lr-slider.js';
import type { LyraSwatchPicker } from '@aceshooting/lyra-ui/components/lr-swatch-picker.js';
import type { LyraPopover } from '@aceshooting/lyra-ui/components/lr-popover.js';
import type { LyraTooltip } from '@aceshooting/lyra-ui/components/lr-tooltip.js';
import type { LyraPopup } from '@aceshooting/lyra-ui/components/lr-popup.js';
import type { LyraContextMenu } from '@aceshooting/lyra-ui/components/lr-context-menu.js';
import type { LyraSegmented } from '@aceshooting/lyra-ui/components/lr-segmented.js';
import type { LyraStepper } from '@aceshooting/lyra-ui/components/lr-stepper.js';
import type { LyraVirtualList } from '@aceshooting/lyra-ui/components/lr-virtual-list.js';
import type { LyraNodePalette } from '@aceshooting/lyra-ui/components/lr-node-palette.js';
import type { LyraCommitCard } from '@aceshooting/lyra-ui/components/lr-commit-card.js';
import type { LyraVoicePicker } from '@aceshooting/lyra-ui/components/lr-voice-picker.js';
import type { LyraSparkline } from '@aceshooting/lyra-ui/components/lr-sparkline.js';
import type { LyraAvPlayer } from '@aceshooting/lyra-ui/components/lr-av-player.js';
import type { LyraMediaCard } from '@aceshooting/lyra-ui/components/lr-media-card.js';
import type { LyraAvatar } from '@aceshooting/lyra-ui/components/lr-avatar.js';
import type { LyraFileInput } from '@aceshooting/lyra-ui/components/lr-file-input.js';
import type { LyraDocumentPreview } from '@aceshooting/lyra-ui/components/lr-document-preview.js';
import type { LyraDialog } from '@aceshooting/lyra-ui/components/lr-dialog.js';
import type { LyraDrawer } from '@aceshooting/lyra-ui/components/lr-drawer.js';
import type { LyraThreadList, ThreadRowDragDetail } from '@aceshooting/lyra-ui/components/lr-thread-list.js';
import type { ThreadRowDragDetail as RootThreadRowDragDetail } from '@aceshooting/lyra-ui';
import { chooseFiles, chooseRadio, createLyraEvent, runLyraThemeBootstrap, setChecked, typeIntoControl, type RunLyraThemeBootstrapOptions } from '@aceshooting/lyra-ui/testing';
import type { LyraRadioGroup } from '@aceshooting/lyra-ui/components/lr-radio-group.js';
import type { LyraCheckbox } from '@aceshooting/lyra-ui/components/lr-checkbox.js';


declare const icon: LyraToastOptions['icon'];
toast({ message: 'Saved', icon, duration: undefined });
createScopedRegistry({}, { document: undefined });
export const dialog: ConfirmOptions = { title: 'Continue?', confirmLabel: undefined };
export const controls: LyraMapControls = {
  layers: { position: undefined, label: undefined, basemapLabel: undefined, basemap: 'light', basemaps: [{ id: 'light', label: 'Light' }],
    groups: [{ id: 'overlay', label: 'Overlay', overlays: [{ id: 'roads', label: 'Roads', visible: true }] }] },
  attribution: { customAttribution: undefined },
  geolocate: { positionOptions: { timeout: undefined } },
};
export const layer: LyraMapRasterDataLayer = {
  kind: 'raster',
  sourceId: 'tiles',
  source: { tiles: ['https://example.org/{z}/{x}/{y}'], attribution: undefined, tileSize: undefined },
};
const cookie: LyraStyleCookieStorage = { type: 'cookie', sameSite: 'Lax', secure: true };
export const plugin: LyraThemeBootstrapPluginOptions = {
  integrity: true, storageKey: undefined, inline: undefined, storage: cookie, optionalSheets: ['look', 'density'],
  before: new URL('./before.js', import.meta.url), after: './after.js',
};
export const scriptHashes: string[] = [lyraThemeBootstrapIntegrity('void 0'), lyraThemeBootstrapPlugin(plugin).api.scriptIntegrity()];
export const vitePlugin: Plugin = lyraThemeBootstrapPlugin(plugin);
export const viteConfig = defineConfig({ plugins: [vitePlugin, lyraThemeBootstrapPlugin({ inline: true })] });

export function applyStoredProfile(storage: LyraStyleStorageAdapter): Promise<Readonly<LyraStyle>> {
  setLyraStyle({ mode: 'dark' }, { storage, storageKey: 'appearance' });
  return selectLyraStyle({ surface: 'glass' });
}

export async function fillForm(input: LyraInput, textarea: LyraTextarea, number: LyraNumberInput, group: LyraRadioGroup, checkbox: LyraCheckbox): Promise<void> {
  await typeIntoControl(input, 'Ada');
  await typeIntoControl(textarea, 'Review');
  await typeIntoControl(number, '12');
  await chooseRadio(group, 'email');
  await setChecked(checkbox, true);
}

export function selectUpload(input: LyraFileInput, files: readonly File[]): Promise<void> {
  return chooseFiles(input, files);
}

export function vetoTextCommit(input: LyraInput, number: LyraNumberInput): void {
  input.addEventListener('lr-change-request', event => {
    const proposed: string = event.detail.value;
    const previous: string = event.detail.previousValue;
    if (proposed === '' && previous !== '') event.preventDefault();
  });
  number.addEventListener('lr-change-request', event => {
    const proposed: string = event.detail.value;
    const previous: string = event.detail.previousValue;
    if (Number(proposed) < Number(previous)) event.preventDefault();
  });
}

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
playbackMap.coordinateMenu = true;
playbackMap.addEventListener('lr-map-coordinate-copy', ({ detail }) => {
  const success: boolean = detail.success;
  const text: string = detail.text;
  const point: readonly [number, number] = detail.lngLat;
  void [success, text, point];
});
playbackMap.hoverReadoutFormatter = ({ lngLat, hit }) => hit?.source ?? lngLat.join(', ');
playbackMap.addEventListener('lr-map-anchor-disconnect', ({ detail }) => {
  const reason: 'map-removed' | 'disconnect' = detail.reason;
  const anchor: HTMLElement = detail.anchor;
  void [reason, anchor];
});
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

declare const dateTime: LyraDateTimeInput;
dateTime.timeZone = 'Europe/Paris';
dateTime.step = 'any';
dateTime.addEventListener('lr-change', event => {
  const values: string[] = [event.detail.previousValue, event.detail.value];
  void values;
});

declare const histogram: LyraHistogram;
histogram.binEdges = [0, 20, 60, 100] as const;
histogram.binEdges = null;
histogram.categoryColors = [['Morning', 'steelblue'], ['Afternoon', 'darkorange']] as const;
// @ts-expect-error Bin edges must be numbers.
histogram.binEdges = ['0', '20'];
// @ts-expect-error Each category must be paired with a color string.
histogram.categoryColors = [['Morning', 1]];

declare const boxPlot: LyraBoxPlot;
declare const chart: LyraChart;
const zoomAxis: RootZoomAxis = 'xy' satisfies LyraChartZoomAxis;
const zoomLimits: RootZoomLimits = { x: { min: 'original' }, y: { min: 0, max: 100 } } satisfies LyraChartZoomLimits;
chart.zoomAxis = zoomAxis;
chart.zoomLimits = zoomLimits;
declare const liteChart: LyraLiteChart;
declare const tools: LyraToolSelectDialog;
declare const prompt: LyraPromptInput;
declare const table: LyraTable;
declare const card: LyraCard;
declare const poll: LyraPollStatus;

boxPlot.hiddenDatasets = undefined;
chart.datasetKeys = undefined;
chart.datasets = [
  { type: 'band', label: 'Range', lower: [2, 4], upper: [4, 8], bandOpacity: 0.4 },
  { type: 'line', label: 'Signal', dash: [4, 2], points: [{ x: 1000, y: 1 }] },
];
liteChart.timeComparison = {
  series: { signal: { dash: [4, 2], tolerance: 500 } },
  bands: [{ lower: 'low', upper: 'high', label: 'Range' }],
  format: (time, rows) => rows.map(row => `${time}: ${row.label} ${row.value ?? ''}`).join(', '),
};
liteChart.barX = () => 10;
liteChart.barX = undefined;
tools.searchPlaceholder = undefined;
prompt.minLength = undefined;
table.rowKey = undefined;
card.href = undefined;
poll.nextInMs = undefined;
// @ts-expect-error The bar placement callback must still return a number.
liteChart.barX = () => undefined;

declare const countryPicker: LyraCountryPicker;
declare const currencyPicker: LyraCurrencyPicker;
declare const timeZonePicker: LyraTimeZonePicker;
declare const unitPicker: LyraUnitPicker;
const optionalRow = { label: undefined, group: undefined, disabled: undefined };
countryPicker.countries = [{ code: 'US', ...optionalRow }];
currencyPicker.currencies = [{ code: 'USD', ...optionalRow, symbol: undefined }];
timeZonePicker.timeZones = [{ code: 'UTC', ...optionalRow }];
unitPicker.units = [{ code: 'meter', ...optionalRow, symbol: undefined }];
currencyPicker.currencies = null;
export const readCurrencyCatalog: NonNullable<LyraCurrencyPicker['currencies']> | undefined = currencyPicker.currencies;
// @ts-expect-error A catalog row still requires a code.
countryPicker.countries = [{ ...optionalRow }];

declare const colorPicker: LyraColorPicker;
declare const slider: LyraSlider;
declare const swatchPicker: LyraSwatchPicker;
colorPicker.swatches = [{ color: 'red', label: undefined, disabled: undefined }];
slider.marks = [{ value: 1, label: undefined }];
swatchPicker.items = [{ value: 'red', color: 'red', label: 'Red', gemstone: undefined, disabled: undefined }];
// @ts-expect-error Swatch picker rows require an accessible name.
swatchPicker.items = [{ value: 'red', color: 'red', label: undefined }];

declare const popover: LyraPopover;
declare const tooltip: LyraTooltip;
declare const popup: LyraPopup;
declare const contextMenu: LyraContextMenu;
declare const focusRef: HTMLElement | null;
const optionalRect = { x: 10, y: 20, width: undefined, height: undefined, contextElement: undefined };
void popover.showAt(optionalRect);
void tooltip.showAt(optionalRect, { returnFocusTo: focusRef });
declare const chooserDialog: LyraDialog;
declare const drawer: LyraDrawer;
const resolveFocusRef = () => focusRef ?? undefined;
chooserDialog.returnFocusTo = resolveFocusRef;
drawer.returnFocusTo = resolveFocusRef;
popover.returnFocusTo = resolveFocusRef;
tooltip.returnFocusTo = resolveFocusRef;
void chooserDialog.show({ returnFocusTo: resolveFocusRef });
void drawer.show({ returnFocusTo: resolveFocusRef });
void popover.showAt(optionalRect, { returnFocusTo: resolveFocusRef });
void tooltip.showAt(optionalRect, { returnFocusTo: resolveFocusRef });
// @ts-expect-error A resolver must return an HTML element or a nullish value.
chooserDialog.returnFocusTo = () => false;
popup.virtualAnchor = optionalRect;
contextMenu.showAt(optionalRect);
// @ts-expect-error Virtual coordinates still require their numeric y position.
void popover.showAt({ x: 10, width: undefined });

declare const segmented: LyraSegmented;
declare const stepper: LyraStepper;
declare const virtualList: LyraVirtualList;
declare const nodePalette: LyraNodePalette;
segmented.items = [{ value: 'text', label: 'Text', disabled: undefined }];
stepper.steps = [{ stepId: 'text', label: 'Text', state: 'current', disabled: undefined, title: undefined }];
virtualList.groups = [{ key: 'text', startIndex: 0, label: undefined }];
virtualList.keyFunction = undefined;
nodePalette.items = [{ type: 'text', label: 'Text', description: undefined, category: undefined, keywords: undefined, disabled: undefined }];
// @ts-expect-error Palette rows retain a string-array keyword type.
nodePalette.items = [{ type: 'text', label: 'Text', keywords: 1 }];

declare const threadList: LyraThreadList;
declare const transfer: DataTransfer;
threadList.rowsDraggable = true;
const dragDetail: RootThreadRowDragDetail = { conversationId: 'draft', dataTransfer: transfer };
const dragEvent: CustomEvent<ThreadRowDragDetail> =
  createLyraEvent('lr-thread-list', 'lr-thread-drag-start', dragDetail);
threadList.dispatchEvent(dragEvent);
document.addEventListener('lr-thread-drag-end', (event) => {
  const threadId: string = event.detail.conversationId;
  const nativeTransfer: DataTransfer = event.detail.dataTransfer;
  void [threadId, nativeTransfer];
});
// @ts-expect-error A thread drag test event requires the native transfer.
createLyraEvent('lr-thread-list', 'lr-thread-drag-end', { conversationId: 'draft' });

declare const commitCard: LyraCommitCard;
declare const voicePicker: LyraVoicePicker;
declare const sparkline: LyraSparkline;
declare const avPlayer: LyraAvPlayer;
declare const mediaCard: LyraMediaCard;
declare const avatar: LyraAvatar;
declare const fileInput: LyraFileInput;
declare const documentPreview: LyraDocumentPreview;

// @ts-expect-error Removing message can expose null.
commitCard.message.trim();
// @ts-expect-error Removing label can expose null.
voicePicker.label.trim();
// @ts-expect-error Removing hint can expose null.
voicePicker.hint.trim();
// @ts-expect-error Removing error-text can expose null.
voicePicker.errorText.trim();
// @ts-expect-error Removing data can expose null.
sparkline.data.trim();
// @ts-expect-error Removing mime-type can expose null.
avPlayer.mimeType.trim();
// @ts-expect-error Removing mime-type can expose null.
mediaCard.mimeType.trim();
// @ts-expect-error Removing label can expose null.
avatar.label.trim();
const fileLabel: string | null | undefined = fileInput.label;
// @ts-expect-error The file label can be null after its attribute is removed.
const nullableFileLabel: string | undefined = fileInput.label;
// @ts-expect-error Removing hint can expose null.
fileInput.hint.trim();
// @ts-expect-error Removing mime-type can expose null.
documentPreview.mimeType.trim();

void [fileLabel, nullableFileLabel];

export function applyMeterStyles(root: ShadowRoot, percent: number) {
  const values: StyleInfo = { inlineSize: `${percent}%`, opacity: 1, '--meter-fill': null };
  return { declarations: styleMap(values), adopted: adoptStyles(root, '.meter { display: block }') };
}

export const energyUnits: LyraScaledUnitOptions = { unit: 'Wh', minPrefix: 'k', maxPrefix: 'M', maximumFractionDigits: 2 };
export const energyLabel: string | undefined = formatScaledUnit('1200000', energyUnits);

const cents: UtilityFormatNumberOptions = { minorUnits: 2, style: 'currency', currency: 'EUR' } satisfies LyraFormatNumberOptions;
export const exactAmount: string = formatNumber(9007199254740993n, 'fr', cents);

export function appendLauncherAction(panel: LyraStylePanel, action: HTMLButtonElement): void {
  panel.layout = 'launcher';
  panel.withoutLanguage = true;
  action.slot = 'end';
  panel.append(action);
}
import { createLocaleLoader, type LyraLocaleLoaderOptions } from '@aceshooting/lyra-ui/locale-loader.js';
import { createLocaleLoader as selectedLoader, type LyraLocaleLoader } from '@aceshooting/lyra-ui/localization.js';
import type { LyraLocaleLoaderOptions as RootLoaderOptions, LyraChartBandPoint as RootBandPoint } from '@aceshooting/lyra-ui';
import type { LyraChartBandPoint, LyraChartSeries as NumericSeries } from '@aceshooting/lyra-ui/components/lr-chart.js';
import { createLyraThemeBootstrap, selectLyraStyleDefaults, type LyraStyleStartOptions } from '@aceshooting/lyra-ui/theme.js';

const catalogs = { fr: async () => ({}) };
const localeLoaderOptions: RootLoaderOptions = { aliases: { 'fr-FR': 'fr' } } satisfies LyraLocaleLoaderOptions;
export const localeLoaders: readonly LyraLocaleLoader[] = [createLocaleLoader(catalogs, localeLoaderOptions), selectedLoader(catalogs, {})];
const bands: readonly RootBandPoint[] = [{ x: 2, lower: 1, upper: 3 }, { x: 4, lower: null, upper: null }] satisfies readonly LyraChartBandPoint[];
export const observations: readonly NumericSeries[] = [
  { label: 'Interval', type: 'band', bandPoints: bands, legend: false, fitAxes: false },
  { label: 'Category bounds', type: 'band', lower: [2], upper: [4] },
  { label: 'Samples', points: [{ x: 10, y: 1 }] },
];
const profile = { storage: cookie, defaults: { surface: 'glass', surfaceOpacity: 0.4 } } satisfies LyraStyleStartOptions;
export const startupScript = createLyraThemeBootstrap(profile);

const firstPaintOptions: RunLyraThemeBootstrapOptions = {
  stored: { version: 2, mode: 'auto' },
  systemDark: undefined,
  readStorage: undefined,
  storageDenied: undefined,
  storageKey: undefined,
  restore: ['mode'],
};
export const paintAttributes: Record<string, string> = runLyraThemeBootstrap(firstPaintOptions);


import type {
  LyraCalendarMonthContent, LyraCalendarMonthContext, LyraMapLayerIcon, LyraMapLayerPicker, LyraMapLayerStandalonePicker,
} from '@aceshooting/lyra-ui';
import type * as Calendar from '@aceshooting/lyra-ui/components/lr-calendar.js';
import type * as MapEntry from '@aceshooting/lyra-ui/components/lr-map.js';

export function renderMonth(calendar: Calendar.LyraCalendar): void {
  const render: LyraCalendarMonthContent = (_month: Date, context: Calendar.LyraCalendarMonthContext) => {
    const month: LyraCalendarMonthContext = context;
    return month.selected ? month.date : month.events.length;
  };
  calendar.monthContent = render satisfies Calendar.LyraCalendarMonthContent;
}

const mapLayerIcon: LyraMapLayerIcon = { path: 'M0 0L2 2', mode: 'stroke' } satisfies MapEntry.LyraMapLayerIcon;
const mapPicker: LyraMapLayerPicker = {
  multiple: true, values: ['roads'], choices: [{ id: 'roads', label: 'Roads', icon: mapLayerIcon }],
} satisfies MapEntry.LyraMapLayerPicker;
export const mapPickerEntry: LyraMapLayerStandalonePicker = {
  id: 'features', label: 'Features', toggle: false, picker: mapPicker,
} satisfies MapEntry.LyraMapLayerStandalonePicker;

export const restoredLook: Promise<Readonly<LyraStyle>> = selectLyraStyleDefaults(['look']);
export const comparisonBands: import('@aceshooting/lyra-ui/components/lr-lite-chart.js').LyraLiteChartTimeComparison = {
  series: { low: { boundOnly: true }, high: { boundOnly: true } },
  bands: [{ lower: 'low', upper: 'high', label: 'Interval', opacity: 0.3 }],
};
