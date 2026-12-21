import { aTimeout, fixture, html, nextFrame, oneEvent } from '@open-wc/testing';
import type {
  LyraContextMenu,
  LyraContextMenuShowDetail,
} from '../src/components/overlays/context-menu/context-menu.class.js';
import type { LyraDropdown } from '../src/components/overlays/overlay/dropdown.class.js';
import { sendMouse } from './wtr-mouse.js';
import { roundedCenterOf as center } from './geometry.js';

export const GAP = 2;

export const HOLD_MS = 250;

export interface Recorder {
  readonly log: string[];
  readonly shows: LyraContextMenuShowDetail[];
  count(name: string): number;
}

export function record(el: EventTarget): Recorder {
  const log: string[] = [];
  const shows: LyraContextMenuShowDetail[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
    el.addEventListener(name, (event) => {
      if (event.target !== el) return;
      log.push(name);
      if (name === 'lr-show') shows.push((event as CustomEvent<LyraContextMenuShowDetail>).detail);
    });
  }
  return { log, shows, count: (name) => log.filter((entry) => entry === name).length };
}

export function shell(el: LyraContextMenu): LyraDropdown {
  return el.shadowRoot!.querySelector('.shell') as LyraDropdown;
}

export function popup(el: LyraContextMenu): HTMLElement {
  return shell(el).shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
}

export function deepActiveId(): string {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active?.id ?? '';
}

export function byId<T extends HTMLElement = HTMLElement>(root: ParentNode, id: string): T {
  return root.querySelector(`#${id}`) as T;
}

export async function rightClick(x: number, y: number): Promise<void> {
  await sendMouse({ type: 'click', position: [x, y], button: 'right' });
}

export async function openByRightClick(el: LyraContextMenu, x: number, y: number): Promise<void> {
  const shown = oneEvent(el, 'lr-after-show');
  await rightClick(x, y);
  await shown;
}

export function syntheticContextMenu(target: Element, x = 0, y = 0): boolean {
  return target.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: x,
    clientY: y,
  }));
}

export function touch(
  type: string,
  target: Element,
  x: number,
  y: number,
  init: PointerEventInit = {},
): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    composed: true,
    cancelable: true,
    pointerId: 7,
    pointerType: 'touch',
    isPrimary: true,
    button: type === 'pointerdown' ? 0 : -1,
    clientX: x,
    clientY: y,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

export async function hold(target: Element, init: PointerEventInit = {}, eventName: 'lr-show' | 'lr-hide' | null = 'lr-show'): Promise<PointerEvent> {
  const [x, y] = center(target);
  const menu = target.closest('lr-context-menu');
  if (!menu) throw new Error('Long-press target has no context menu');
  const observed = eventName ? oneEvent(menu, eventName) : null;
  const down = touch('pointerdown', target, x, y, init);
  if (observed) await observed;
  // wait-reason: the long-press delay must elapse with no show event to observe
  else await aTimeout(HOLD_MS);
  return down;
}

export function release(target: Element): void {
  const [x, y] = center(target);
  touch('pointerup', target, x, y);
}

export function near(actual: number, expected: number, tolerance = 2): boolean {
  return Math.abs(actual - expected) <= tolerance;
}

export async function frames(): Promise<void> {
  await nextFrame();
  await nextFrame();
}

export async function basic(extra: { label?: string; dir?: string } = {}): Promise<LyraContextMenu> {
  const el = await fixture<LyraContextMenu>(html`
    <div dir=${extra.dir ?? 'ltr'} style="padding: 40px">
      <lr-context-menu
        style="--show-duration: 0ms; --hide-duration: 0ms"
        label=${extra.label ?? 'Row actions'}
      >
        <div slot="trigger" id="area" style="inline-size: 300px; block-size: 160px; background: #eee">
          <button id="btn">Row</button>
          <span id="plain">Plain text</span>
        </div>
        <lr-menu-item value="copy" id="copy">Copy</lr-menu-item>
        <lr-menu-item value="paste" id="paste">Paste</lr-menu-item>
        <hr id="sep" />
        <lr-menu-item value="delete" id="delete" variant="danger">Delete</lr-menu-item>
      </lr-context-menu>
      <button id="after">After</button>
    </div>
  `);
  const menu = el.querySelector('lr-context-menu') as LyraContextMenu;
  await menu.updateComplete;
  return menu;
}
