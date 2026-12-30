import { html, nothing, type TemplateResult } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { styleMap } from '../../../internal/style-map.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { finiteAdd, finiteNumber } from '../../../internal/numbers.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import type { LyraVirtualListGroup } from './virtual-list-types.js';

/** Structural (not referential) equality for `groups` -- the shared collection-ownership
 *  boundary always clones every assignment into a fresh frozen array/objects (see
 *  `snapshotPublicCollection`), so a plain `!==` `hasChanged` treats a composing parent's
 *  fresh-but-content-identical re-render (a common, otherwise-harmless Lit rebinding pattern) as
 *  a real groups change, discarding every measured sticky/group-marker height for no reason.
 *  `LyraVirtualListGroup`'s shape is small and entirely primitive fields, so a shallow
 *  per-entry compare is cheap relative to the O(n) recompute + measurement-cache loss it avoids. */
export function virtualListGroupsChanged(
  value: unknown,
  oldValue: unknown
): boolean {
  if (value === oldValue) return false;
  if (value == null || oldValue == null) return true;
  // A non-array, a hole or a non-object entry has no fields to compare; treat it as a change and
  // let the normalizer ignore it, rather than throwing out of a property setter.
  if (!isRuntimeArray(value) || !isRuntimeArray(oldValue)) return true;
  try {
    if (value.length !== oldValue.length) return true;
    for (let index = 0; index < value.length; index += 1) {
      const a: unknown = value[index];
      const b: unknown = oldValue[index];
      if (a === b && (Object.hasOwn(value, index) === Object.hasOwn(oldValue, index))) continue;
      if (!isGroupRecord(a) || !isGroupRecord(b)) return true;
      if (a.key !== b.key || a.label !== b.label || a.startIndex !== b.startIndex) return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isGroupRecord(value: unknown): value is LyraVirtualListGroup {
  return typeof value === 'object' && value !== null;
}

/** Initial block-size estimate for a visible group marker, replaced by its live measurement. */
export const DEFAULT_GROUP_ESTIMATE_PX = 32;

/** Largest number of `groups` entries read from one assignment. This keeps an accidental huge
 *  collection from defeating virtualization. */
const MAX_VIRTUAL_LIST_GROUPS = 10_000;

const EMPTY_VIRTUAL_LIST_GROUPS: readonly LyraVirtualListGroup[] = Object.freeze([]);

export interface VirtualListGroupsHost extends HTMLElement {
  readonly renderStickyGroup?: (group: LyraVirtualListGroup) => unknown;
}

export interface VirtualListGroupsDeps {
  readonly hasExternalScroller: () => boolean;
  readonly isTransparentComposition: () => boolean;
  readonly formatLocaleNumber: (value: number) => string;
  readonly groupTopAt: (index: number) => number;
  readonly physicalRowOffset: (logical: number, anchor: number | null) => number;
  readonly onStickyHeightChanged: (height: number) => void;
  readonly onBeginResizeDelivery: () => void;
}

/**
 * Owns group normalization, marker height prefix sums, sticky header selection/push-off math,
 * and group/sticky template rendering for `<lr-virtual-list>`.
 */
export class VirtualListGroupsController {
  private readonly host: VirtualListGroupsHost;
  private readonly deps: VirtualListGroupsDeps;
  normalizedGroups: readonly LyraVirtualListGroup[] = EMPTY_VIRTUAL_LIST_GROUPS;
  readonly normalizedGroupByIndex = new Map<number, LyraVirtualListGroup>();
  /** Live block sizes for real group markers. Position-only anchors (`label: ''`) never enter it. */
  readonly measuredGroupHeights = new Map<number, number>();
  /** Cumulative marker heights in normalized-group order, used by sparse indexed sources. */
  private groupHeightPrefix: number[] = [0];
  groupPrefixDirty = true;
  /** What `normalizedGroups` was made from. */
  private rawGroups: unknown;
  readonly groupElements = new Map<number, HTMLElement>();
  private stickyElement?: HTMLElement;
  private observedSticky?: HTMLElement;

  constructor(host: VirtualListGroupsHost, deps: VirtualListGroupsDeps) {
    this.host = host;
    this.deps = deps;
  }

  get hasStickyLayer(): boolean {
    return Boolean(this.host.renderStickyGroup) && this.normalizedGroups.length > 0;
  }

  clearStickyObservation(): void {
    this.observedSticky = undefined;
  }

  /** Normalizes group definitions only when their inputs change. */
  recomputeGroups(rawGroups: unknown, itemCount: number): void {
    this.groupPrefixDirty = true;
    this.rawGroups = rawGroups;
    const normalized: LyraVirtualListGroup[] = [];
    const seen = new Set<number>();
    try {
      if (!Array.isArray(rawGroups)) throw new TypeError('groups must be an array');
      const length = getOwnDataDescriptor(rawGroups, 'length');
      if (
        length === MISSING_OWN_DATA_DESCRIPTOR ||
        length === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof length.value !== 'number' ||
        !Number.isSafeInteger(length.value) ||
        length.value < 0
      ) {
        throw new TypeError('groups must have a bounded length');
      }
      for (
        let position = 0;
        position < Math.min(length.value, MAX_VIRTUAL_LIST_GROUPS);
        position += 1
      ) {
        const entry = getOwnDataDescriptor(rawGroups, String(position));
        if (
          entry === MISSING_OWN_DATA_DESCRIPTOR ||
          entry === UNSAFE_OWN_DATA_DESCRIPTOR ||
          entry.value === null ||
          typeof entry.value !== 'object' ||
          Array.isArray(entry.value)
        ) {
          continue;
        }
        const key = getOwnDataDescriptor(entry.value, 'key');
        const label = getOwnDataDescriptor(entry.value, 'label');
        const startIndex = getOwnDataDescriptor(entry.value, 'startIndex');
        if (
          key === MISSING_OWN_DATA_DESCRIPTOR ||
          key === UNSAFE_OWN_DATA_DESCRIPTOR ||
          startIndex === MISSING_OWN_DATA_DESCRIPTOR ||
          startIndex === UNSAFE_OWN_DATA_DESCRIPTOR ||
          label === UNSAFE_OWN_DATA_DESCRIPTOR ||
          (typeof key.value !== 'string' && typeof key.value !== 'number') ||
          typeof startIndex.value !== 'number' ||
          !Number.isInteger(startIndex.value) ||
          startIndex.value < 0 ||
          startIndex.value >= itemCount ||
          seen.has(startIndex.value)
        ) {
          continue;
        }
        const labelValue =
          label === MISSING_OWN_DATA_DESCRIPTOR || typeof label.value !== 'string'
            ? undefined
            : label.value;
        seen.add(startIndex.value);
        normalized.push(
          Object.freeze({
            key: key.value,
            startIndex: startIndex.value,
            ...(labelValue === undefined ? {} : { label: labelValue }),
          }),
        );
      }
    } catch {
      // A malformed group collection cannot block the remaining list projection.
    }
    this.normalizedGroups = Object.freeze(normalized.sort((a, b) => a.startIndex - b.startIndex));
    this.normalizedGroupByIndex.clear();
    for (const group of this.normalizedGroups) {
      this.normalizedGroupByIndex.set(group.startIndex, group);
    }
  }

  /** The groups as the next render will have them. These stay as they are. */
  preview(rawGroups: unknown, itemCount: number): VirtualListGroupsController {
    const next = new VirtualListGroupsController(this.host, this.deps);
    next.recomputeGroups(rawGroups, itemCount);
    if (!virtualListGroupsChanged(rawGroups, this.rawGroups)) {
      for (const [index, height] of this.measuredGroupHeights) next.measuredGroupHeights.set(index, height);
    }
    next.recomputeGroupHeightPrefix();
    return next;
  }

  recomputeGroupHeightPrefix(): void {
    const prefix = new Array<number>(this.normalizedGroups.length + 1);
    prefix[0] = 0;
    for (let index = 0; index < this.normalizedGroups.length; index++) {
      const group = this.normalizedGroups[index]!;
      const height =
        group.label === ''
          ? 0
          : (this.measuredGroupHeights.get(group.startIndex) ?? DEFAULT_GROUP_ESTIMATE_PX);
      prefix[index + 1] = finiteAdd(prefix[index]!, height);
    }
    this.groupHeightPrefix = prefix;
  }

  /** How many normalized groups start at or before `index` (the groups are sorted by `startIndex`). */
  groupCountThrough(index: number): number {
    let low = 0;
    let high = this.normalizedGroups.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.normalizedGroups[middle]!.startIndex <= index) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  groupHeightAt(index: number): number {
    const group = this.normalizedGroupByIndex.get(index);
    if (!group || group.label === '') return 0;
    return this.measuredGroupHeights.get(index) ?? DEFAULT_GROUP_ESTIMATE_PX;
  }

  /** Marker height before and at `index`, from the sparse normalized group metadata. */
  groupContributionThrough(index: number): number {
    return this.groupHeightPrefix[this.groupCountThrough(index)] ?? 0;
  }

  hasUnmeasuredGroupThrough(index: number): boolean {
    return this.normalizedGroups.some(
      (group) =>
        group.startIndex <= index &&
        group.label !== '' &&
        !this.measuredGroupHeights.has(group.startIndex),
    );
  }

  groupLabel(group: LyraVirtualListGroup): string {
    return (
      group.label ??
      (typeof group.key === 'number' ? this.deps.formatLocaleNumber(group.key) : group.key)
    );
  }

  /** Only external scrollers apply `--lr-virtual-list-sticky-header-offset`. */
  readStickyOffset(): number {
    if (!this.host.renderStickyGroup || !this.deps.hasExternalScroller() || !this.host.isConnected) {
      return 0;
    }
    const view = this.host.ownerDocument.defaultView;
    // The rendered band has the final value: its own font size and a value set on its part count.
    const band = this.stickyElement?.isConnected
      ? parseFloat(view?.getComputedStyle(this.stickyElement).insetBlockStart ?? '')
      : NaN;
    if (Number.isFinite(band)) return Math.max(0, band);
    const value = view
      ?.getComputedStyle(this.host)
      .getPropertyValue('--lr-virtual-list-sticky-header-offset')
      .trim();
    if (!value) return 0;
    return Math.max(0, finiteNumber(resolveCssTokenLength(value, { host: this.host }) ?? 0, 0));
  }

  /**
   * Pin the last group at or above the band and shift it by the next header's overlap. Before the
   * first group, keep the band hidden but measurable so the first `active-item-id` or
   * `scrollToIndex` jump clears it.
   */
  currentStickyGroup(
    scrollTop: number,
    stickyHeight: number,
  ): {
    group: LyraVirtualListGroup;
    shift: number;
    active: boolean;
  } | null {
    const groups = this.normalizedGroups;
    if (groups.length === 0) return null;
    let low = 0;
    let high = groups.length - 1;
    let current = -1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (this.deps.groupTopAt(groups[middle]!.startIndex) <= scrollTop) {
        current = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    if (current < 0) return { group: groups[0]!, shift: 0, active: false };
    const next = groups[current + 1];
    let shift = 0;
    if (next && stickyHeight > 0) {
      const distance = this.deps.groupTopAt(next.startIndex) - scrollTop;
      if (distance < stickyHeight) shift = Math.min(0, distance - stickyHeight);
    }
    return { group: groups[current]!, shift, active: true };
  }

  /** Compact cache key describing the rendered sticky header state for scroll-frame skipping. */
  stickySnapshotKey(scrollTop: number, stickyHeight: number): string {
    if (!this.host.renderStickyGroup) return '';
    const state = this.currentStickyGroup(scrollTop, stickyHeight);
    if (!state) return '';
    return `${state.group.startIndex}:${state.active ? 1 : 0}:${state.shift}`;
  }

  renderGroups(renderStart: number, renderEnd: number, anchor: number | null): TemplateResult[] {
    const transparent = this.deps.isTransparentComposition();
    return this.normalizedGroups
      .slice(this.groupCountThrough(renderStart - 1), this.groupCountThrough(renderEnd))
      .filter((group) => group.label !== '')
      .map(
        (group) => {
          let marker: Element | undefined;
          return html`<div
            part="group"
            role="presentation"
            aria-hidden=${transparent ? nothing : 'true'}
            ${ref((element) => {
              if (element) this.groupElements.set(group.startIndex, (marker = element) as HTMLElement);
              // Markers are reused by position: another one may have taken this index already.
              else if (this.groupElements.get(group.startIndex) === marker) this.groupElements.delete(group.startIndex);
            })}
            data-group-index=${group.startIndex}
            style=${styleMap({
              transform: `translateY(${this.deps.physicalRowOffset(this.deps.groupTopAt(group.startIndex), anchor)}px)`,
            })}
          >${this.groupLabel(group)}</div>`;
        },
      );
  }

  renderStickyLayer(scrollTop: number, stickyHeight: number): TemplateResult | typeof nothing {
    const render = this.host.renderStickyGroup;
    if (!render) return nothing;
    const state = this.currentStickyGroup(scrollTop, stickyHeight);
    if (!state) return nothing;
    return html`<div
        part="sticky-group"
        ${ref((element) => {
          this.stickyElement = element as HTMLElement | undefined;
        })}
        aria-hidden="true"
        inert
        ?data-inactive=${!state.active}
        style=${styleMap(state.shift !== 0 ? { transform: `translateY(${state.shift}px)` } : {})}
      >${render(state.group)}</div>`;
  }

  /** `inert` handles focus and activation without traversing caller content. */
  syncStickyOverlay(observer: ResizeObserver | undefined): void {
    const overlay = this.stickyElement;
    if (overlay !== this.observedSticky) {
      if (this.observedSticky) observer?.unobserve(this.observedSticky);
      this.observedSticky = overlay ?? undefined;
      if (overlay) observer?.observe(overlay);
    }
  }

  readonly onStickyResized = (entries: ResizeObserverEntry[], currentStickyHeight: number): void => {
    const entry = entries.find((candidate) => candidate.target === this.observedSticky);
    if (!entry) return;
    this.deps.onBeginResizeDelivery();
    const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
    if (Math.abs(currentStickyHeight - height) > 0.5) this.deps.onStickyHeightChanged(height);
  };
}
