import { tag } from '../../../internal/prefix.js';
import { isElement } from '../../../internal/rendered-tree-traversal.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import type { LyraLightboxItem } from './lightbox-item.class.js';
import type { LyraLightboxImage } from './lightbox-types.js';

const MAX_LIGHTBOX_IMAGES = 10_000;
export const EMPTY_LIGHTBOX_IMAGES: readonly LyraLightboxImage[] = Object.freeze([]);
/** The light-DOM slot name of the copied custom slide content. */
export const CUSTOM_SLIDE_SLOT = 'slide-content';
const CUSTOM_SLIDE_ATTRIBUTE = 'data-lightbox-slide';

/** The viewer's record for one slotted item. */
export interface LightboxItemRecord {
  readonly element: LyraLightboxItem;
  /** `custom` items show a copy of their `<template>` instead of an image or video. */
  readonly type: 'image' | 'video' | 'custom';
  readonly template?: HTMLTemplateElement;
  readonly thumbnail: string;
  readonly width?: number;
  readonly height?: number;
}

export interface CustomSlideHandle {
  readonly record: LightboxItemRecord;
  readonly element: HTMLElement;
}

/** Bounded, defensive snapshot of caller-supplied `images` records. */
export function snapshotLightboxImages(value: unknown): readonly LyraLightboxImage[] {
  try {
    if (!Array.isArray(value)) return EMPTY_LIGHTBOX_IMAGES;
    const count = Math.min(value.length, MAX_LIGHTBOX_IMAGES);
    const images: LyraLightboxImage[] = [];
    for (let index = 0; index < count; index += 1) {
      try {
        const candidate = value[index] as Partial<LyraLightboxImage> | null;
        if (typeof candidate !== 'object' || candidate === null) continue;
        const src = candidate.src;
        if (typeof src !== 'string') continue;
        const alt = candidate.alt;
        const caption = candidate.caption;
        const thumbnail = candidate.thumbnail;
        images.push(Object.freeze({
          src,
          ...(typeof alt === 'string' ? { alt } : {}),
          ...(typeof caption === 'string' ? { caption } : {}),
          ...(typeof thumbnail === 'string' ? { thumbnail } : {}),
        }));
      } catch {
        // A hostile getter invalidates only its own record; later valid images remain reachable.
      }
    }
    return images.length ? Object.freeze(images) : EMPTY_LIGHTBOX_IMAGES;
  } catch {
    return EMPTY_LIGHTBOX_IMAGES;
  }
}

/** Sets an item's viewer-owned custom state; an element that has not upgraded yet is skipped. */
export function setItemViewerState(item: LyraLightboxItem, name: 'active' | 'morphing', present: boolean): void {
  (item as Partial<LyraLightboxItem>).setViewerState?.(name, present);
}

/** Collects direct/nested `<lr-lightbox-item>` descendants owned by `host` outside copied custom slides. */
export function collectLightboxItems(host: Element): LyraLightboxItem[] {
  const own = tag('lightbox');
  return Array.from(host.querySelectorAll<LyraLightboxItem>(tag('lightbox-item'))).filter(
    (element) => element.closest(own) === host && !element.closest(`[${CUSTOM_SLIDE_ATTRIBUTE}]`),
  );
}

/** True when every mutation record belongs exclusively to a copied custom slide container. */
export function isCustomSlideMutation(records: readonly MutationRecord[]): boolean {
  const slide = `[${CUSTOM_SLIDE_ATTRIBUTE}]`;
  return records.every((record) => {
    const target = isElement(record.target) ? record.target : record.target.parentElement;
    if (target?.closest(slide)) return true;
    const nodes = [...record.addedNodes, ...record.removedNodes];
    return nodes.length > 0 && nodes.every((node) => isElement(node) && node.hasAttribute(CUSTOM_SLIDE_ATTRIBUTE));
  });
}

/** Projects owned `<lr-lightbox-item>` children into frozen records, normalized images, and a change signature. */
export function scanLightboxItems(host: Element): {
  readonly records: readonly LightboxItemRecord[];
  readonly images: readonly LyraLightboxImage[];
  readonly signature: string;
} {
  const records: LightboxItemRecord[] = [];
  const images: LyraLightboxImage[] = [];
  for (const element of collectLightboxItems(host)) {
    const raw = element as Partial<LyraLightboxItem> & Element;
    const src = raw.mediaSrc ?? safeMediaSrcFor(host, element.getAttribute('src')) ?? '';
    const template = raw.slideTemplate ?? element.querySelector<HTMLTemplateElement>(':scope > template') ?? undefined;
    if (!src && !template) continue;
    const type = template ? 'custom' : (raw.type ?? element.getAttribute('type')) === 'video' ? 'video' : 'image';
    const alt = raw.resolvedAlt ?? element.getAttribute('alt') ?? '';
    const caption = raw.captionText ?? element.getAttribute('caption') ?? '';
    const width = Number(raw.width ?? element.getAttribute('width'));
    const height = Number(raw.height ?? element.getAttribute('height'));
    records.push({
      element: element as LyraLightboxItem,
      type,
      ...(template ? { template } : {}),
      thumbnail: raw.thumbnailSrc ?? safeMediaSrcFor(host, element.getAttribute('thumbnail')) ?? '',
      ...(Number.isFinite(width) && width > 0 ? { width } : {}),
      ...(Number.isFinite(height) && height > 0 ? { height } : {}),
    });
    images.push(Object.freeze({ src, alt, ...(caption ? { caption } : {}) }));
  }
  const signature = records
    .map(
      (record, index) =>
        `${index}\u0000${images[index]!.src}\u0000${images[index]!.alt}\u0000${images[index]!.caption ?? ''}\u0000${record.type}\u0000${record.thumbnail}\u0000${record.width ?? ''}x${record.height ?? ''}`,
    )
    .join('\u0001');
  return {
    records: Object.freeze(records),
    images: images.length ? Object.freeze(images) : EMPTY_LIGHTBOX_IMAGES,
    signature,
  };
}

/** Materializes or tears down the light-DOM custom `<template>` clone for the active slide. */
export function syncCustomSlideElement(
  host: HTMLElement,
  current: CustomSlideHandle | undefined,
  wanted: LightboxItemRecord | undefined,
): CustomSlideHandle | undefined {
  if (
    current &&
    current.record.template === wanted?.template &&
    current.record.element === wanted?.element
  ) {
    return current;
  }
  current?.element.remove();
  if (!wanted?.template) return undefined;
  const doc = host.ownerDocument;
  const element = doc.createElement('div');
  element.slot = CUSTOM_SLIDE_SLOT;
  element.setAttribute(CUSTOM_SLIDE_ATTRIBUTE, '');
  if (wanted.width && wanted.height) {
    element.setAttribute('data-ratio', '');
    element.style.setProperty('--_lr-lightbox-slide-ratio', String(wanted.width / wanted.height));
  }
  element.append(doc.importNode(wanted.template.content, true));
  host.append(element);
  return { record: wanted, element };
}
