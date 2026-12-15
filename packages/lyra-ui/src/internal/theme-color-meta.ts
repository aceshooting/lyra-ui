/** The light and dark document surface before the look stylesheet is available. */
export type ThemeColorSurfaces = Record<string, readonly string[]>;

/** Also serialized as a classic script. Keep the function closed over its arguments. */
export function syncThemeColorMeta(doc: Document, surfaces: ThemeColorSurfaces, beforePaint = false, token?: string | null): void {
  const view = doc.defaultView;
  const head = doc.head;
  if (!view || !head) return;
  const root = doc.documentElement;
  const selector = 'meta[name="theme-color" i]';
  let meta = head.querySelector<HTMLMetaElement>('meta[data-lr-theme-color]');
  if (!meta) {
    meta = doc.createElement('meta');
    meta.setAttribute('data-lr-theme-color', '');
    meta.name = 'theme-color';
  }
  const first = head.querySelector(selector);
  if (first !== meta) head.insertBefore(meta, first);
  const owned = meta;
  // An omitted token keeps whatever the first-paint script or a later call recorded on its managed tag.
  if (token) owned.setAttribute('data-lr-theme-color-token', token);
  else if (token !== undefined) owned.removeAttribute('data-lr-theme-color-token');
  function paint(): void {
    if (!owned.isConnected) return;
    const style = view!.getComputedStyle(root);
    const look = root.getAttribute('data-lr-look') ?? 'shadcn';
    const mode = root.getAttribute('data-lr-theme') ?? root.getAttribute('data-lr-mode');
    const dark = mode === 'dark' || (mode !== 'light' && view!.matchMedia?.('(prefers-color-scheme: dark)').matches);
    const fallback = (Object.hasOwn(surfaces, look) ? surfaces[look] : surfaces['shadcn'])![dark ? 1 : 0]!;
    const activeToken = owned.getAttribute('data-lr-theme-color-token');
    const surface = (activeToken ? style.getPropertyValue(activeToken).trim() : '') ||
      style.getPropertyValue('--lr-color-surface').trim() ||
      style.getPropertyValue('--lr-theme-color-surface-default').trim();
    // Resolve CSS color functions, currentColor and system colors in the document's own realm.
    owned.style.color = style.color;
    owned.style.backgroundColor = fallback;
    if (surface) owned.style.backgroundColor = surface;
    const resolved = view!.getComputedStyle(owned).backgroundColor;
    owned.style.removeProperty('background-color');
    owned.style.removeProperty('color');
    owned.content = resolved || fallback;
  }
  paint();
  if (beforePaint && doc.readyState === 'loading') {
    // The parser can encounter the theme stylesheet after this classic head script. Re-read its
    // actual cascade before the first frame and when parser-blocking stylesheets finish.
    view.requestAnimationFrame(paint);
    doc.addEventListener('DOMContentLoaded', paint, { once: true });
    const onSheet = (event: Event): void => {
      if ((event.target as Element | null)?.localName === 'link') paint();
    };
    doc.addEventListener('load', onSheet, true);
    view.addEventListener('load', () => doc.removeEventListener('load', onSheet, true), { once: true });
  }
}
