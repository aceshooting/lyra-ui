import { loadAnchoredOverlayRuntime } from '../src/internal/anchored-overlay-runtime.js';
import { fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import type { LyraNavigationMenuItem, LyraNavigationMenuToggleDetail } from '../src/components/layout/navigation-menu-item/navigation-menu-item.class.js';
import type { LyraNavigationMenu, LyraNavigationMenuExpandedChangeDetail } from '../src/components/layout/navigation-menu/navigation-menu.class.js';

export const userAgent = navigator.userAgent;

export const isWebKit = /AppleWebKit/.test(userAgent) && !/Chrome|Chromium/.test(userAgent);

export interface RecordedToggle extends LyraNavigationMenuToggleDetail {
  id: string;
}

export function items(prefix = ''): TemplateResult {
  return html`
    <lr-navigation-menu-item id="${prefix}products"
      >Products<ul slot="panel" style="inline-size: 12rem; margin: 0"
        ><li><a id="${prefix}products-a" href="#analytics">Analytics</a></li
        ><li><a id="${prefix}products-b" href="#billing">Billing</a></li></ul
      ></lr-navigation-menu-item
    >
    <lr-navigation-menu-item id="${prefix}resources"
      >Resources<ul slot="panel" style="inline-size: 26rem; margin: 0"
        ><li><a id="${prefix}resources-a" href="#guides">Guides</a></li
        ><li><a id="${prefix}resources-b" href="#posts">Posts</a></li
        ><li><a id="${prefix}resources-c" href="#community">Community</a></li></ul
      ></lr-navigation-menu-item
    >
    <lr-navigation-menu-item id="${prefix}docs" href="#docs" current>Docs</lr-navigation-menu-item>
    <lr-navigation-menu-item id="${prefix}pricing" href="#pricing">Pricing</lr-navigation-menu-item>
  `;
}

export function itemsOf(menu: LyraNavigationMenu): LyraNavigationMenuItem[] {
  return [...menu.querySelectorAll<LyraNavigationMenuItem>('lr-navigation-menu-item')];
}

export function item(menu: Element, id: string): LyraNavigationMenuItem {
  return menu.querySelector<LyraNavigationMenuItem>(`#${id}`)!;
}

export function base(target: LyraNavigationMenuItem): HTMLElement {
  return target.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
}

export function panel(target: LyraNavigationMenuItem): HTMLElement {
  return target.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
}

export function content(target: LyraNavigationMenuItem): HTMLElement {
  return target.shadowRoot!.querySelector<HTMLElement>('.panel-content')!;
}

export function part(menu: LyraNavigationMenu, name: string): HTMLElement | null {
  return menu.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);
}

export function deepActive(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

export function activePart(target: LyraNavigationMenuItem): string {
  return target.shadowRoot!.activeElement?.getAttribute('part') ?? '';
}

export async function settle(menu: LyraNavigationMenu): Promise<void> {
  await menu.updateComplete;
  for (const entry of itemsOf(menu)) await entry.updateComplete;
  await nextFrame();
  await menu.updateComplete;
  for (const entry of itemsOf(menu)) await entry.updateComplete;
}

export async function menuFixture(template: TemplateResult): Promise<LyraNavigationMenu> {
  const root = await fixture<HTMLElement>(template);
  const menu = (root.localName === 'lr-navigation-menu'
    ? root
    : root.querySelector('lr-navigation-menu')) as LyraNavigationMenu;
  await settle(menu);
  return menu;
}

export async function waitPlaced(target: LyraNavigationMenuItem, message = 'panel never became visible'): Promise<void> {
  await loadAnchoredOverlayRuntime();
  await waitUntil(() => {
    const surface = panel(target);
    const rect = surface.getBoundingClientRect();
    return (
      target.open &&
      !surface.hidden &&
      rect.width > 0 &&
      rect.height > 0 &&
      getComputedStyle(surface).visibility !== 'hidden'
    );
  }, message);
  // Geometry assertions read the settled box, not one mid-way through the opening animation.
  const running = [panel(target), content(target)].flatMap((element) => element.getAnimations());
  await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
}

export function recordToggles(menu: LyraNavigationMenu): RecordedToggle[] {
  const events: RecordedToggle[] = [];
  menu.addEventListener('lr-toggle', (event) => {
    const target = event.target as Element;
    if (target.localName !== 'lr-navigation-menu-item') return;
    events.push({ id: target.id, ...(event as CustomEvent<LyraNavigationMenuToggleDetail>).detail });
  });
  return events;
}

export function recordExpanded(menu: LyraNavigationMenu): LyraNavigationMenuExpandedChangeDetail[] {
  const events: LyraNavigationMenuExpandedChangeDetail[] = [];
  menu.addEventListener('lr-toggle', (event) => {
    if (event.target !== menu) return;
    events.push((event as CustomEvent<LyraNavigationMenuExpandedChangeDetail>).detail);
  });
  return events;
}

export function pointer(target: Element, type: string, init: PointerEventInit = {}): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      composed: true,
      cancelable: true,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      ...init,
    }),
  );
}

export function hoverSynthetic(target: LyraNavigationMenuItem): void {
  pointer(base(target), 'pointerover');
}

export function leaveSynthetic(target: LyraNavigationMenuItem): void {
  pointer(base(target), 'pointerout', { relatedTarget: document.body });
}
