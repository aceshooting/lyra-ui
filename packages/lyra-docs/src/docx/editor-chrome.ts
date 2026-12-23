import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import type { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { DOCX_LIMITS } from './commands.js';
import { ownDataRecord } from './own-data-record.js';
import { isAbortSignal } from './realm-brands.js';
import { isToolActivationKey, refused } from './editor-tools.js';
import { defaultFileActions, fileToolNames, renderToolIcon, toolIcons, type FileTool } from './editor-icons.js';
import { buttonTag, optionTag, selectTag } from './editor-tags.js';
import type { EditorDocumentPanels } from './editor-document-panels.js';
import type { EditorImages } from './editor-images.js';
import type { DocxRefusalCode, DocxResult, DocxSnapshot } from './types.js';

export type DocxEditorZoom = number | 'fit';
export type DocxToolbarPlacement = 'inline' | 'layout';
export type DocxToolbarLayout = 'auto' | 'single-row' | 'two-rows';
export type DocxToolbarDensity = 'default' | 'compact';
export type DocxDocumentToolsPlacement = 'separate' | 'first-row';

const zoomLevels = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export const toolbarPlacements: readonly DocxToolbarPlacement[] = ['inline', 'layout'];
export const toolbarLayouts: readonly DocxToolbarLayout[] = ['auto', 'single-row', 'two-rows'];
export const toolbarDensities: readonly DocxToolbarDensity[] = ['default', 'compact'];
export const documentToolsPlacements: readonly DocxDocumentToolsPlacement[] = ['separate', 'first-row'];

export function normalizeLiteral<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && allowed.includes(value as T) ? (value as T) : fallback;
}

export function literalConverter<T extends string>(allowed: readonly T[], fallback: T) {
  return {
    fromAttribute(value: string | null): T { return normalizeLiteral(value, allowed, fallback); },
    toAttribute(value: T): string { return normalizeLiteral(value, allowed, fallback); },
  };
}

/** `fit` or a factor from 0.25 to 4; anything else falls back to 100%. */
export function normalizeZoom(value: unknown): DocxEditorZoom {
  if (value === 'fit') return 'fit';
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0.25 && value <= 4 ? value : 1;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 1;
    const factor = Number(trimmed);
    return Number.isFinite(factor) && factor >= 0.25 && factor <= 4 ? factor : 1;
  }
  return 1;
}

export const zoomConverter = {
  fromAttribute(value: string | null): DocxEditorZoom { return normalizeZoom(value); },
  toAttribute(value: DocxEditorZoom): string { return String(normalizeZoom(value)); },
};

/** Normalized reflected attribute string for layout and zoom attributes, or null when not managed. */
export function normalizedReflectedAttribute(name: string, value: string): string | null {
  switch (name) {
    case 'zoom': return String(normalizeZoom(value));
    case 'toolbar-placement': return normalizeLiteral(value, toolbarPlacements, 'inline');
    case 'toolbar-layout': return normalizeLiteral(value, toolbarLayouts, 'auto');
    case 'density': return normalizeLiteral(value, toolbarDensities, 'default');
    case 'document-tools-placement': return normalizeLiteral(value, documentToolsPlacements, 'separate');
    default: return null;
  }
}

/** Validate `open()`, `openUrl()` and `newDocument()` options once as plain own data before side effects. */
export function validateOpenOptions(
  options: unknown,
  allowName: boolean,
): DocxResult<{ readonly signal?: AbortSignal; readonly name?: string }> {
  if (options === undefined) return { ok: true, value: {} };
  const checked = ownDataRecord(options);
  if (!checked || Object.keys(checked).some(key => key !== 'signal' && !(allowName && key === 'name'))) {
    return refused('invalid-option');
  }
  const rawSignal = checked['signal'];
  const rawName = allowName ? checked['name'] : undefined;
  if (rawSignal !== undefined && !isAbortSignal(rawSignal)) return refused('invalid-option');
  if (rawName !== undefined && typeof rawName !== 'string') return refused('invalid-option');
  return {
    ok: true,
    value: {
      ...(rawSignal !== undefined ? { signal: rawSignal } : {}),
      ...(rawName !== undefined ? { name: rawName } : {}),
    },
  };
}

/** Space-separated file-action tokens filtered to the canonical New, Open, Save order. */
export function requestedFileTools(fileActions: unknown): readonly FileTool[] {
  const raw = typeof fileActions === 'string' ? fileActions : '';
  const requested = raw === defaultFileActions ? null : raw.split(/\s+/u);
  return requested ? fileToolNames.filter(name => requested.includes(name)) : fileToolNames;
}

const maxInputBytes = DOCX_LIMITS.inputBytes;
const errorMessages: Partial<Record<DocxRefusalCode, string>> = {
  'resource-limit': 'docxEditorErrorTooLarge', 'external-resource': 'docxEditorErrorExternal', 'fetch-failed': 'docxEditorErrorFetch',
  'invalid-document': 'docxEditorErrorInvalid', 'invalid-mount': 'docxEditorErrorMount',
  'engine-unavailable': 'docxEditorErrorEngine', destroyed: 'docxEditorDisconnected',
};

type LocalizeFn = (key: string, fallback?: string, values?: Record<string, string | number>) => string;

/** Explain the refusals a real file commonly hits; other failures keep the general message. */
export function editorErrorMessage(
  code: DocxRefusalCode | null | undefined,
  effectiveLocale: string,
  localize: LocalizeFn,
): string {
  return localize((code && errorMessages[code]) || 'docxEditorError', undefined, {
    size: formatNumber(maxInputBytes / 1048576, effectiveLocale, { style: 'unit', unit: 'megabyte' }),
    elements: formatNumber(DOCX_LIMITS.xmlNodes, effectiveLocale),
  });
}

export function editorStatusText(
  snapshot: Readonly<DocxSnapshot> | null,
  openingFile: boolean,
  localError: DocxRefusalCode | null,
  wasDisconnected: boolean,
  localize: LocalizeFn,
): string {
  if (openingFile || snapshot?.status === 'opening') return localize('docxEditorOpening');
  if (snapshot?.activity === 'inserting-image') return localize('docxEditorInsertingImage');
  if (snapshot?.activity === 'replacing-image') return localize('docxEditorReplacingImage');
  if (snapshot?.activity === 'saving') return localize('docxEditorSaving');
  if (snapshot?.status === 'error' || localError) return localize('docxEditorError');
  if (snapshot?.status === 'destroyed') return localize('docxEditorDisconnected');
  if (snapshot?.dirty) return localize('docxEditorUnsaved');
  if (snapshot?.status === 'ready') return localize('docxEditorReady');
  if (wasDisconnected) return localize('docxEditorDisconnected');
  return localize('docxEditorIdle');
}

/** Dirty content worth confirming: an edited single page with no text, picture or table has nothing to lose. */
export function hasUnsavedDocumentContent(
  snapshot: Readonly<DocxSnapshot> | null,
  mount: HTMLElement | null,
): boolean {
  if (!snapshot?.dirty || snapshot.status === 'destroyed') return false;
  const pages = mount?.querySelectorAll('.docx-page');
  if (pages?.length !== 1) return true;
  const page = pages[0]!;
  return Boolean(page.textContent?.trim()) || page.querySelector('img, svg, table, .docx-drawing, .docx-table') !== null;
}

let zoomLabelsCache: { locale: string; labels: ReadonlyMap<number, string> } | null = null;
function zoomPercentLabel(level: number, locale: string): string {
  if (zoomLabelsCache?.locale !== locale) {
    zoomLabelsCache = {
      locale,
      labels: new Map(zoomLevels.map(value => [value, formatNumber(value, locale, { style: 'percent' })])),
    };
  }
  return zoomLabelsCache.labels.get(level) ?? formatNumber(level, locale, { style: 'percent' });
}

export function renderEditorZoom(options: {
  readonly strings: LyraElement['strings'];
  readonly effectiveLocale: string;
  readonly ready: boolean;
  readonly zoom: DocxEditorZoom;
  readonly localize: LocalizeFn;
  readonly onChange: (next: DocxEditorZoom) => void;
}): TemplateResult {
  const zoom = normalizeZoom(options.zoom);
  const levels = zoom === 'fit' || zoomLevels.includes(zoom as typeof zoomLevels[number])
    ? zoomLevels
    : [...zoomLevels, zoom].sort((a, b) => a - b);
  return staticHtml`<${selectTag} .strings=${options.strings} part="zoom" size="s" aria-label=${options.localize('docxEditorZoom')} ?disabled=${!options.ready}
    .value=${String(zoom)}
    @lr-change=${(event: CustomEvent<{ value: string | string[] }>) => {
      if (typeof event.detail.value === 'string') options.onChange(normalizeZoom(event.detail.value));
    }}>
    <${optionTag} value="fit">${options.localize('docxEditorZoomFit')}</${optionTag}>
    ${levels.map(level => staticHtml`<${optionTag} value=${String(level)}>${zoomPercentLabel(level, options.effectiveLocale)}</${optionTag}>`)}
  </${selectTag}>`;
}

export function renderFileActionGroup(options: {
  readonly fileTools: readonly FileTool[];
  readonly busy: boolean;
  readonly ready: boolean;
  readonly active: boolean;
  readonly localize: LocalizeFn;
  readonly onRequest: (action: 'new' | 'open') => void;
  readonly onSave: () => void;
}): TemplateResult | typeof nothing {
  if (!options.fileTools.length) return nothing;
  return html`<div part="file-actions">
    ${options.fileTools.includes('new') ? staticHtml`<${buttonTag} part="new-button" id="tool-new" aria-label=${options.localize(toolIcons.new.label)} size="s" appearance="quiet" ?disabled=${options.busy}
      @click=${() => options.onRequest('new')}>${renderToolIcon('new')}</${buttonTag}>` : nothing}
    ${options.fileTools.includes('open') ? staticHtml`<${buttonTag} part="open-button" id="tool-open" aria-label=${options.localize(toolIcons.open.label)} size="s" appearance="quiet" ?disabled=${options.busy}
      @click=${() => options.onRequest('open')}>${renderToolIcon('open')}</${buttonTag}>` : nothing}
    ${options.fileTools.includes('save') ? staticHtml`<${buttonTag} part="save-button" id="tool-save" aria-label=${options.localize(toolIcons.save.label)} size="s" appearance="quiet"
      ?disabled=${!options.ready || options.active}
      @click=${() => options.onSave()}>${renderToolIcon('save')}</${buttonTag}>` : nothing}
  </div>`;
}

export function renderDiscardConfirm(options: {
  readonly pendingAction: 'new' | 'open' | null;
  readonly localize: LocalizeFn;
  readonly onConfirm: () => void;
  readonly onKeep: () => void;
}): TemplateResult | typeof nothing {
  if (!options.pendingAction) return nothing;
  return staticHtml`
    <div part="confirm" role="group" aria-label=${options.localize('docxEditorDiscardQuestion')}>
      <span>${options.localize('docxEditorDiscardQuestion')}</span>
      <${buttonTag} part="discard-button" size="s" variant="danger" appearance="quiet"
        @click=${options.onConfirm}>${options.localize('docxEditorDiscard')}</${buttonTag}>
      <${buttonTag} part="keep-button" size="s" appearance="quiet"
        @click=${options.onKeep}>${options.localize('docxEditorKeep')}</${buttonTag}>
    </div>
  `;
}

export function renderNavigationBar(options: {
  readonly localize: LocalizeFn;
  readonly commandsDisabled: boolean;
  readonly canNavigate: boolean;
  readonly canReplaceImage: boolean;
  readonly panels: EditorDocumentPanels;
  readonly images: EditorImages;
  readonly onOpenCommands: () => void;
}): TemplateResult {
  const { localize, panels, images } = options;
  return staticHtml`<div part="navigation-tools" role="group" aria-label=${localize('docxEditorCommandNavigate')}>
    <${buttonTag} part="commands-button" id="tool-commands" size="s" appearance="quiet" aria-keyshortcuts="Control+K Meta+K"
      aria-label=${localize('docxEditorCommands')}
      ?disabled=${options.commandsDisabled}
      @pointerdown=${(event: PointerEvent) => { if (event.button === 0 && event.isPrimary) options.onOpenCommands(); }} @click=${() => options.onOpenCommands()}>${renderToolIcon('commands')}</${buttonTag}>
    ${(['outline', 'checks', 'review'] as const).map(panel => staticHtml`<${buttonTag} part=${`document-panel-toggle ${panel}-toggle`} size="s" appearance="quiet"
      id=${`tool-${panel}`} aria-label=${localize(toolIcons[panel].label)}
      .pressed=${panels.documentPanel === panel} ?disabled=${!options.canNavigate}
      @pointerdown=${(event: PointerEvent) => { if (event.button === 0 && event.isPrimary && panel === 'review') {
        // A press released elsewhere sends no click, so each press states its own outcome.
        panels.reviewOpenedByPointer = panels.documentPanel !== panel;
        if (panels.reviewOpenedByPointer) panels.showDocumentPanel(panel); } }}
      @click=${() => panels.toggleDocumentPanel(panel)}>${renderToolIcon(panel)}</${buttonTag}>`)}
    <${buttonTag} part="image-replace-trigger" id="tool-image-replace" size="s" appearance="quiet"
      ?disabled=${!options.canReplaceImage || images.replacing}
      @pointerdown=${() => images.prepareImageReplacement()} @focusin=${() => images.prepareImageReplacement()}
      @blur=${() => { if (!images.replacing) images.releaseImageReplacementIntent(); }}
      @keydown=${(event: KeyboardEvent) => { if (isToolActivationKey(event)) images.prepareImageReplacement(); }}
      aria-label=${localize('docxEditorReplaceImage')}
      @click=${() => images.chooseReplacementFile()}>${renderToolIcon('image-replace')}</${buttonTag}>
    <input part="image-replace-file" type="file" accept=".png,.jpg,.jpeg,.gif,image/png,image/jpeg,image/gif" tabindex="-1" aria-hidden="true"
      @change=${images.readReplacementFile} @cancel=${() => images.cancelImageReplacement()}>
    ${images.replacementPhase !== 'idle' ? html`<p part="image-replace-status">${images.replacementError ? images.replacementFeedback(images.replacementError) :
      localize(images.replacementPhase === 'reading' ? 'docxEditorReadingImage' : images.replacementPhase === 'replacing' ? 'docxEditorReplacingImage' : 'docxEditorImageReplaced')}</p>` : nothing}
  </div>`;
}
