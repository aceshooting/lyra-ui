import { expect, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { AvCueSourceController, isUnavailableSourceCue } from './av-player-cue-source-controller.js';
import type { LyraAvCueSource } from './av-cue-source.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';

const cue = { cueId: 'cue-0', start: 0, end: 1, text: 'Matching cue' };
function source(overrides: Partial<LyraAvCueSource> = {}): LyraAvCueSource {
  return { revision: 1, count: 1, getCue: () => cue,
    findCue: () => ({ index: 0, cue }),
    activeAt: () => ({ index: 0, cue, validFrom: 0, validUntil: 1 }),
    search: () => ({ count: 1, getMatch: () => ({ index: 0, cue }) }), ...overrides };
}
function setup(reveal: (index: number, current: () => boolean) => Promise<boolean>, callbacks: {
  changed?: () => void;
  activeChanged?: (cueId: string | null, index: number) => void;
  searchChanged?: (detail: LyraSearchChangeDetail) => void;
} = {}) {
  const controllers = new Set<ReactiveController>();
  const host = Object.assign(document.createElement('div'), {
    addController: (controller: ReactiveController) => controllers.add(controller),
    removeController: (controller: ReactiveController) => controllers.delete(controller),
    requestUpdate: () => {}, updateComplete: Promise.resolve(true),
  }) satisfies HTMLElement & ReactiveControllerHost;
  document.body.append(host);
  const control = new AvCueSourceController(host, { locale: () => 'en', changed: () => {},
    activeChanged: () => {}, searchChanged: () => {}, ...callbacks, reveal });
  return { control, dispose: () => { control.revoke(); host.remove(); controllers.forEach(controller => controller.hostDisconnected?.()); } };
}

for (const withdrawal of ['clear', 'rebind', 'revoke'] as const) {
  it(`does not announce a match retired by ${withdrawal} during the host update callback`, async () => {
    const changes: LyraSearchChangeDetail[] = [];
    let control: AvCueSourceController | undefined, armed = true;
    const test = setup(async () => true, {
      changed: () => {
        if (!armed || !control?.selected) return;
        armed = false;
        if (withdrawal === 'clear') control.clearSearch();
        else if (withdrawal === 'rebind') control.bind(source({ revision: 2 }), () => true);
        else control.revoke();
      },
      searchChanged: detail => { changes.push(detail); },
    });
    control = test.control;
    try {
      control.bind(source(), () => true);
      expect(await control.search('Matching', 'en')).to.equal(0);
      expect(armed).to.equal(false);
      expect(control.selected).to.equal(undefined);
      expect(control.searchUnavailable).to.equal(false);
      expect(changes.map(change => change.query)).to.deep.equal(withdrawal === 'clear' ? [''] : []);
      if (withdrawal === 'revoke') control.bind(source({ revision: 2 }), () => true);
      expect(await control.search('Matching', 'en')).to.equal(1);
      expect(control.selected?.cue.cueId).to.equal('cue-0');
      expect(changes.filter(change => change.query === 'Matching').length).to.equal(1);
    } finally { test.dispose(); }
  });
}

for (const replacement of ['navigation', 'search'] as const) {
  it(`preserves ${replacement} started by an aborted match callback`, async () => {
    const reveals: number[] = [];
    const test = setup(async index => { reveals.push(index); return true; });
    const location = (index: number) => ({ index, cue: { cueId: `cue-${index}`, start: index,
      end: index + 1, text: `Matching ${index}` } });
    let release: (() => void) | undefined, latest: Promise<boolean | number> | undefined, held = false;
    const provider = source({ count: 3, getCue: index => location(index).cue,
      search: query => ({ count: query === 'Matching 2' ? 1 : 3, getMatch: (ordinal, request) => {
        const index = query === 'Matching 2' ? 2 : ordinal;
        if (index !== 1 || held) return location(index);
        held = true;
        request.signal.addEventListener('abort', () => {
          latest = replacement === 'navigation' ? test.control.navigate(1) : test.control.search('Matching 2', 'en');
        }, { once: true });
        return new Promise(resolve => { release = () => resolve(location(index)); });
      } }),
    });
    try {
      test.control.bind(provider, () => true);
      expect(await test.control.search('Matching', 'en')).to.equal(3);
      const pending = test.control.navigate(1);
      await waitUntil(() => release !== undefined);
      expect(await test.control.navigate(-1)).to.equal(false);
      expect(await pending).to.equal(false);
      expect(latest !== undefined).to.equal(true);
      release!();
      expect(await latest).to.equal(replacement === 'navigation' ? true : 1);
      const index = replacement === 'navigation' ? 1 : 2;
      expect(test.control.selected?.index).to.equal(index);
      expect(reveals).to.deep.equal([0, index]);
      expect(test.control.searchLoading).to.equal(false);
      expect(test.control.searchUnavailable).to.equal(false);
    } finally { release?.(); test.dispose(); }
  });
}

it('fails closed on invalid source admission and rejects out-of-range public cue locations', async () => {
  const test = setup(async () => true);
  try {
    test.control.bind(source({ count: -1 }), () => true);
    expect(test.control.unavailable).to.equal(true);
    expect(test.control.count).to.equal(0);
    expect(await test.control.search('Matching', 'en')).to.equal(0);
    test.control.bind(source({ findCue: () => ({ index: 1, cue }),
      search: () => ({ count: 1, getMatch: () => ({ index: 1, cue }) }) }), () => true);
    expect(test.control.unavailable).to.equal(false);
    expect(test.control.count).to.equal(1);
    expect(await test.control.window.resolveKey('cue-0')).to.equal(null);
    expect(await test.control.search('Matching', 'en')).to.equal(0);
    expect(test.control.searchUnavailable).to.equal(true);
    expect(test.control.selected).to.equal(undefined);
  } finally { test.dispose(); }
});

it('reports an unavailable match when the provider cannot supply its advertised cue', async () => {
  const reveals: number[] = [];
  const test = setup(async index => { reveals.push(index); return true; });
  try {
    let reads = 0;
    test.control.bind(source({ getCue: () => { reads++; return null; } }), () => true);
    expect(await test.control.search('Matching', 'en')).to.equal(0);
    expect(reads).to.equal(1);
    expect(reveals).to.deep.equal([]);
    // One unavailable row is a row state, not a whole-transcript failure.
    expect(test.control.unavailable).to.equal(false);
    expect(test.control.searchUnavailable).to.equal(true);
    expect(test.control.searchLoading).to.equal(false);
    expect(test.control.selected).to.equal(undefined);
  } finally { test.dispose(); }
});

it('reports an unavailable match when the host refuses to reveal a supplied cue', async () => {
  const reveals: number[] = [];
  const test = setup(async (index, current) => { expect(current()).to.equal(true); reveals.push(index); return false; });
  try {
    test.control.bind(source(), () => true);
    expect(await test.control.search('Matching', 'en')).to.equal(0);
    expect(reveals).to.deep.equal([0]);
    expect(test.control.unavailable).to.equal(false);
    expect(test.control.searchUnavailable).to.equal(true);
    expect(test.control.searchLoading).to.equal(false);
    expect(test.control.selected).to.equal(undefined);
    expect(await test.control.navigate(1)).to.equal(false);
  } finally { test.dispose(); }
});


for (const withdrawal of ['clear', 'rebind', 'revoke'] as const) {
  for (const outcome of ['available', 'unavailable', 'rejected'] as const) {
    it(`ignores a late ${outcome} reveal after ${withdrawal} and lets a fresh search recover`, async () => {
      let finish: (() => void) | undefined, authoritative: (() => boolean) | undefined;
      let reveals = 0;
      const test = setup(async (_index, current) => {
        if (++reveals > 1) return true;
        authoritative = current;
        return new Promise<boolean>((resolve, reject) => {
          finish = outcome === 'rejected' ? () => reject(new Error('Obsolete reveal failure')) : () => resolve(outcome === 'available');
        });
      });
      try {
        test.control.bind(source(), () => true);
        const pending = test.control.search('Matching', 'en');
        await waitUntil(() => finish !== undefined, 'the first search must reach host reveal');
        expect(authoritative?.()).to.equal(true);
        if (withdrawal === 'clear') expect(await test.control.search('', 'en')).to.equal(0);
        else if (withdrawal === 'rebind') test.control.bind(source({ revision: 2 }), () => true);
        else test.control.revoke();
        expect(await pending).to.equal(0);
        expect(authoritative?.()).to.equal(false);
        expect(test.control.searchLoading).to.equal(false);
        expect(test.control.searchUnavailable).to.equal(false);
        expect(test.control.selected).to.equal(undefined);
        finish!();
        if (withdrawal === 'revoke') test.control.bind(source({ revision: 2 }), () => true);
        expect(await test.control.search('Matching', 'en')).to.equal(1);
        expect(test.control.selected?.cue.cueId).to.equal('cue-0');
        expect(test.control.searchUnavailable).to.equal(false);
        expect(test.control.searchLoading).to.equal(false);
        expect(reveals).to.equal(2);
      } finally { finish?.(); test.dispose(); }
    });
  }
}

for (const withdrawal of ['rebind', 'revoke'] as const) {
  for (const outcome of ['available', 'unavailable', 'rejected'] as const) {
    it(`ignores a late ${outcome} cue read after ${withdrawal} without revealing the retired search`, async () => {
      let finish: (() => void) | undefined, signal: AbortSignal | undefined;
      const reveals: number[] = [], changes: LyraSearchChangeDetail[] = [];
      const test = setup(async index => { reveals.push(index); return true; }, {
        searchChanged: detail => { changes.push(detail); },
      });
      try {
        test.control.bind(source({ getCue: (_index, request) => {
          signal = request.signal;
          return new Promise((resolve, reject) => {
            finish = outcome === 'rejected' ? () => reject(new Error('Retired cue read failed'))
              : () => resolve(outcome === 'available' ? cue : null);
          });
        } }), () => true);
        const pending = test.control.search('Matching', 'en');
        await waitUntil(() => finish !== undefined, 'the first match must request its cue row');
        if (withdrawal === 'revoke') test.control.revoke();
        else test.control.bind(source({ revision: 2 }), () => true);
        expect(await pending).to.equal(0);
        expect(signal?.aborted).to.equal(true);
        expect(reveals).to.deep.equal([]);
        expect(changes.length).to.equal(0);
        expect(test.control.selected).to.equal(undefined);
        if (withdrawal === 'revoke') test.control.bind(source({ revision: 2 }), () => true);
        const recovery = test.control.search('Matching', 'en');
        finish!();
        expect(await recovery).to.equal(1);
        expect(test.control.selected?.cue.cueId).to.equal('cue-0');
        expect(reveals).to.deep.equal([0]);
        expect(changes.map(detail => detail.matchCount)).to.deep.equal([1]);
        expect(test.control.unavailable).to.equal(false);
        expect(test.control.searchUnavailable).to.equal(false);
        expect(test.control.searchLoading).to.equal(false);
      } finally { finish?.(); test.dispose(); }
    });
  }

  it(`keeps a rejected active-cue lookup after ${withdrawal} from clearing the new source`, async () => {
    let reject: ((reason: Error) => void) | undefined, signal: AbortSignal | undefined;
    const changes: [string | null, number][] = [];
    const test = setup(async () => true, { activeChanged: (id, index) => { changes.push([id, index]); } });
    try {
      test.control.bind(source({ activeAt: (_time, request) => {
        signal = request.signal;
        return new Promise((_resolve, fail) => { reject = fail; });
      } }), () => true);
      test.control.updateTime(0);
      await waitUntil(() => reject !== undefined, 'the old source must receive the active-cue request');
      if (withdrawal === 'revoke') test.control.revoke();
      test.control.bind(source({ revision: 2 }), () => true);
      expect(signal?.aborted).to.equal(true);
      test.control.updateTime(0);
      reject!(new Error('Retired active cue failed'));
      await waitUntil(() => test.control.active?.cue.cueId === 'cue-0');
      expect(changes).to.deep.equal([['cue-0', 0]]);
      expect(test.control.unavailable).to.equal(false);
      expect(test.control.count).to.equal(1);
    } finally { reject?.(new Error('Dispose pending active cue')); test.dispose(); }
  });
}

it('keeps a replacement transcript search available when the previous provider rejects late', async () => {
  const queries: string[] = [];
  const test = setup(async () => true, { searchChanged: detail => { queries.push(detail.query); } });
  let rejectOld: ((error: Error) => void) | undefined;
  try {
    test.control.bind(source({ search: query => query === 'Old'
      ? new Promise((_resolve, reject) => { rejectOld = reject; })
      : { count: 1, getMatch: () => ({ index: 0, cue }) } }), () => true);
    const old = test.control.search('Old', 'en');
    await waitUntil(() => rejectOld !== undefined);
    const next = test.control.search('Matching', 'en');
    expect(await old).to.equal(0);
    expect(await test.control.navigate(1)).to.equal(false);
    rejectOld!(new Error('Retired query'));
    expect(await next).to.equal(1);
    expect(test.control.selected?.cue.cueId).to.equal('cue-0');
    expect(test.control.searchUnavailable).to.equal(false);
    expect(queries).to.deep.equal(['Matching']);
  } finally { test.dispose(); }
});

describe('per-row cue availability', () => {
  const cueAt = (index: number) => ({ cueId: `cue-${index}`, start: index, end: index + 1, text: `Cue ${index}` });

  it('keeps the rest of a page when one getCue reply is null', async () => {
    const test = setup(async () => true);
    try {
      test.control.bind(source({ count: 3, getCue: index => index === 1 ? null : cueAt(index) }), () => true);
      expect(await test.control.window.ensure(0)).to.equal(true);
      const slots = [0, 1, 2].map(index => test.control.window.source.itemAt(index));
      expect(slots.map(slot => slot.state)).to.deep.equal(['ready', 'ready', 'ready']);
      const values = slots.map(slot => slot.state === 'ready' ? slot.value : undefined);
      expect(values.map(value => value !== undefined && isUnavailableSourceCue(value))).to.deep.equal([false, true, false]);
      expect(values[2] && !isUnavailableSourceCue(values[2]) ? values[2].cueId : '').to.equal('cue-2');
      expect(test.control.unavailable).to.equal(false);
      expect(test.control.window.source.indexOfKey!('cue-2')).to.equal(2);
    } finally { test.dispose(); }
  });

  it('clears a failed-page banner after a later healthy page read', async () => {
    const test = setup(async () => true);
    try {
      test.control.bind(source({ count: 40, getCue: index => {
        if (index < 32) throw new Error('page unavailable');
        return cueAt(index);
      } }), () => true);
      expect(await test.control.window.ensure(0)).to.equal(false);
      expect(test.control.unavailable).to.equal(true);
      expect(await test.control.window.ensure(32)).to.equal(true);
      expect(test.control.unavailable).to.equal(false);
    } finally { test.dispose(); }
  });
});

describe('reentrant abort and microtask cancellation boundaries', () => {
  it('stops bind and discontinuity time updates when an abort listener revokes or disconnects', async () => {
    const test1 = setup(async () => true);
    try {
      let armed = false;
      test1.control.bind(source({
        activeAt: (_time, request) => {
          request.signal.addEventListener('abort', () => { test1.control.revoke(); }, { once: true });
          armed = true;
          return new Promise(() => {});
        },
      }), () => true);
      test1.control.updateTime(0);
      await waitUntil(() => armed);
      test1.control.bind(source({ revision: 2 }), () => true);
      expect(test1.control.count).to.equal(0);
    } finally { test1.dispose(); }

    const test2 = setup(async () => true);
    try {
      let armed = false;
      test2.control.bind(source({
        getCue: (_index, request) => {
          request.signal.addEventListener('abort', () => { test2.control.revoke(); }, { once: true });
          armed = true;
          return new Promise(() => {});
        },
      }), () => true);
      void test2.control.window.ensure(0);
      await waitUntil(() => armed);
      test2.control.bind(source({ revision: 2 }), () => true);
      expect(test2.control.count).to.equal(0);
    } finally { test2.dispose(); }

    const test3 = setup(async () => true);
    try {
      let armed = false;
      let calls = 0;
      const reboundTimes: number[] = [];
      let signal: AbortSignal | undefined;
      let resolveFirst: ((value: { index: number; cue: typeof cue; validFrom: number; validUntil: number }) => void) | undefined;
      test3.control.bind(source({
        activeAt: (_time, request) => {
          calls += 1;
          signal = request.signal;
          request.signal.addEventListener('abort', () => {
            test3.control.revoke();
            test3.control.bind(source({
              revision: 2,
              activeAt: (time) => {
                reboundTimes.push(time);
                return { index: 0, cue, validFrom: 0, validUntil: 1 };
              },
            }), () => true);
            test3.control.updateTime(0.5);
          }, { once: true });
          armed = true;
          return new Promise((resolve) => { resolveFirst = resolve; });
        },
      }), () => true);
      test3.control.updateTime(0);
      await waitUntil(() => armed);
      test3.control.updateTime(5, true);
      expect(signal?.aborted).to.equal(true);
      // Release the aborted first promise; the discontinuity must not clobber the rebound source's desired time 0.5.
      resolveFirst!({ index: 0, cue, validFrom: 0, validUntil: 1 });
      await waitUntil(() => reboundTimes.length === 1 && test3.control.active?.cue.cueId === 'cue-0', 'rebound active lookup lost');
      expect(reboundTimes).to.deep.equal([0.5]);
      expect(calls).to.equal(1);
    } finally { test3.dispose(); }
  });

  it('skips active, search, and match provider calls canceled between pump start and dispatch, and guards navigate', async () => {
    let activeCalls = 0;
    let searchCalls = 0;
    let matchCalls = 0;
    const test = setup(async () => true);
    const secondCue = { cueId: 'cue-1', start: 1, end: 2, text: 'Matching second' };
    try {
      test.control.bind(source({
        count: 2,
        getCue: (index) => (index === 0 ? cue : secondCue),
        activeAt: () => { activeCalls += 1; return { index: 0, cue, validFrom: 0, validUntil: 1 }; },
        search: (query) => {
          if (query === 'empty') return { count: 0, getMatch: () => ({ index: 0, cue }) };
          if (query === 'cancel-search') {
            searchCalls += 1;
            return { count: 1, getMatch: () => ({ index: 0, cue }) };
          }
          return {
            count: 2,
            getMatch: (ordinal) => {
              if (ordinal === 1) matchCalls += 1;
              return ordinal === 0 ? { index: 0, cue } : { index: 1, cue: secondCue };
            },
          };
        },
      }), () => true);

      // Cancel active lookup right after pump() begins, before Promise.resolve().then runs activeAt().
      test.control.updateTime(0);
      queueMicrotask(() => { test.control.resetActive(); });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      expect(activeCalls).to.equal(0);

      // Cancel search right after pumpSearch() begins, before Promise.resolve().then runs search().
      const canceledSearch = test.control.search('cancel-search', 'en');
      queueMicrotask(() => { test.control.clearSearch(); });
      expect(await canceledSearch).to.equal(0);
      expect(searchCalls).to.equal(0);

      // Zero-count search refuses navigate(1).
      expect(await test.control.search('empty', 'en')).to.equal(0);
      expect(await test.control.navigate(1)).to.equal(false);

      expect(await test.control.search('Matching', 'en')).to.equal(2);
      // Let the first match release its slot so the next lookup starts before cancellation.
      await new Promise<void>((resolve) => queueMicrotask(resolve));
      const canceledNav = test.control.navigate(1);
      queueMicrotask(() => { test.control.clearSearch(); });
      expect(await canceledNav).to.equal(false);
      expect(matchCalls).to.equal(0);
    } finally { test.dispose(); }
  });

  it('aborts match completion if revoked just as window.ensure resolves true', async () => {
    let failFirst = true;
    let revokeOnRecovery = false;
    let reveals = 0;
    let control: AvCueSourceController | undefined;
    const test = setup(async () => { reveals += 1; return true; }, {
      changed: () => {
        if (revokeOnRecovery && control && !control.unavailable) {
          revokeOnRecovery = false;
          control.revoke();
        }
      },
    });
    control = test.control;
    try {
      control.bind(source({
        getCue: () => {
          if (failFirst) { failFirst = false; throw new Error('Initial page failure'); }
          return cue;
        },
      }), () => true);
      expect(await control.window.ensure(0)).to.equal(false);
      expect(control.unavailable).to.equal(true);
      revokeOnRecovery = true;
      expect(await control.search('Matching', 'en')).to.equal(0);
      expect(revokeOnRecovery).to.equal(false);
      expect(reveals).to.equal(0);
    } finally { test.dispose(); }
  });
});
