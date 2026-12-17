import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, projectFrozenRows } from '../../../internal/data-descriptors.js';
import { boundedOwnArrayLength, isUnsafeDescriptor, optionalDescriptorValue } from './map-descriptor-values.js';

// Projects authored markers into detached, validated records.

/** Each entry becomes one real, individually-focusable DOM marker button with activation
 *  listeners -- unbounded input would let a hostile/oversized `markers` assignment synchronously
 *  mint an unbounded number of them. First-N deterministic truncation. */
export const MAX_MAP_MARKERS = 2_000;

/** The accepted map marker snapshot; `unsafeHtml` remains opaque after its own descriptor read. */
export interface CanonicalMapMarker {
  readonly id: string | undefined;
  readonly lngLat: readonly [number, number];
  readonly color: string | undefined;
  readonly label: string | undefined;
  readonly unsafeHtml: unknown;
}

export const EMPTY_CANONICAL_MAP_MARKERS: readonly CanonicalMapMarker[] = Object.freeze([]);

function projectMarkerLngLat(value: unknown): readonly [number, number] | undefined {
  try {
    const length = boundedOwnArrayLength(value, 2);
    if (length === undefined || length < 2) return undefined;
    const lngDescriptor = getOwnDataDescriptor(value as object, '0');
    const latDescriptor = getOwnDataDescriptor(value as object, '1');
    if (
      lngDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      latDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      isUnsafeDescriptor(lngDescriptor) ||
      isUnsafeDescriptor(latDescriptor) ||
      typeof lngDescriptor.value !== 'number' ||
      typeof latDescriptor.value !== 'number' ||
      !Number.isFinite(lngDescriptor.value) ||
      !Number.isFinite(latDescriptor.value) ||
      latDescriptor.value < -90 ||
      latDescriptor.value > 90
    )
      return undefined;
    return Object.freeze([lngDescriptor.value, latDescriptor.value] as const);
  } catch {
    return undefined;
  }
}

function projectMapMarker(value: unknown): CanonicalMapMarker | undefined {
  try {
    if (!isSafeNonArrayObject(value)) return undefined;
    const idDescriptor = getOwnDataDescriptor(value, 'id');
    const lngLatDescriptor = getOwnDataDescriptor(value, 'lngLat');
    const colorDescriptor = getOwnDataDescriptor(value, 'color');
    const labelDescriptor = getOwnDataDescriptor(value, 'label');
    const unsafeHtmlDescriptor = getOwnDataDescriptor(value, 'unsafeHtml');
    if (
      lngLatDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      isUnsafeDescriptor(idDescriptor) ||
      isUnsafeDescriptor(lngLatDescriptor) ||
      isUnsafeDescriptor(colorDescriptor) ||
      isUnsafeDescriptor(labelDescriptor) ||
      isUnsafeDescriptor(unsafeHtmlDescriptor)
    )
      return undefined;
    const lngLat = projectMarkerLngLat(lngLatDescriptor.value);
    const idValue = optionalDescriptorValue(idDescriptor);
    const labelValue = optionalDescriptorValue(labelDescriptor);
    if (
      !lngLat ||
      (idValue !== undefined && typeof idValue !== 'string') ||
      (typeof idValue === 'string' && idValue.trim().length === 0) ||
      (labelValue !== undefined && typeof labelValue !== 'string')
    )
      return undefined;
    const colorValue = optionalDescriptorValue(colorDescriptor);
    return Object.freeze({
      id: typeof idValue === 'string' ? idValue.trim() : undefined,
      lngLat,
      color: typeof colorValue === 'string' ? colorValue : undefined,
      label: typeof labelValue === 'string' ? labelValue : undefined,
      unsafeHtml: optionalDescriptorValue(unsafeHtmlDescriptor),
    });
  } catch {
    return undefined;
  }
}

export function projectMapMarkers(value: unknown): readonly CanonicalMapMarker[] {
  const explicitIds = new Set<string>();
  return projectFrozenRows(value, entry => {
    const marker = projectMapMarker(entry);
    if (marker?.id !== undefined) {
      if (explicitIds.has(marker.id)) return undefined;
      explicitIds.add(marker.id);
    }
    return marker;
  }, MAX_MAP_MARKERS, EMPTY_CANONICAL_MAP_MARKERS);
}
