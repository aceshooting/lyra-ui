import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../src/internal/announcer.js';

export function announcementSink(
  doc: Document = document,
  politeness: 'polite' | 'assertive' = 'polite',
): HTMLElement | null {
  return doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
}

export function announcementTexts(
  doc: Document = document,
  politeness: 'polite' | 'assertive' = 'polite',
): string[] {
  const sink = announcementSink(doc, politeness);
  return sink ? Array.from(sink.children).map((child) => child.textContent ?? '') : [];
}

export function mediaQueryList(media: string, matches: boolean): MediaQueryList {
  return {
    matches,
    media,
    onchange: null,
    addEventListener(): void {},
    removeEventListener(): void {},
    addListener(): void {},
    removeListener(): void {},
    dispatchEvent: () => true,
  };
}
