import { fixture, html } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

export const activeDisconnects = new Set<() => void>();

/** A minimal ReactiveControllerHost backed by a real element, capturing the controller the
 *  ThemeWatcher registers so tests can drive its lifecycle hooks directly. */
export async function makeHost(ownerDocument: Document = document): Promise<{
  host: ReactiveControllerHost & HTMLElement;
  connect(): void;
  disconnect(): void;
  /** Runs the controllers' `hostUpdated()` hooks, as a finished update would. */
  updated(): void;
}> {
  const el = ownerDocument === document
    ? ((await fixture(html`<div></div>`)) as HTMLElement)
    : ownerDocument.body.appendChild(ownerDocument.createElement('div'));
  const controllers: ReactiveController[] = [];
  const host = Object.assign(el, {
    addController(c: ReactiveController) {
      controllers.push(c);
    },
    removeController() {},
    requestUpdate() {},
    updateComplete: Promise.resolve(true),
  });
  let connected = false;
  const disconnect = () => {
    if (!connected) return;
    connected = false;
    controllers.forEach((c) => c.hostDisconnected?.());
    activeDisconnects.delete(disconnect);
  };
  return {
    host,
    connect: () => {
      if (connected) return;
      connected = true;
      activeDisconnects.add(disconnect);
      controllers.forEach((c) => c.hostConnected?.());
    },
    disconnect,
    updated: () => controllers.forEach((c) => c.hostUpdated?.()),
  };
}

// theme-watcher.ts publishes its per-realm hub under this well-known Symbol.for() key so that
// separately evaluated copies of the module (see the "separately evaluated ThemeWatcher modules"
// test) still share one instrumentation pass. That same registry key lets a test reach the hub
// from outside the module -- the only way to force `installed`/`patches` into states
// (already-installed, never-installed) that installRealmInstrumentation()/
// uninstallRealmInstrumentation() guard against but that ThemeWatcher's own call sites never
// organically produce (every real call site only invokes them while the hub is in the opposite
// state already).
export const THEME_HUB_KEY = Symbol.for('@aceshooting/lyra-ui.theme-invalidation.v1');

export interface TestableThemeHub {
  installed: boolean;
  patches: unknown[];
}

export function hubForRealm(realm: Window): TestableThemeHub {
  return (realm as unknown as Record<symbol, unknown>)[THEME_HUB_KEY] as TestableThemeHub;
}
