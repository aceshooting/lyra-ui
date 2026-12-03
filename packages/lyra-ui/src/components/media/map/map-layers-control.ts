import { html, nothing, render, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { isPlainDataRecord, readOwnDataValue, readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraMapControlPosition } from './map-control-options.js';

/** An application-defined choice in a layer control. IDs are local to the choice group. */
export interface LyraMapLayerChoice {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
}

/** An independently switchable overlay, with an optional secondary selection. */
export interface LyraMapLayerOverlay extends LyraMapLayerChoice {
  readonly visible: boolean;
  readonly picker?: {
    readonly label: string;
    readonly value?: string | undefined;
    readonly choices: readonly LyraMapLayerChoice[];
  } | undefined;
}

export interface LyraMapLayerGroup {
  readonly id: string;
  readonly label: string;
  readonly overlays: readonly LyraMapLayerOverlay[];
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
  | { readonly kind: 'picker'; readonly id: string; readonly value: string };

interface Layers {
  readonly position: LyraMapControlPosition;
  readonly label: string;
  readonly basemapLabel: string;
  readonly basemap?: string;
  readonly basemaps: readonly LyraMapLayerChoice[];
  readonly groups: readonly LyraMapLayerGroup[];
  readonly disabled: boolean;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? normalizeLabel(value.slice(0, 512)) : undefined;
}

function readChoices<T extends { id: string }>(
  value: unknown, limit: number, project: (entry: Record<string, unknown>, id: string, label: string) => T | undefined,
  seen = new Set<string>(),
): readonly T[] {
  if (!Array.isArray(value)) return [];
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

function readChoice(entry: Record<string, unknown>, id: string, label: string): LyraMapLayerChoice {
  return { id, label, disabled: readOwnDataValue(entry, 'disabled') === true };
}

export function projectMapLayers(value: unknown, layersLabel: string, basemapLabel: string, disabled: boolean): Layers | undefined {
  if (!isPlainDataRecord(value)) return undefined;
  const position: unknown = readOwnDataValue(value, 'position');
  const basemaps = readChoices(readOwnDataValue(value, 'basemaps'), 24, readChoice);
  const overlays = new Set<string>();
  const groups = readChoices(readOwnDataValue(value, 'groups'), 16, (group, id, label) => {
    const entries = readChoices(readOwnDataValue(group, 'overlays'), 16, (entry, id, label): LyraMapLayerOverlay => {
      const picker = readOwnDataValue(entry, 'picker');
      const visible = readOwnDataValue(entry, 'visible') === true;
      const choice = readChoice(entry, id, label);
      if (!isPlainDataRecord(picker)) return { ...choice, visible };
      const pickerLabel = text(readOwnDataValue(picker, 'label'));
      const choices = readChoices(readOwnDataValue(picker, 'choices'), 16, readChoice);
      return {
        ...choice, visible,
        ...(pickerLabel && choices.length
          ? { picker: { label: pickerLabel, choices, ...selectedValue(picker, 'value') } }
          : {}),
      };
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

function closeDisclosure(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return;
  const details = event.currentTarget as HTMLDetailsElement;
  if (!details.open) return;
  event.preventDefault();
  event.stopPropagation();
  details.open = false;
  details.querySelector('summary')?.focus({ preventScroll: true });
}

/** Mounts Lit-owned native controls as a regular peer corner child. */
export class MapLayersControl {
  private root?: HTMLDivElement;
  private configuration?: Layers;

  constructor(private readonly host: HTMLElement, private readonly change: (detail: LyraMapLayerChangeDetail) => void) {}

  onAdd(): HTMLElement {
    const root = this.host.ownerDocument.createElement('div');
    root.className = 'maplibregl-ctrl map-layers-control';
    root.part.add('layers-control');
    this.root = root;
    this.render();
    return root;
  }

  onRemove(): void {
    this.root?.remove();
    this.root = undefined;
  }

  update(configuration: Layers): void {
    this.configuration = configuration;
    this.render();
  }

  private notify(detail: LyraMapLayerChangeDetail): void {
    if (!this.root?.isConnected || this.configuration?.disabled) return;
    this.change(Object.freeze(detail));
    this.render();
  }

  private radio(
    choice: LyraMapLayerChoice, value: string | undefined, name: string, change: () => void, disabled = false,
  ): TemplateResult {
    return html`<label class="map-layers-option">
      <input type="radio" name=${name} .checked=${live(value === choice.id)} ?disabled=${disabled || choice.disabled}
        @change=${(event: Event) => { if ((event.currentTarget as HTMLInputElement).checked) change(); }}>
      <span>${choice.label}</span>
    </label>`;
  }

  private overlay(entry: LyraMapLayerOverlay): TemplateResult {
    const picker = entry.picker;
    return html`<div>
      <label class="map-layers-option">
        <input type="checkbox" .checked=${live(entry.visible)} ?disabled=${entry.disabled}
          @change=${(event: Event) => this.notify({ kind: 'overlay', id: entry.id, visible: (event.currentTarget as HTMLInputElement).checked })}>
        <span>${entry.label}</span>
      </label>
      ${picker ? html`<details class="map-layers-picker" @keydown=${closeDisclosure}>
        <summary>${picker.label}</summary>
        <fieldset>
          <legend class="sr-only">${picker.label}</legend>
          ${repeat(picker.choices, choice => choice.id, choice => this.radio(choice, picker.value, 'picker:' + entry.id,
            () => this.notify({ kind: 'picker', id: entry.id, value: choice.id }), entry.disabled))}
        </fieldset>
      </details>` : nothing}
    </div>`;
  }

  private render(): void {
    const config = this.configuration;
    if (!this.root || !config) return;
    render(html`<details ?inert=${config.disabled} @keydown=${closeDisclosure}>
      <summary part="layers-trigger">${config.label}</summary>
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
