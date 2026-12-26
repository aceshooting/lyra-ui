import { detectPlatform } from '../../../internal/platform.js';
import {
  hasNonShiftModifier,
  hotkeyAriaKeyShortcuts,
  isEditableKeyEventTarget,
  matchesHotkey,
  parseHotkey,
  registerHotkeyOwner,
  unregisterHotkeyOwner,
} from '../../../internal/hotkey.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import { readPersistedState, writePersistedState } from '../../../internal/persisted-state.js';
import { isPersistedPropertyExplicitlySet } from '../../../internal/persisted-restore.js';
import type { LyraAppRailPreferredMode } from './app-rail-mode.js';

/** Whitespace-separated tokens accepted by the `persist` attribute. */
export type LyraAppRailPersistField = 'open' | 'width' | 'preferred-mode';

const APP_RAIL_PERSIST_FIELDS = new Set<LyraAppRailPersistField>([
  'open',
  'width',
  'preferred-mode',
]);

export interface AppRailRestoredFields {
  open: boolean;
  preferredMode: boolean;
}

export interface AppRailPersistenceTarget extends HTMLElement {
  open: boolean;
  railWidth?: number | string | undefined;
  preferredMode?: LyraAppRailPreferredMode | null | undefined;
  readonly storageKey?: string | undefined;
  readonly persist: string;
}

function storageFullKeyFor(storageKey: string | undefined): string | undefined {
  return storageKey ? `lr-app-rail:${storageKey}` : undefined;
}

function parseAppRailPersistFields(persist: unknown): Set<LyraAppRailPersistField> {
  const raw = typeof persist === 'string' ? persist : '';
  return new Set(
    raw
      .split(/\s+/)
      .filter((field): field is LyraAppRailPersistField =>
        APP_RAIL_PERSIST_FIELDS.has(field as LyraAppRailPersistField),
      ),
  );
}

export function loadPersistedAppRailState(host: AppRailPersistenceTarget): AppRailRestoredFields {
  const restored: AppRailRestoredFields = { open: false, preferredMode: false };
  const parsed = readPersistedState(
    storageFullKeyFor(host.storageKey),
    (v): v is { open?: unknown; railWidthPx?: unknown; preferredMode?: unknown } =>
      typeof v === 'object' && v !== null,
    host,
  );
  if (!parsed) return restored;
  const fields = parseAppRailPersistFields(host.persist);
  if (
    fields.has('open') &&
    !isPersistedPropertyExplicitlySet(host, 'open') &&
    typeof parsed.open === 'boolean'
  ) {
    host.open = parsed.open;
    restored.open = true;
  }
  if (
    fields.has('width') &&
    !isPersistedPropertyExplicitlySet(host, 'railWidth') &&
    typeof parsed.railWidthPx === 'number' &&
    Number.isFinite(parsed.railWidthPx)
  ) {
    host.railWidth = parsed.railWidthPx;
  }
  if (
    fields.has('preferred-mode') &&
    !isPersistedPropertyExplicitlySet(host, 'preferredMode') &&
    (parsed.preferredMode === 'full' || parsed.preferredMode === 'icon-only')
  ) {
    host.preferredMode = parsed.preferredMode;
    restored.preferredMode = true;
  }
  return restored;
}

export function persistAppRailState(
  host: AppRailPersistenceTarget,
  railWidthInPixels: number | undefined,
): void {
  const fields = parseAppRailPersistFields(host.persist);
  if (fields.size === 0) return;
  const state: {
    open?: boolean;
    railWidthPx?: number;
    preferredMode?: LyraAppRailPreferredMode | null;
  } = {};
  if (fields.has('open')) state.open = host.open;
  if (fields.has('width')) state.railWidthPx = railWidthInPixels;
  if (fields.has('preferred-mode')) state.preferredMode = host.preferredMode ?? null;
  writePersistedState(storageFullKeyFor(host.storageKey), state, host);
}

export interface AppRailMediaQueryBinding {
  readonly iconOnlyMatches: boolean;
  readonly mobileMatches: boolean;
  readonly release: () => void;
}

export function bindAppRailMediaQueries(
  host: HTMLElement,
  iconOnlyBreakpoint: string,
  mobileBreakpoint: string,
  isCurrent: () => boolean,
  onIconOnly: (event: MediaQueryListEvent) => void,
  onMobile: (event: MediaQueryListEvent) => void,
): AppRailMediaQueryBinding | undefined {
  if (!host.isConnected) return undefined;
  const view = host.ownerDocument.defaultView;
  if (!view?.matchMedia) return undefined;
  const iconOnlyQuery = view.matchMedia(`(max-width: ${iconOnlyBreakpoint})`);
  const mobileQuery = view.matchMedia(`(max-width: ${mobileBreakpoint})`);
  const guard =
    (handle: (event: MediaQueryListEvent) => void) => (event: MediaQueryListEvent) => {
      if (isCurrent() && host.isConnected && host.ownerDocument.defaultView === view) {
        handle(event);
      }
    };
  const iconOnlyListener = guard(onIconOnly);
  const mobileListener = guard(onMobile);
  iconOnlyQuery.addEventListener('change', iconOnlyListener);
  mobileQuery.addEventListener('change', mobileListener);
  return {
    iconOnlyMatches: iconOnlyQuery.matches,
    mobileMatches: mobileQuery.matches,
    release: () => {
      iconOnlyQuery.removeEventListener('change', iconOnlyListener);
      mobileQuery.removeEventListener('change', mobileListener);
    },
  };
}

export interface AppRailHotkeyHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly hotkey: string;
  toggle(): void;
}

export interface AppRailHotkeyDeps {
  readonly forced: () => boolean;
  readonly toggleEl: () => HTMLButtonElement | null;
}

/** Owns window-scoped hotkey registration and `aria-keyshortcuts` reflection for `<lr-app-rail>`. */
export class AppRailHotkeyController {
  private readonly host: AppRailHotkeyHost;
  private readonly deps: AppRailHotkeyDeps;
  private hotkeyWindow?: Window;
  private hotkeyMemo?: { value: unknown; parsed: ReturnType<typeof parseHotkey> };
  private hotkeyPlatform?: { view: Window | null; mac: boolean };

  constructor(host: AppRailHotkeyHost, deps: AppRailHotkeyDeps) {
    this.host = host;
    this.deps = deps;
  }

  resetPlatform(): void {
    this.hotkeyPlatform = undefined;
  }

  private get parsed(): ReturnType<typeof parseHotkey> {
    const value = this.host.hotkey;
    if (this.hotkeyMemo && this.hotkeyMemo.value === value) return this.hotkeyMemo.parsed;
    const parsed = parseHotkey(value);
    this.hotkeyMemo = { value, parsed };
    return parsed;
  }

  private get isMac(): boolean {
    const view = this.host.ownerDocument.defaultView;
    if (this.hotkeyPlatform && this.hotkeyPlatform.view === view) return this.hotkeyPlatform.mac;
    const mac = detectPlatform(view?.navigator) === 'mac';
    this.hotkeyPlatform = { view, mac };
    return mac;
  }

  get resolvedShortcuts(): string | null {
    if (this.deps.forced()) return null;
    const parsed = this.parsed;
    return hotkeyAriaKeyShortcuts(
      parsed && hasNonShiftModifier(parsed) ? parsed : null,
      this.isMac,
    );
  }

  readonly accepts = (event: KeyboardEvent): boolean => {
    const parsed = this.parsed;
    return (
      this.host.isConnected &&
      !this.deps.forced() &&
      parsed !== null &&
      hasNonShiftModifier(parsed) &&
      matchesHotkey(parsed, event, this.isMac) &&
      !isEditableKeyEventTarget(event) &&
      isAccessibilityVisible(this.host)
    );
  };

  sync(): void {
    const view =
      this.host.isConnected && this.parsed && hasNonShiftModifier(this.parsed)
        ? this.host.ownerDocument.defaultView
        : null;
    if (this.hotkeyWindow === view) return;
    this.unbind();
    if (view) {
      this.hotkeyWindow = view;
      registerHotkeyOwner(view, this.host, this.accepts, () => this.host.toggle());
    }
  }

  unbind(): void {
    if (this.hotkeyWindow) {
      unregisterHotkeyOwner(this.hotkeyWindow, this.host);
      this.hotkeyWindow = undefined;
    }
  }

  syncBuiltInKeyShortcuts(): void {
    const value = this.resolvedShortcuts;
    for (const control of [
      this.deps.toggleEl(),
      this.host.renderRoot.querySelector('[part="collapse-toggle"]'),
      this.host.renderRoot.querySelector('[part="pin-button"]'),
    ]) {
      if (!control || control.getAttribute('aria-keyshortcuts') === value) continue;
      if (value === null) control.removeAttribute('aria-keyshortcuts');
      else control.setAttribute('aria-keyshortcuts', value);
    }
  }
}
