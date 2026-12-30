/** A family whose only font covers Arabic letters, so that Latin text never shows whether it has arrived. */
export const LATE_FAMILY = 'Lyra Late Test';

/**
 * Adds the font of `LATE_FAMILY` from a blob URL. `silent` adds it after it has loaded, which no event reports.
 * Returns a function that takes it away again.
 */
export async function addLateFont(silent: boolean): Promise<() => void> {
  const response = await fetch(new URL('./fixtures/arabic-widths.ttf', import.meta.url));
  const url = URL.createObjectURL(await response.blob());
  const font = new FontFace(LATE_FAMILY, `url("${url}")`, { unicodeRange: 'U+600-6FF' });
  if (silent) await font.load();
  document.fonts.add(font);
  await font.load();
  await document.fonts.ready;
  URL.revokeObjectURL(url);
  return () => { document.fonts.delete(font); };
}

/** The number of `loading` listeners that `action` leaves on the fonts of `owner`. */
export async function fontListenersLeft(owner: Document, action: () => unknown): Promise<number> {
  const { fonts } = owner;
  const { addEventListener, removeEventListener } = fonts;
  const live = new Set<unknown>();
  fonts.addEventListener = ((type: string, listener: EventListener) => {
    if (type === 'loading') live.add(listener);
    addEventListener.call(fonts, type, listener);
  }) as typeof fonts.addEventListener;
  fonts.removeEventListener = ((type: string, listener: EventListener) => {
    if (type === 'loading') live.delete(listener);
    removeEventListener.call(fonts, type, listener);
  }) as typeof fonts.removeEventListener;
  try {
    await action();
    return live.size;
  } finally {
    Reflect.deleteProperty(fonts, 'addEventListener');
    Reflect.deleteProperty(fonts, 'removeEventListener');
  }
}

/** Letters of which `swapFonts` draws a part with the first font and the rest with the second one. */
export const SWAP_LETTERS = 'بببب𝐀𝐀';

/**
 * Adds a loaded font of `LATE_FAMILY` and a later one of another family. `swap` exchanges the first one for
 * another loaded font, at the end or, with `keepLast`, again before the later one; `remove` takes all away.
 */
export async function swapFonts(): Promise<{ swap(keepLast: boolean): void; remove(): void }> {
  const load = (family: string, file: string) =>
    new FontFace(family, `url("${new URL(`./fixtures/${file}.ttf`, import.meta.url).href}")`).load();
  const [first, second, last] = await Promise.all([
    load(LATE_FAMILY, 'arabic-widths'), load(LATE_FAMILY, 'unicode-title'), load('Lyra Other Test', 'arabic-widths'),
  ]);
  const { fonts } = document;
  fonts.add(first);
  fonts.add(last);
  return {
    swap(keepLast) {
      fonts.delete(first);
      if (keepLast) fonts.delete(last);
      fonts.add(second);
      if (keepLast) fonts.add(last);
    },
    remove() { for (const font of [first, second, last]) fonts.delete(font); },
  };
}
