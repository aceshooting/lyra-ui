import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { resolveAccessibleTrigger } from './accessible-trigger.js';
import { safeDeepActiveElement } from './active-element.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting, syncTopLayerRelease, type AnchoredOverlayRuntime } from './anchored-overlay-runtime.js';
import { acquireAnnouncementSink } from './announcer.js';
import { ColumnResizePointerSession } from './column-resize.js';
import { scheduleDeferredFocusReturn } from './deferred-focus-return.js';
import { loadLazyChildren } from './lazy-children.js';
import { createMapCameraSessionController } from './map-camera-session-controller.js';
import { admitMapViewpoint } from './map-camera-session-data.js';
import { registerMapCameraSession } from './map-camera-session.js';
import { acquireNativeControlDescription } from './native-control-description.js';
import { activateOverlayStack } from './overlay-stack.js';
import { place } from './positioner.js';
import { revealInKnownScrollers } from './reveal-row.js';
import { applyReferenceHidden } from './top-layer-escape.js';
import { createMapSceneSessionFacade, registerMapSceneSession } from './fixtures/map-scene-session.js';
import { sceneStateHarness, sceneTarget } from '../../test/map-scene-session-fixtures.js';

async function withWindowValue<T>(key: string, value: unknown, run: () => T | Promise<T>): Promise<T> {
  const original = Object.getOwnPropertyDescriptor(window, key);
  Object.defineProperty(window, key, { configurable: true, writable: true, value });
  try { return await run(); } finally {
    if (original) Object.defineProperty(window, key, original);
    else Reflect.deleteProperty(window, key);
  }
}
const frames = async (count: number): Promise<void> => { for (let index = 0; index < count; index += 1) await nextFrame(); };

describe('work that is interrupted or moved to another document', () => {
  describe('documents without a window', () => {
    const inert = (): Document => document.implementation.createHTMLDocument('inert');

    it('starts no column resize', () => {
      const handle = inert().createElement('div');
      const session = new ColumnResizePointerSession(() => {}, () => {}, () => {});
      expect(session.start(new PointerEvent('pointerdown', { pointerId: 1 }), handle)).to.equal(false);
    });

    it('recognises its elements as elements', () => {
      const button = inert().createElement('button');
      expect(safeDeepActiveElement({ activeElement: button } as unknown as Document) === button).to.equal(true);
      expect(safeDeepActiveElement({ activeElement: { nodeType: 1 } } as unknown as Document) === null).to.equal(true);
    });

    it('ends a focus return with the fallback, as nothing there can take focus', async () => {
      const doc = inert();
      const host = Object.assign(doc.createElement('div'), { updateComplete: Promise.resolve(true) });
      const trigger = doc.createElement('button');
      doc.body.append(host, trigger);
      let fallbacks = 0;
      scheduleDeferredFocusReturn({ host, candidates: () => [trigger], fallback: () => { fallbacks += 1; } });
      await waitUntil(() => fallbacks === 1, 'fallback');
    });

    it('announces in a page without a body, and nowhere once the page is empty', () => {
      const doc = inert();
      doc.body.remove();
      const sink = acquireAnnouncementSink('polite', { document: doc });
      expect(sink.announce('Saved')).to.equal(true);
      doc.documentElement.remove();
      expect(sink.announce('Saved again')).to.equal(false);
      sink.release();
    });
  });

  it('stays silent for a source that is nested too deeply to check', async () => {
    const root = await fixture<HTMLElement>(html`<div></div>`);
    let deepest = root;
    for (let level = 0; level < 300; level += 1) deepest = deepest.appendChild(document.createElement('div'));
    const deep = acquireAnnouncementSink('polite', { source: deepest }), shallow = acquireAnnouncementSink('polite', { source: root });
    try {
      expect([deep.announce('Deep'), shallow.announce('Shallow')]).to.deep.equal([false, true]);
    } finally { deep.release(); shallow.release(); }
  });

  it('returns no focus for a component that left, or whose targets moved focus themselves', async () => {
    const root = await fixture<HTMLElement>(html`<div><section></section><button id="a">A</button><button id="b">B</button></div>`);
    const host = Object.assign(root.querySelector('section')!, { updateComplete: Promise.resolve(true) });
    const [first, second] = root.querySelectorAll('button');
    (document.activeElement as HTMLElement | null)?.blur?.();
    let asked = 0;
    scheduleDeferredFocusReturn({ host, candidates: () => { asked += 1; second!.focus(); return [first]; } });
    await waitUntil(() => asked === 1, 'asked');
    expect(document.activeElement?.id).to.equal('b');
    second!.blur();
    scheduleDeferredFocusReturn({ host, candidates: () => { asked += 1; return [first]; } });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    host.remove();
    await frames(3);
    expect(asked, 'never asked after the component left').to.equal(1);
    expect(document.activeElement?.id ?? '').to.equal('');
  });

  it('loads nothing for an owner that registered no children', async () => {
    const root = await fixture<HTMLElement>(html`<div></div>`);
    expect(loadLazyChildren('missing-owner', root)).to.equal(undefined);
  });

  it('describes the control inside a component, or the component itself when it has none', async () => {
    const root = await fixture<HTMLElement>(html`<div><span id="with"><button>Go</button></span><span id="empty"></span></div>`);
    expect(resolveAccessibleTrigger(root.querySelector('#with')!).localName).to.equal('button');
    expect(resolveAccessibleTrigger(root.querySelector('#empty')!, { skipRootAncestorValidation: true }).id).to.equal('empty');
  });

  it('scrolls only the direction that overflows', async () => {
    const root = await fixture<HTMLElement>(html`<div style="inline-size: 100px; block-size: 60px; overflow: auto">
      <div style="inline-size: 900px; block-size: 10px; display: flex; justify-content: end"><i style="inline-size: 20px; block-size: 10px; display: block"></i></div></div>`);
    const outer = document.createElement('div');
    root.before(outer);
    outer.append(root);
    revealInKnownScrollers(root.querySelector('i')!, { horizontal: root, vertical: outer }, 'nearest');
    expect(root.scrollLeft).to.be.greaterThan(700);
    expect(outer.scrollTop).to.equal(0);
    outer.remove();
  });

  it('keeps hiding and describing where the engine cannot observe changes', async () => {
    const root = await fixture<HTMLElement>(html`<div><p id="outer">Outer</p><section aria-describedby="outer"><p id="local">Local</p><input></section><aside></aside></div>`);
    const popup = root.querySelector('aside')!, control = root.querySelector('input')!;
    await withWindowValue('MutationObserver', undefined, () => {
      applyReferenceHidden(popup, true);
      expect(popup.style.visibility).to.equal('hidden');
      applyReferenceHidden(popup, false);
      expect(popup.style.visibility).to.equal('');
      const lease = acquireNativeControlDescription(root.querySelector('section')!, control, () => 'local');
      const described = [control.getAttribute('aria-describedby'), ...(control.ariaDescribedByElements ?? []).map((node) => node.id)].join(' ');
      expect(described).to.contain('local');
      expect(() => { lease.release(); lease.release(); }).to.not.throw();
    });
  });

  it('releases a promoted popup once the placement code has loaded, unless it was promoted again', async () => {
    const released: string[] = [];
    let load!: (runtime: AnchoredOverlayRuntime) => void;
    __setAnchoredOverlayRuntimeLoaderForTesting(() => new Promise((resolve) => { load = resolve; }));
    try {
      const popup = (id: string): HTMLElement => Object.assign(document.createElement('div'), { id });
      const once = popup('once'), again = popup('again');
      expect(syncTopLayerRelease(once, true, false)).to.equal(false);
      syncTopLayerRelease(again, true, false);
      expect(syncTopLayerRelease(again, false, true)).to.equal(true);
      load({ releaseTopLayer: (element: HTMLElement) => { released.push(element.id); } } as unknown as AnchoredOverlayRuntime);
      await waitUntil(() => released.length > 0, 'released');
      await Promise.resolve();
      expect(released).to.deep.equal(['once']);
    } finally { __setAnchoredOverlayRuntimeLoaderForTesting(undefined); }
  });

  it('opens an overlay whose stacking level cannot be read', async () => {
    const root = await fixture<HTMLElement>(html`<section><div tabindex="-1"><button>In</button></div></section>`);
    const native = window.getComputedStyle.bind(window);
    await withWindowValue('getComputedStyle', (element: Element, pseudo?: string) => {
      if (element === root) throw new Error('closed');
      return native(element, pseudo);
    }, () => {
      const handle = activateOverlayStack({ host: root, panel: () => root.querySelector('div'), modal: false, onEscape: () => {} } as never);
      try {
        expect(handle.isActive()).to.equal(true);
        expect(handle.isTopmost()).to.equal(true);
      } finally { handle.deactivate({ restoreFocus: false }); }
    });
  });

  it('places a popup beside its anchor in zoomed, vertical and viewport-less pages', async () => {
    const root = await fixture<HTMLElement>(html`<div style="position: relative; block-size: 200px">
      <span id="zoomed" style="position: relative; zoom: 1.5"><button>A</button><div class="popup" style="position: absolute; inline-size: 40px; block-size: 20px"></div></span>
      <span id="own" style="position: relative"><button>B</button><div class="popup" style="position: absolute; zoom: 2; inline-size: 40px; block-size: 20px"></div></span>
      <p id="vertical"><button>C</button><span class="popup" style="display: block; position: absolute; writing-mode: vertical-rl; inline-size: 40px; block-size: 20px"></span></p></div>`);
    for (const viewport of [window.visualViewport, null]) {
      await withWindowValue('visualViewport', viewport, async () => {
        for (const id of ['zoomed', 'own', 'vertical']) {
          const anchor = root.querySelector<HTMLElement>(`#${id} button`)!, popup = root.querySelector<HTMLElement>(`#${id} .popup`)!;
          let placed = 0;
          const stop = place(anchor, popup, { strategy: 'absolute', placement: 'bottom-start', flip: false, shift: false, onPlaced: () => { placed += 1; } });
          try {
            await waitUntil(() => placed > 0, `${id} placed`);
            popup.style.inlineSize = '60px';
            const before = placed;
            await waitUntil(() => placed > before, `${id} placed after a resize`);
            const from = anchor.getBoundingClientRect(), box = popup.getBoundingClientRect();
            expect(Number.isFinite(box.top) && box.top >= from.top, `${id} is not above its anchor`).to.equal(true);
          } finally { stop(); popup.style.inlineSize = '40px'; }
        }
      });
    }
  });

  describe('a map camera whose owner ends the session midway', () => {
    const view = admitMapViewpoint({ center: [1, 2], zoom: 8, bearing: 0, pitch: 0 });
    function setup() {
      const host = document.createElement('div'), scene = sceneStateHarness();
      scene.viewport(undefined); scene.set([sceneTarget('target', 12)]);
      const facade = createMapSceneSessionFacade({ connection: scene.connection });
      facade.bindState(scene.state);
      const unregisterScene = registerMapSceneSession(host, facade.attachment);
      let writes = 0;
      const hooks = { capture: undefined as (() => void) | undefined, prepare: undefined as (() => void) | undefined };
      const unregisterCamera = registerMapCameraSession(host, { acquire: () => ({
        current: () => true, capture() { hooks.capture?.(); return view; }, reducedMotion: () => false, start: () => true,
        prepare(action, target, transition) { hooks.prepare?.(); return Object.freeze({ action, view: admitMapViewpoint(target), kind: transition.kind }); },
        commit() { writes += 1; return true; }, retire() {}, release() {},
      }) });
      const controller = createMapCameraSessionController(host);
      return { hooks, controller, writes: () => writes, close() { controller.dispose(); unregisterCamera(); unregisterScene(); facade.close(); } };
    }

    for (const [step, outcome] of [['capture', 'unavailable'], ['prepare', 'returned']] as const) {
      it(`moves nothing when the session ends in ${step}`, () => {
        const test = setup();
        try {
          test.hooks[step] = () => { test.controller.dispose(); };
          let ended: unknown = 'returned';
          try { test.controller.follow({ objectId: 'target', mode: 'ground' }); } catch (error) { ended = (error as { code?: unknown }).code ?? String(error); }
          expect(ended).to.equal(outcome);
          expect(test.writes()).to.equal(0);
          expect(test.controller.snapshot).to.deep.equal({ mode: 'idle', active: false, reason: 'disposed' });
        } finally { test.close(); }
      });
    }
  });
});
