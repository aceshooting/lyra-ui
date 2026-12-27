import type { LyraViewerLinks } from '../src/internal/viewer-links.js';

/** URLs a native link opens when a listener of its event runs `change` first. */
export function openedUrls(
  viewer: HTMLElement & { links?: LyraViewerLinks },
  link: HTMLElement,
  change: () => void = () => {},
): string[] {
  const opened: string[] = [];
  const nativeOpen = window.open;
  window.open = ((url?: string | URL) => { opened.push(String(url)); return null; }) as typeof window.open;
  viewer.links = 'native';
  viewer.addEventListener('lr-link-activate', change, { once: true });
  try {
    link.click();
  } finally {
    window.open = nativeOpen;
  }
  return opened;
}
