import { expect, nextFrame, waitUntil } from '@open-wc/testing';
import {
  __setAnchoredOverlayRuntimeLoaderForTesting,
  awaitPopupAnimations,
  deferredPlace,
  deferredPlaceReady,
  deferredPlaceSession,
  deferredTrackRect,
  loadAnchoredOverlayRuntime,
  type AnchoredOverlayRuntime,
  type DeferredPlacementSession,
} from './anchored-overlay-runtime.js';

afterEach(() => __setAnchoredOverlayRuntimeLoaderForTesting(undefined));

const deferredPlaceLean = (...[anchor, popup, options]: Parameters<typeof deferredPlaceReady>): (() => void) =>
  deferredPlace(anchor, popup, options, () => undefined);

for (const [name, place] of [['lean', deferredPlaceLean], ['ready', deferredPlaceReady]] as const) {
  it(`releases ${name} placement when its first callback disposes it during setup`, async () => {
    let starts = 0, stops = 0;
    __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
      place: (_anchor, _popup, options = {}) => {
        starts++;
        options.onPlaced?.({ placement: 'bottom' });
        return () => { stops++; };
      },
      trackRect: () => () => undefined,
    }));
    const popup = document.createElement('div');
    popup.style.visibility = 'visible';
    const dispose = place(document.createElement('button'), popup, { onPlaced: () => dispose() });
    try {
      await waitUntil(() => starts === 1, 'placement did not start');
      expect(stops, 'disposing during setup releases the returned subscription').to.equal(1);
      expect(popup.style.visibility).to.equal('visible');
      dispose();
      expect(stops, 'repeated disposal does not release twice').to.equal(1);
    } finally { dispose(); }
  });
}

it('releases rect tracking when the initial rect callback disposes it during setup', async () => {
  let starts = 0, stops = 0;
  __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
    place: () => () => undefined,
    trackRect: (_target, onUpdate) => {
      starts++;
      onUpdate(new DOMRect(10, 20, 30, 40));
      return () => { stops++; };
    },
  }));
  const dispose = deferredTrackRect(document.createElement('button'), () => dispose());
  try {
    await waitUntil(() => starts === 1, 'rect tracking did not start');
    expect(stops, 'disposing from the initial rect releases native observers').to.equal(1);
    dispose();
    expect(stops).to.equal(1);
  } finally { dispose(); }
});

it('releases rect tracking once when native cleanup reenters disposal', async () => {
  let starts = 0, stops = 0;
  __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
    place: () => () => undefined,
    trackRect: () => {
      starts++;
      return () => { if (++stops === 1) dispose(); };
    },
  }));
  const dispose = deferredTrackRect(document.createElement('button'), () => undefined);
  try {
    await waitUntil(() => starts === 1, 'rect tracking did not start');
    dispose();
    expect(stops).to.equal(1);
    dispose();
    expect(stops).to.equal(1);
  } finally { dispose(); }
});

for (const retained of [false, true]) {
  for (const resumeImmediately of [false, true]) {
    it(`refreshes ${retained ? 'retained' : 'legacy'} geometry invalidated during setup${resumeImmediately ? ' with immediate resume' : ''}`, async () => {
      let starts = 0, stops = 0, updates = 0, invalidations = 0, publications = 0;
      const callbacks: (() => void)[] = [];
      const start: NonNullable<AnchoredOverlayRuntime['placeSession']> = (_anchor, _popup, options = {}) => {
        starts++;
        const publish = () => options.onPlaced?.({ placement: 'bottom' });
        callbacks.push(publish);
        publish();
        return Object.assign(() => { stops++; }, {
          isActive: () => true,
          invalidate() { invalidations++; },
          update() { updates++; publish(); },
        });
      };
      __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
        place: start,
        ...(retained ? { placeSession: start } : {}),
        trackRect: () => () => undefined,
      }));
      const popup = document.createElement('div');
      popup.style.visibility = 'visible';
      const operation: DeferredPlacementSession = deferredPlaceSession(document.createElement('button'), popup, {
        onPlaced: () => {
          publications++;
          if (publications !== 1) return;
          operation.invalidate();
          if (resumeImmediately) operation.update();
        },
      });
      try {
        expect(await operation.ready).to.equal(true);
        if (!resumeImmediately) {
          callbacks[0]!();
          expect(publications, 'an invalidated session cannot publish before new geometry').to.equal(1);
          operation.update();
        }
        expect(starts).to.equal(retained ? 1 : 2);
        expect(stops).to.equal(retained ? 0 : 1);
        expect(invalidations).to.equal(retained ? 1 : 0);
        expect(updates).to.equal(retained ? 1 : 0);
        expect(publications).to.equal(2);
        expect(operation.isActive()).to.equal(true);
        expect(popup.style.visibility).to.equal('visible');
        operation();
        operation.invalidate(); operation.update();
        callbacks.at(-1)!();
        expect(stops).to.equal(retained ? 1 : 2);
        expect(publications, 'retired callbacks cannot publish').to.equal(2);
        expect(operation.isActive()).to.equal(false);
      } finally { operation(); }
    });
  }
}

for (const [name, place] of [['lean', deferredPlaceLean], ['ready', deferredPlaceReady], ['session', deferredPlaceSession]] as const) {
  it(`keeps a conceal that ${name} placement cleanup starts re-entrantly`, async () => {
    let started = 0;
    let next: (() => void) | undefined;
    const popup = document.createElement('div');
    popup.style.visibility = 'visible';
    __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
      place: () => {
        started++;
        return () => { next ??= deferredPlace(document.createElement('button'), popup, undefined, () => undefined); };
      },
      trackRect: () => () => undefined,
    }));
    const dispose = place(document.createElement('button'), popup);
    try {
      await waitUntil(() => started === 1, 'placement did not start');
      dispose();
      expect([popup.style.visibility, popup.style.getPropertyPriority('visibility')]).to.deep.equal(['hidden', 'important']);
    } finally {
      dispose();
      next?.();
    }
    expect(popup.style.visibility).to.equal('visible');
  });
}

it('leaves a visibility another owner wrote while the placement was pending', () => {
  const popup = document.createElement('div');
  const dispose = deferredPlaceReady(document.createElement('button'), popup, {});
  expect(popup.style.visibility).to.equal('hidden');
  popup.style.setProperty('visibility', 'collapse');
  dispose();
  expect(popup.style.visibility).to.equal('collapse');
});

it('throws a placement failure to the update() that retried it and reports it as not placed', async () => {
  __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
    place: () => { throw new Error('No geometry'); }, trackRect: () => () => undefined,
  }));
  const session = deferredPlaceSession(document.createElement('button'), document.createElement('div'), {});
  try {
    session.invalidate();
    await loadAnchoredOverlayRuntime();
    await Promise.resolve();
    expect(() => session.update()).to.throw('No geometry');
    expect(await session.ready).to.equal(false);
    expect(session.isActive()).to.equal(false);
  } finally { session(); }
});

it('waits for an animation whose timing cannot be read, but not for an endless one', async () => {
  const popup = document.createElement('div');
  let finish!: () => void;
  const finished = new Promise<void>(resolve => { finish = resolve; });
  const unreadable = { effect: { getComputedTiming() { throw new Error('Detached'); } }, finished };
  const endless = { effect: { getComputedTiming: () => ({ endTime: Infinity }) }, finished: new Promise(() => {}) };
  popup.getAnimations = () => [unreadable, endless] as unknown as Animation[];
  document.body.append(popup);
  try {
    let settled = false;
    const waiting = awaitPopupAnimations(popup, () => popup, () => true).then(value => { settled = true; return value; });
    await nextFrame();
    await nextFrame();
    expect(settled).to.equal(false);
    finish();
    expect(await waiting).to.equal(true);
  } finally { popup.remove(); }
});
