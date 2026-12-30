import { html, noChange, nothing, render, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { activeElementIn } from '../../../internal/active-element.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isPlainDataRecord, readOwnDataValue, readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { isShadowRootNode } from '../../../internal/dom-guards.js';
import { getRootNodeOf } from '../../../internal/safe-dom-read.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { styleMap } from '../../../internal/style-map.js';
import type { LyraMapControlPosition } from './map-control-options.js';
import { projectIconPaint, type CanonicalIconPaint, type LyraMapPointIconLineCap,
  type LyraMapPointIconLineJoin, type LyraMapPointIconMode } from './map-descriptor-values.js';
import { mapLayersControlStyles } from './map-layers-control.styles.js';

/**
 * A decorative glyph beside a layer choice: the same SVG path record `point.icons` and legend
 * entries accept (a point icon record can be passed as is), validated by the same rules.
 */
export interface LyraMapLayerIcon {
  /** SVG path data only, at most 8192 characters. Markup, URLs and non-path commands are rejected. */
  readonly path: string;
  /** SVG [minX, minY, width, height]. Defaults to [0, 0, 24, 24]; dimensions must be positive. */
  readonly viewBox?: readonly [number, number, number, number] | undefined;
  /** Fill, stroke, or both in the choice `color` (or the text color). Defaults to fill. */
  readonly mode?: LyraMapPointIconMode | undefined;
  /** Stroke width in viewBox units, clamped to [0, 200]. Defaults to 2. */
  readonly strokeWidth?: number | undefined;
  readonly lineCap?: LyraMapPointIconLineCap | undefined;
  readonly lineJoin?: LyraMapPointIconLineJoin | undefined;
}

/** An application-defined choice in a layer control. IDs are local to the choice group. */
export interface LyraMapLayerChoice {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
  /** Optional decorative glyph shown before the label. */
  readonly icon?: LyraMapLayerIcon | undefined;
  /** Optional CSS color: paints `icon`, or a round swatch when no icon is given. */
  readonly color?: string | undefined;
}

/**
 * A secondary selection in its own disclosure. A single-choice picker (the default) shows radios
 * and its selected `value` in the summary; `multiple: true` shows checkboxes for the `values` set.
 */
export interface LyraMapLayerPicker {
  /** Summary and group name. Defaults to the owning entry's label. */
  readonly label?: string | undefined;
  /** Selected choice ID of a single-choice picker. */
  readonly value?: string | undefined;
  /** Use checkboxes and emit one change per toggled choice. */
  readonly multiple?: boolean | undefined;
  /** Selected choice IDs of a `multiple` picker. */
  readonly values?: readonly string[] | undefined;
  /** Disables the picker disclosure and its choices independently of the owning overlay. */
  readonly disabled?: boolean | undefined;
  readonly choices: readonly LyraMapLayerChoice[];
}

/** An independently switchable overlay, with an optional secondary selection. */
export interface LyraMapLayerOverlay extends LyraMapLayerChoice {
  readonly visible: boolean;
  /** Omitted or `true`: the entry renders its visibility checkbox. */
  readonly toggle?: true | undefined;
  readonly picker?: LyraMapLayerPicker | undefined;
}

/** A picker without a visibility checkbox, for a setting such as a region tier or color scale. */
export interface LyraMapLayerStandalonePicker extends LyraMapLayerChoice {
  readonly toggle: false;
  readonly visible?: undefined;
  readonly picker: LyraMapLayerPicker;
}

export interface LyraMapLayerGroup {
  readonly id: string;
  readonly label: string;
  readonly overlays: readonly (LyraMapLayerOverlay | LyraMapLayerStandalonePicker)[];
}

/** Controlled selection. The author supplies the current values and applies user changes. */
export interface LyraMapLayersControlOptions {
  readonly position?: LyraMapControlPosition | undefined;
  readonly label?: string | undefined;
  readonly basemapLabel?: string | undefined;
  readonly basemap?: string | undefined;
  readonly basemaps?: readonly LyraMapLayerChoice[] | undefined;
  readonly groups?: readonly LyraMapLayerGroup[] | undefined;
}

/** A user choice. Reassign controls.layers to reflect the accepted selection. */
export type LyraMapLayerChangeDetail =
  | { readonly kind: 'basemap'; readonly id: string }
  | { readonly kind: 'overlay'; readonly id: string; readonly visible: boolean }
  | {
    readonly kind: 'picker';
    readonly id: string;
    /** The chosen choice ID, or for a `multiple` picker the toggled one. */
    readonly value: string;
    /** `multiple` pickers only: whether `value` was checked or cleared. */
    readonly selected?: boolean;
    /** `multiple` pickers only: the requested selection after the toggle, in choice order. */
    readonly values?: readonly string[];
  };

interface Choice {
  readonly id: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly icon?: CanonicalIconPaint;
  readonly color?: string;
}

interface Picker {
  readonly label: string;
  readonly value?: string;
  readonly multiple: boolean;
  readonly values: readonly string[];
  readonly disabled: boolean;
  readonly choices: readonly Choice[];
}

interface Entry extends Choice {
  /** Present only for a standalone picker. */
  readonly toggle?: false;
  readonly visible: boolean;
  readonly picker?: Picker;
}

interface Group {
  readonly id: string;
  readonly label: string;
  readonly overlays: readonly Entry[];
}

interface Layers {
  readonly position: LyraMapControlPosition;
  readonly label: string;
  readonly basemapLabel: string;
  readonly basemap?: string;
  readonly basemaps: readonly Choice[];
  readonly groups: readonly Group[];
  readonly disabled: boolean;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? normalizeLabel(value.slice(0, 512)) : undefined;
}

function readChoices<T extends { id: string }>(
  value: unknown, limit: number, project: (entry: Record<string, unknown>, id: string, label: string) => T | undefined,
  seen = new Set<string>(),
): readonly T[] {
  if (!isRuntimeArray(value)) return [];
  const length = Math.min(readOwnArrayLength(value) ?? 0, limit);
  const items: T[] = [];
  for (let index = 0; index < length; index++) {
    const entry = readOwnDataValue(value, index);
    if (!isPlainDataRecord(entry)) continue;
    const id = text(readOwnDataValue(entry, 'id'));
    const label = text(readOwnDataValue(entry, 'label'));
    if (!id || !label || seen.has(id)) continue;
    const result = project(entry, id, label);
    if (result) {
      seen.add(id);
      items.push(result);
    }
  }
  return items;
}

function readChoice(entry: Record<string, unknown>, id: string, label: string): Choice {
  const rawIcon = readOwnDataValue(entry, 'icon');
  const icon = isPlainDataRecord(rawIcon) ? projectIconPaint(rawIcon) : undefined;
  const color = sanitizeCssColor(readOwnDataValue(entry, 'color'));
  return { id, label, disabled: readOwnDataValue(entry, 'disabled') === true, ...(icon ? { icon } : {}), ...(color ? { color } : {}) };
}

function readPicker(picker: Record<string, unknown>, fallbackLabel: string): Picker | undefined {
  const choices = readChoices(readOwnDataValue(picker, 'choices'), 16, readChoice);
  if (!choices.length) return undefined;
  const multiple = readOwnDataValue(picker, 'multiple') === true;
  const known = new Set(choices.map(choice => choice.id));
  const raw = readOwnDataValue(picker, 'values');
  const selected = new Set<string>();
  if (multiple && isRuntimeArray(raw)) {
    const length = Math.min(readOwnArrayLength(raw) ?? 0, 64);
    for (let index = 0; index < length; index++) {
      const value = text(readOwnDataValue(raw, index));
      if (value && known.has(value)) selected.add(value);
    }
  }
  return {
    label: text(readOwnDataValue(picker, 'label')) || fallbackLabel,
    ...(multiple ? {} : selectedValue(picker, 'value')),
    multiple,
    values: choices.filter(choice => selected.has(choice.id)).map(choice => choice.id),
    disabled: readOwnDataValue(picker, 'disabled') === true,
    choices,
  };
}

export function projectMapLayers(value: unknown, layersLabel: string, basemapLabel: string, disabled: boolean): Layers | undefined {
  if (!isPlainDataRecord(value)) return undefined;
  const position: unknown = readOwnDataValue(value, 'position');
  const basemaps = readChoices(readOwnDataValue(value, 'basemaps'), 24, readChoice);
  const overlays = new Set<string>();
  const groups = readChoices(readOwnDataValue(value, 'groups'), 16, (group, id, label) => {
    const entries = readChoices(readOwnDataValue(group, 'overlays'), 16, (entry, id, label): Entry | undefined => {
      const rawPicker = readOwnDataValue(entry, 'picker');
      const picker = isPlainDataRecord(rawPicker) ? readPicker(rawPicker, label) : undefined;
      // A standalone picker has nothing to show without its choices.
      const toggle = readOwnDataValue(entry, 'toggle') !== false;
      if (!toggle && !picker) return undefined;
      const visible = toggle && readOwnDataValue(entry, 'visible') === true;
      const choice = readChoice(entry, id, label);
      return { ...choice, ...(toggle ? {} : { toggle: false as const }), visible, ...(picker ? { picker } : {}) };
    }, overlays);
    return entries.length ? { id, label, overlays: entries } : undefined;
  });
  if (!basemaps.length && !groups.length) return undefined;
  return {
    position: position === 'top-left' || position === 'top-right' || position === 'bottom-left' ? position : 'bottom-right',
    label: text(readOwnDataValue(value, 'label')) ?? layersLabel,
    basemapLabel: text(readOwnDataValue(value, 'basemapLabel')) ?? basemapLabel,
    ...selectedValue(value, 'basemap'), basemaps, groups, disabled,
  };
}

function selectedValue<K extends 'basemap' | 'value'>(entry: Record<string, unknown>, key: K): Partial<Record<K, string>> {
  const value = text(readOwnDataValue(entry, key));
  return value === undefined ? {} : { [key]: value } as Record<K, string>;
}

/** Decorative glyph or color swatch before a choice label; the label carries the meaning. */
function choiceGlyph(choice: Choice): TemplateResult | typeof nothing {
  const icon = choice.icon;
  if (!icon && !choice.color) return nothing;
  const style = choice.color ? { color: choice.color } : {};
  if (!icon) return html`<span class="map-layers-swatch" aria-hidden="true" style=${styleMap(style)}></span>`;
  const [x, y, width, height] = icon.viewBox;
  return html`<svg class="map-layers-icon" aria-hidden="true" focusable="false" style=${styleMap(style)}
    viewBox=${`${x} ${y} ${width} ${height}`}><path d=${icon.path}
      fill=${icon.mode === 'stroke' ? 'none' : 'currentColor'}
      stroke=${icon.mode === 'fill' ? 'none' : 'currentColor'}
      stroke-width=${icon.strokeWidth} stroke-linecap=${icon.lineCap} stroke-linejoin=${icon.lineJoin}></path></svg>`;
}

/** Mounts Lit-owned native controls as a regular peer corner child. */
export class MapLayersControl {
  private root?: HTMLDivElement;
  private configuration?: Layers;
  private outsidePress?: AbortController;
  private overlayHandle?: OverlayHandle;

  constructor(private readonly host: HTMLElement, private readonly change: (detail: LyraMapLayerChangeDetail) => void) {}

  onAdd(): HTMLElement {
    if (this.host.shadowRoot) adoptStyles(this.host.shadowRoot, mapLayersControlStyles.cssText);
    const root = this.host.ownerDocument.createElement('div');
    root.className = 'maplibregl-ctrl map-layers-control';
    root.part.add('layers-control');
    this.root = root;
    this.render();
    return root;
  }

  onRemove(): void {
    this.syncOverlay(false);
    this.root?.remove();
    this.root = undefined;
  }

  update(configuration: Layers): void {
    this.configuration = configuration;
    this.render();
  }

  /** Moving the open panel can change which closed shadow roots see an outside press. */
  resumeAfterMove(): void {
    if (this.details()?.open) this.syncOverlay(true);
  }

  private details(): HTMLDetailsElement | null {
    return this.root?.querySelector<HTMLDetailsElement>(':scope > details') ?? null;
  }

  /** A press outside the open control closes it without moving focus, like a dropdown menu. */
  private closeOnOutsidePress(event: Event): void {
    const root = this.root;
    const details = this.details();
    if (!root || !details?.open) { this.syncOverlay(false); return; }
    if (this.overlayHandle && !this.overlayHandle.isTopmost()) return;
    if (!event.composedPath().includes(root)) {
      details.open = false;
      this.syncOverlay(false);
    }
  }

  private watchOutsidePress(doc: Document, details: HTMLDetailsElement): void {
    this.outsidePress?.abort();
    const controller = this.outsidePress = new (doc.defaultView?.AbortController ?? AbortController)();
    const pending = new WeakSet<Event>();
    const watch = (tree: EventTarget, innerHost?: Element): void => {
      tree.addEventListener('pointerdown', event => {
        // Only the inner root can tell a choice from a sibling behind its closed host.
        if (innerHost && event.composedPath()[0] === innerHost) { pending.add(event); return; }
        pending.delete(event);
        this.closeOnOutsidePress(event);
      }, { capture: true, signal: controller.signal });
      // A press on the host's own padding never enters the inner root.
      innerHost?.addEventListener('pointerdown', event => {
        if (pending.delete(event)) this.closeOnOutsidePress(event);
      }, { signal: controller.signal });
    };
    let innerHost: Element | undefined;
    let tree = getRootNodeOf(details);
    while (isShadowRootNode(tree)) {
      if (tree.mode === 'closed') {
        watch(tree, innerHost);
        innerHost = tree.host;
      }
      tree = getRootNodeOf(tree.host);
    }
    watch(doc, innerHost);
  }

  private handleEscape(): void {
    const details = this.details();
    if (!details?.open) { this.syncOverlay(false); return; }
    const active = activeElementIn(this.host.shadowRoot);
    const innerPicker = active?.closest<HTMLDetailsElement>('details.map-layers-picker[open]');
    if (innerPicker && details.contains(innerPicker)) {
      innerPicker.open = false;
      innerPicker.querySelector('summary')?.focus({ preventScroll: true });
      return;
    }
    const focusInside = composedContains(details, active);
    details.open = false;
    this.syncOverlay(false);
    if (focusInside) details.querySelector('summary')?.focus({ preventScroll: true });
  }

  /** Registers synchronously before a queued `toggle` event if `details.open = true` precedes Escape. */
  private readonly onDetailsKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || shouldIgnoreNavigationKey(event)) return;
    const details = this.details();
    if (details?.open && !this.overlayHandle) this.syncOverlay(true);
  };

  private syncOverlay(open: boolean): void {
    const details = open ? this.details() : null;
    const doc = details ? this.root?.ownerDocument : undefined;
    if (doc && details) {
      if (!this.overlayHandle) {
        this.overlayHandle = activateNonmodalOverlay({
          host: this.host,
          panel: () => this.details(),
          onEscape: () => this.handleEscape(),
          restoreFocusTo: null,
        });
      }
      this.watchOutsidePress(doc, details);
      return;
    }
    const handle = this.overlayHandle;
    this.overlayHandle = undefined;
    handle?.deactivate({ restoreFocus: false });
    this.outsidePress?.abort();
    this.outsidePress = undefined;
  }

  private notify(detail: LyraMapLayerChangeDetail): void {
    if (!this.root?.isConnected || this.configuration?.disabled) return;
    this.change(Object.freeze(detail));
    this.render();
  }

  private radio(
    choice: Choice, value: string | undefined, name: string, change: () => void, disabled = false,
  ): TemplateResult {
    return html`<label class="map-layers-option">
      <input type="radio" name=${name} .checked=${liveBooleanProperty(value === choice.id)} ?disabled=${disabled || choice.disabled}
        @change=${(event: Event) => { if ((event.currentTarget as HTMLInputElement).checked) change(); }}>
      ${choiceGlyph(choice)}<span>${choice.label}</span>
    </label>`;
  }

  private checkbox(choice: Choice, checked: boolean, change: (checked: boolean) => void, disabled = false): TemplateResult {
    return html`<label class="map-layers-option">
      <input type="checkbox" .checked=${liveBooleanProperty(checked)} ?disabled=${disabled || choice.disabled}
        @change=${(event: Event) => change((event.currentTarget as HTMLInputElement).checked)}>
      ${choiceGlyph(choice)}<span>${choice.label}</span>
    </label>`;
  }

  private picker(entry: Entry, picker: Picker): TemplateResult {
    const disabled = entry.disabled || picker.disabled;
    const current = picker.multiple ? undefined : picker.choices.find(choice => choice.id === picker.value);
    const toggle = (choice: Choice, selected: boolean): void => {
      const values = picker.choices
        .filter(item => item.id === choice.id ? selected : picker.values.includes(item.id))
        .map(item => item.id);
      this.notify({ kind: 'picker', id: entry.id, value: choice.id, selected, values: Object.freeze(values) });
    };
    return html`<details class="map-layers-picker" ?data-standalone=${entry.toggle === false}
      ?data-disabled=${disabled} .open=${disabled ? live(false) : noChange}>
      <summary aria-disabled=${disabled ? 'true' : 'false'} tabindex=${disabled ? '-1' : '0'}
        @click=${(event: MouseEvent) => { if (disabled) event.preventDefault(); }}><span>${picker.label}</span>${current
        ? html`<span class="map-layers-picker-value">${current.label}</span>` : nothing}</summary>
      <fieldset>
        <legend class="sr-only">${picker.label}</legend>
        ${picker.multiple
          ? repeat(picker.choices, choice => choice.id, choice =>
            this.checkbox(choice, picker.values.includes(choice.id), checked => toggle(choice, checked), disabled))
          : repeat(picker.choices, choice => choice.id, choice => this.radio(choice, picker.value, 'picker:' + entry.id,
            () => this.notify({ kind: 'picker', id: entry.id, value: choice.id }), disabled))}
      </fieldset>
    </details>`;
  }

  private overlay(entry: Entry): TemplateResult {
    return html`<div>
      ${entry.toggle === false ? nothing : this.checkbox(entry, entry.visible,
        visible => this.notify({ kind: 'overlay', id: entry.id, visible }))}
      ${entry.picker ? this.picker(entry, entry.picker) : nothing}
    </div>`;
  }

  private render(): void {
    const config = this.configuration;
    if (!this.root || !config) return;
    if (config.disabled) this.syncOverlay(false);
    // A control disabled while open closes, like a disabled picker, instead of leaving an inert
    // panel over the map.
    render(html`<details ?inert=${config.disabled} .open=${config.disabled ? live(false) : noChange} @keydown=${this.onDetailsKeyDown}
      @toggle=${(event: Event) => { if (event.target === event.currentTarget) this.syncOverlay((event.currentTarget as HTMLDetailsElement).open); }}>
      <summary part="layers-trigger" aria-label=${config.label}><span class="map-layers-trigger-icon" aria-hidden="true"></span><span class="map-layers-trigger-label">${config.label}</span></summary>
      <div part="layers-panel">
        ${config.basemaps.length ? html`<fieldset>
          <legend>${config.basemapLabel}</legend>
          ${repeat(config.basemaps, choice => choice.id, choice =>
            this.radio(choice, config.basemap, 'basemap', () => this.notify({ kind: 'basemap', id: choice.id })))}
        </fieldset>` : nothing}
        ${repeat(config.groups, group => group.id, group => html`<fieldset>
          <legend>${group.label}</legend>
          ${repeat(group.overlays, entry => entry.id, entry => this.overlay(entry))}
        </fieldset>`)}
      </div>
    </details>`, this.root);
  }
}
