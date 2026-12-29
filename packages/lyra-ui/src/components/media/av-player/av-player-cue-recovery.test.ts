import { aTimeout, expect, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { AvCueSourceController } from './av-player-cue-source-controller.js';
import type { LyraAvCueSource } from './av-cue-source.js';
import type { LyraAvCue } from './av-metadata.js';

const cue = (index = 0): LyraAvCue => ({ cueId: `cue-${index}`, start: index * 10, end: index * 10 + 10, text: `Matching cue ${index}` });
const location = (index: number): { index: number; cue: LyraAvCue } => ({ index, cue: cue(index) });

function source(overrides: Partial<LyraAvCueSource> = {}): LyraAvCueSource {
  return {
    revision: 1, count: 64, getCue: (index) => cue(index), findCue: (id) => location(Number(id.slice(4))),
    activeAt: (time) => { const index = Math.floor(time / 10); return { ...location(index), validFrom: index * 10, validUntil: index * 10 + 10 }; },
    search: () => ({ count: 2, getMatch: (ordinal) => location(ordinal) }),
    ...overrides,
  };
}

function setup(reveal: () => Promise<boolean> = async () => true) {
  const controllers = new Set<ReactiveController>();
  const active: (string | null)[] = [];
  const searches: string[] = [];
  const host = Object.assign(document.createElement('div'), {
    addController: (value: ReactiveController) => controllers.add(value), removeController: (value: ReactiveController) => controllers.delete(value),
    requestUpdate: () => {}, updateComplete: Promise.resolve(true),
  }) satisfies HTMLElement & ReactiveControllerHost;
  document.body.append(host);
  const control = new AvCueSourceController(host, { locale: () => 'en', changed: () => {},
    activeChanged: (id) => active.push(id), searchChanged: (detail) => searches.push(`${detail.query}:${detail.matchCount}`), reveal });
  return { control, host, active, searches, dispose: () => { control.revoke(); host.remove(); controllers.forEach((value) => value.hostDisconnected?.()); } };
}

describe('av cue source recovery', () => {
  it('keeps the current cue when playback returns before a pending cue arrives, and asks once per time', async () => {
    const test = setup();
    const asked: number[] = [];
    let release: (() => void) | undefined;
    const base = source();
    try {
      test.control.bind(source({ activeAt: (time, request) => {
        asked.push(time);
        if (time !== 25) return base.activeAt(time, request);
        return new Promise((resolve) => { release = () => resolve(base.activeAt(time, request)); });
      } }), () => true);
      test.control.updateTime(1);
      await waitUntil(() => test.control.active?.cue.cueId === 'cue-0');
      test.control.updateTime(25);
      test.control.updateTime(25);
      await waitUntil(() => release !== undefined);
      test.control.updateTime(5);
      release!();
      await Promise.resolve();
      test.control.updateTime(Number.NaN);
      test.control.updateTime(-1);
      test.control.updateTime(11);
      await waitUntil(() => test.control.active?.cue.cueId === 'cue-1');
      expect(asked).to.deep.equal([1, 25, 11]);
      expect(test.active).to.deep.equal(['cue-0', 'cue-1']);
    } finally { test.dispose(); }
  });

  it('asks again after a seek even inside the interval it already knows', async () => {
    const test = setup();
    const asked: number[] = [];
    const base = source();
    try {
      test.control.bind(source({ activeAt: (time, request) => { asked.push(time); return base.activeAt(time, request); } }), () => true);
      test.control.updateTime(1);
      await waitUntil(() => test.control.active !== undefined);
      test.control.updateTime(2);
      test.control.updateTime(3, true);
      await waitUntil(() => asked.length === 2);
      expect(asked).to.deep.equal([1, 3]);
    } finally { test.dispose(); }
  });

  it('rejects an active reply whose text contradicts the transcript row already shown', async () => {
    const test = setup();
    try {
      test.control.bind(source({ activeAt: () => ({ index: 0, cue: { ...cue(), text: 'Changed' }, validFrom: 0, validUntil: 10 }) }), () => true);
      expect(await test.control.window.ensure(0)).to.equal(true);
      test.control.updateTime(1);
      await waitUntil(() => test.control.unavailable);
      expect(test.control.active).to.equal(undefined);
      expect(test.active).to.deep.equal([null]);
    } finally { test.dispose(); }
  });

  it('reports a match whose transcript page cannot be read, then searches again', async () => {
    const test = setup();
    let broken = true;
    try {
      test.control.bind(source({ getCue: (index) => { if (broken) throw new Error('offline'); return cue(index); } }), () => true);
      expect(await test.control.search('Matching', 'en')).to.equal(0);
      expect(test.control.searchUnavailable).to.equal(true);
      expect(await test.control.navigate(1)).to.equal(false);
      broken = false;
      test.control.bind(source({ revision: 2 }), () => true);
      expect(await test.control.search('Matching', 'en')).to.equal(2);
      expect(test.searches.at(-1)).to.equal('Matching:2');
    } finally { test.dispose(); }
  });

  it('wraps navigation, reports an empty result and answers nothing once detached', async () => {
    const test = setup();
    try {
      expect(await test.control.navigate(1)).to.equal(false);
      test.control.bind(source({ search: (query) => ({ count: query === 'none' ? 0 : 2, getMatch: (ordinal) => location(ordinal) }) }), () => true);
      expect(await test.control.search('Matching', 'en')).to.equal(2);
      expect(await test.control.navigate(-1)).to.equal(true);
      expect(test.control.selected?.index).to.equal(1);
      expect(await test.control.navigate(1)).to.equal(true);
      expect(test.control.selected?.index).to.equal(0);
      expect(await test.control.search('none', 'en')).to.equal(0);
      expect(await test.control.navigate(1)).to.equal(false);
      test.host.remove();
      expect(await test.control.search('Matching', 'en')).to.equal(0);
      test.control.updateTime(1);
      expect(test.control.active).to.equal(undefined);
    } finally { test.dispose(); }
  });
});

for (const failure of ['rejected', 'malformed'] as const) {
  it(`clears the stale cue after a slow ${failure} answer and retries only for new times`, async () => {
    const test = setup();
    const base = source();
    const asked: number[] = [];
    let unavailableBeforeRetry = false;
    let release: (() => void) | undefined;
    try {
      test.control.bind(source({ activeAt: (time, request) => {
        asked.push(time);
        if (time === 11) return new Promise((resolve, reject) => {
          release = () => failure === 'rejected' ? reject(new Error('offline'))
            : resolve({ index: null, cue: null, validFrom: 0, validUntil: 1 });
        });
        if (time === 12) {
          unavailableBeforeRetry = test.control.unavailable && !test.control.active;
          throw new Error('offline');
        }
        return base.activeAt(time, request);
      } }), () => true);
      test.control.updateTime(1);
      await waitUntil(() => test.control.active !== undefined);
      test.control.updateTime(11);
      await waitUntil(() => release !== undefined);
      test.control.updateTime(12);
      release!();
      await waitUntil(() => asked.length === 3 && test.control.unavailable);
      expect(unavailableBeforeRetry).to.equal(true);
      expect(test.control.active).to.equal(undefined);
      test.control.updateTime(12);
      await aTimeout(0);
      test.control.updateTime(13);
      await waitUntil(() => test.control.active?.index === 1);
      expect(test.control.unavailable).to.equal(false);
      expect(asked).to.deep.equal([1, 11, 12, 13]);
    } finally { test.dispose(); }
  });
}
