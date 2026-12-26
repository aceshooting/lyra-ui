import { expect } from '@open-wc/testing';
import {
  groupSnapshotLimits,
  importJsonWithJsFallback,
  importLocaleJsonWithFallback,
  loadEmojiData,
  loadEmojiDataCached,
  loadEmojiDataOutcome,
  loadEmojiDataOutcomeCached,
  clearEmojiDataCache,
  resolveEmojiDataLocale,
  snapshotEmojiGroups,
} from './emoji-data-loader.js';
import type { EmojiPickerItem } from './emoji-types.js';

import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
beforeEach(() => rearmDevWarnings('lr-emoji-data:'));

afterEach(() => {
  clearEmojiDataCache();
});

it('resolves null and warns when the peer import rejects', async () => {
  const warnings: unknown[] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => warnings.push(args);
  try {
    const result = await loadEmojiData('en', () => Promise.reject(new Error('not installed')));
    expect(result).to.equal(null);
    expect(warnings.length).to.equal(1);
  } finally {
    console.warn = originalWarn;
  }
});

it('adapts a well-formed raw payload into EmojiPickerGroup[]', async () => {
  // Field names verified 2026-07-17 against the real published
  // `emoji-picker-element-data/en/emojibase/data.json` (fetched from unpkg): each entry uses `emoji`
  // (not `unicode`), plus `group`, `annotation`, `shortcodes`.
  const fakeRaw = [
    { emoji: '😀', group: 0, annotation: 'grinning face', shortcodes: ['grinning'] },
    { emoji: '🐶', group: 1, annotation: 'dog face', shortcodes: ['dog'] },
  ];
  const result = await loadEmojiData('en', () => Promise.resolve(fakeRaw));
  expect(result).to.not.equal(null);
  expect(result!.length).to.be.greaterThan(0);
  const allEmojis = result!.flatMap((g) => g.emojis);
  expect(allEmojis.some((e) => e.emoji === '😀' && e.name === 'grinning face')).to.be.true;
});

it('drops entries that do not provide every required identity field', async () => {
  const result = await loadEmojiData('en', () => Promise.resolve([
    { group: 0, annotation: 'missing glyph' },
    { emoji: '😀', annotation: 'missing group' },
    { emoji: '🐶', group: 3 },
    { emoji: '✅', group: 8, annotation: 'valid entry' },
  ]));

  expect(result).to.deep.equal([
    {
      key: '8',
      label: 'Symbols',
      emojis: [{ emoji: '✅', name: 'valid entry', shortcodes: undefined }],
    },
  ]);
});

it('unwraps a { default: [...] } module namespace, matching the real installed peer\'s JSON-import shape', async () => {
  // Verified against the real published `emoji-picker-element-data`: a dynamic import with JSON
  // import attributes resolves to a namespace object `{ default: [...] }`, not a bare array --
  // node -e "import('emoji-picker-element-data/en/emojibase/data.json',{with:{type:'json'}}).then(m=>console.log(Array.isArray(m), Array.isArray(m.default)))" -> "false true".
  const fakeModuleNamespace = {
    default: [{ emoji: '😀', group: 0, annotation: 'grinning face', shortcodes: ['grinning'] }],
  };
  const result = await loadEmojiData('en', () => Promise.resolve(fakeModuleNamespace));
  expect(result).to.not.equal(null);
  expect(result!.length).to.be.greaterThan(0);
  const allEmojis = result!.flatMap((g) => g.emojis);
  expect(allEmojis.some((e) => e.emoji === '😀' && e.name === 'grinning face')).to.be.true;
});

it('keeps localization metadata out of the public group result while retaining English labels', async () => {
  const fakeRaw = [
    { emoji: '😀', group: 0, annotation: 'grinning face' },
    { emoji: '🐶', group: 3, annotation: 'dog face' },
    { emoji: '🏳️', group: 9, annotation: 'white flag' },
  ];
  const result = await loadEmojiData('en', () => Promise.resolve(fakeRaw));
  expect(result!.every((group) => !('labelKey' in group))).to.be.true;
  expect(result!.map((g) => g.label)).to.deep.equal(['Smileys & Emotion', 'Animals & Nature', 'Flags']);
});

it('falls back to the bare numeric id for an unknown group id, leaving localization to the picker itself', async () => {
  // The loader has no `localize()` in scope (a plain module, not a component), so it must not bake
  // assembled English prose ("Group 42") into `label` for an id `GROUP_LABELS` doesn't recognize --
  // `<lr-emoji-picker>`'s own `groupLabel()` is what localizes an unrecognized built-in group id, via
  // the `emojiPickerGroupUnknown` DEFAULT_STRINGS key. See emoji-picker.test.ts for that coverage.
  const result = await loadEmojiData('en', () => Promise.resolve([{ emoji: '🛸', group: 42, annotation: 'flying saucer' }]));
  const group = result?.[0];
  if (!group) throw new Error('The unknown emoji group was not loaded.');
  expect('labelKey' in group).to.be.false;
  expect(group.label).to.equal('42');
});

it('fails closed (null + warning) for a malformed peer module, distinct from a genuinely empty one', async () => {
  const warnings: unknown[] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => warnings.push(args);
  try {
    // Neither a bare array nor a `{ default: [...] }` namespace -- e.g. a broken or spoofed peer.
    // Before the fix, this silently folded into `[]`, indistinguishable from a peer that legitimately
    // has no data.
    const result = await loadEmojiData('en', () => Promise.resolve({ notAnArray: true }));
    expect(result).to.equal(null);
    expect(warnings.length).to.equal(1);
  } finally {
    console.warn = originalWarn;
  }
});

it('resolves a genuinely empty array as [] rather than folding it into the malformed-module failure', async () => {
  const result = await loadEmojiData('en', () => Promise.resolve([]));
  expect(result === null).to.be.false;
  expect(result!.length).to.equal(0);
});

it('imports independently on repeated uncached loadEmojiData() calls', async () => {
  let callCount = 0;
  clearEmojiDataCache();
  // The uncached loader invokes its importer on every call. Shared in-flight caching belongs to
  // the separate loadEmojiDataCached() wrapper.
  const importFn = () => {
    callCount++;
    return Promise.resolve([]);
  };
  await loadEmojiData('en', importFn);
  await loadEmojiData('en', importFn);
  expect(callCount).to.equal(2); // loadEmojiData() itself is NOT cached -- only loadEmojiDataCached() is
});

describe('resolveEmojiDataLocale()', () => {
  it('resolves an exact, case-insensitive locale directory match', () => {
    expect(resolveEmojiDataLocale('fr')).to.equal('fr');
    expect(resolveEmojiDataLocale('FR')).to.equal('fr');
    expect(resolveEmojiDataLocale('En-GB')).to.equal('en-gb');
  });

  it('falls back to the base language when the full tag has no directory of its own', () => {
    expect(resolveEmojiDataLocale('fr-CA')).to.equal('fr');
    expect(resolveEmojiDataLocale('zh-Hans-CN')).to.equal('zh');
  });

  it('falls back to English where the peer ships no emojibase dataset for the language', () => {
    // pt and de exist in the peer only as CLDR data, which this loader cannot adapt; zh-Hant
    // falls back to its base language's (Simplified) dataset rather than to English.
    expect(resolveEmojiDataLocale('pt-BR')).to.equal('en');
    expect(resolveEmojiDataLocale('de')).to.equal('en');
    expect(resolveEmojiDataLocale('zh-Hant')).to.equal('zh');
  });

  it('falls back to English for a locale the peer does not ship at all', () => {
    expect(resolveEmojiDataLocale('xx-YY')).to.equal('en');
    expect(resolveEmojiDataLocale('')).to.equal('en');
  });
});

it('loads the emoji-picker-element-data locale directory matching the requested locale, not always English', async () => {
  const requested: string[] = [];
  const result = await loadEmojiData('fr', (resolvedLocale) => {
    requested.push(resolvedLocale);
    return Promise.resolve([{ emoji: '😀', group: 0, annotation: 'visage rieur' }]);
  });
  expect(requested).to.deep.equal(['fr']);
  expect(result!.flatMap((g) => g.emojis).some((item) => item.name === 'visage rieur')).to.be.true;
});

it('falls back to the English directory for a locale the peer does not ship', async () => {
  const requested: string[] = [];
  const result = await loadEmojiData('xx-YY', (resolvedLocale) => {
    requested.push(resolvedLocale);
    return Promise.resolve([{ emoji: '😀', group: 0, annotation: 'grinning face' }]);
  });
  expect(requested).to.deep.equal(['en']);
  expect(result!.flatMap((g) => g.emojis).some((item) => item.name === 'grinning face')).to.be.true;
});

describe('loadEmojiDataCached()', () => {
  it('single-flights concurrent calls for the same locale into one shared promise', async () => {
    const first = loadEmojiDataCached('en');
    const second = loadEmojiDataCached('en');
    // Same in-flight promise instance, not merely an equal eventual value -- proves the second
    // call never re-invoked the loader at all, rather than invoking it and happening to agree.
    expect(second).to.equal(first);
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(secondResult).to.equal(firstResult);
    expect(firstResult).to.not.equal(null);
  });

  it('keeps a separate cache entry per resolved locale instead of serving whichever locale loaded first', async () => {
    const en = await loadEmojiDataCached('en');
    const fr = await loadEmojiDataCached('fr');
    expect(en).to.not.equal(null);
    expect(fr).to.not.equal(null);
    expect(fr).to.not.equal(en);
    expect(fr!.flatMap((g) => g.emojis).some((item) => item.name === 'visage rieur')).to.be.true;
    // Repeating the first locale reuses its cached result rather than re-fetching.
    expect(await loadEmojiDataCached('en')).to.equal(en);
  });

  it('allows a fresh fetch after clearEmojiDataCache()', async () => {
    const first = await loadEmojiDataCached('en');
    clearEmojiDataCache();
    const second = await loadEmojiDataCached('en');
    expect(second).to.not.equal(first);
    expect(second).to.deep.equal(first);
  });
});

it('does not keep a failed load for the page lifetime', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    let attempts = 0;
    const importer = () =>
      ++attempts === 1
        ? Promise.reject(new Error('transient'))
        : Promise.resolve([{ emoji: '😀', group: 0, annotation: 'grinning face' }]);
    expect(await loadEmojiDataCached('en', importer)).to.equal(null);
    expect(await loadEmojiDataCached('en', importer)).to.not.equal(null);
    expect(attempts).to.equal(2);
  } finally {
    console.warn = originalWarn;
  }
});

describe('peer missing vs. peer failed', () => {
  async function captureWarnings(body: () => Promise<void>): Promise<string[]> {
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(String(args[0]));
    try {
      await body();
    } finally {
      console.warn = originalWarn;
    }
    return warnings;
  }
  const notInstalled = (): Promise<unknown> =>
    Promise.reject(Object.assign(new Error("Cannot find package 'emoji-picker-element-data'"), { code: 'ERR_MODULE_NOT_FOUND' }));

  it('reports a peer that is not installed as missing, with an install hint', async () => {
    let outcome: unknown;
    const warnings = await captureWarnings(async () => {
      outcome = await loadEmojiDataOutcome('en', notInstalled);
    });
    expect(outcome).to.deep.equal({ reason: 'missing' });
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('is not installed');
    expect(warnings[0]).to.contain('pnpm add emoji-picker-element-data');
  });

  it('reports an installed peer that fails to import as failed, without claiming it is missing', async () => {
    let outcome: unknown;
    const warnings = await captureWarnings(async () => {
      outcome = await loadEmojiDataOutcome('en', () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: x')));
    });
    expect(outcome).to.deep.equal({ reason: 'failed' });
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('could not be loaded or validated');
    expect(warnings[0]).to.not.contain('not installed');
  });

  it('reports an installed peer with the wrong module shape as failed', async () => {
    let outcome: unknown;
    const warnings = await captureWarnings(async () => {
      outcome = await loadEmojiDataOutcome('en', () => Promise.resolve({ notAnArray: true }));
    });
    expect(outcome).to.deep.equal({ reason: 'failed' });
    expect(warnings[0]).to.contain('could not be loaded or validated');
  });

  it('skips malformed entries and fails closed, never rejecting, on a hostile module', async () => {
    const groups = await loadEmojiDataOutcome('en', () => Promise.resolve([
      null, 7, 'entry',
      { emoji: 5, group: 0, annotation: 'numeric glyph' },
      { emoji: '😀', group: '0', annotation: 'string group' },
      { emoji: '😀', group: Number.NaN, annotation: 'unfinite group' },
      { emoji: '😀', group: 0, annotation: 9 },
      { emoji: '✅', group: 8, annotation: 'valid entry', shortcodes: ['check', 4] },
      { emoji: '🐶', group: 3, annotation: 'dog face', shortcodes: 'dog' },
    ]));
    expect(groups).to.deep.equal([
      { key: '3', label: 'Animals & Nature', emojis: [{ emoji: '🐶', name: 'dog face', shortcodes: undefined }] },
      { key: '8', label: 'Symbols', emojis: [{ emoji: '✅', name: 'valid entry', shortcodes: ['check'] }] },
    ]);
    const hostile = new Proxy({}, {
      get(_target, key) {
        if (key === 'default') throw new Error('hostile module');
        return undefined;
      },
    });
    let outcome: unknown;
    const warnings = await captureWarnings(async () => {
      outcome = await loadEmojiDataOutcome('en', () => Promise.resolve(hostile));
    });
    expect(outcome).to.deep.equal({ reason: 'failed' });
    expect(warnings.length).to.equal(1);
  });

  it('keeps loadEmojiData() resolving null for either failure', async () => {
    await captureWarnings(async () => {
      expect(await loadEmojiData('en', notInstalled)).to.equal(null);
      expect(await loadEmojiData('en', () => Promise.resolve({}))).to.equal(null);
    });
  });

  it('keeps a missing peer for the page: one import and one warning, for every locale', async () => {
    let calls = 0;
    const warnings = await captureWarnings(async () => {
      expect(await loadEmojiDataOutcomeCached('fr', () => (calls++, notInstalled()))).to.deep.equal({ reason: 'missing' });
      const again = await loadEmojiDataOutcomeCached('fr', () => (calls++, Promise.resolve([{ emoji: '😀', group: 0, annotation: 'x' }])));
      expect(again).to.deep.equal({ reason: 'missing' });
      expect(await loadEmojiDataCached('ja', () => (calls++, notInstalled()))).to.equal(null);
    });
    expect(calls).to.equal(1);
    expect(warnings.length).to.equal(1);
  });

  it('does not keep a failed load, so a later call imports again', async () => {
    let calls = 0;
    await captureWarnings(async () => {
      const failed = await loadEmojiDataOutcomeCached('fr', () => (calls++, Promise.reject(new TypeError('Failed to fetch dynamically imported module: x'))));
      expect(failed).to.deep.equal({ reason: 'failed' });
      const groups = await loadEmojiDataOutcomeCached('fr', () => (calls++, Promise.resolve([{ emoji: '😀', group: 0, annotation: 'x' }])));
      expect(Array.isArray(groups)).to.be.true;
    });
    expect(calls).to.equal(2);
  });

  it('falls back to a plain dynamic import when the JSON-attribute import rejects with a MIME/TypeError, but not when missing', async () => {
    const sample = { default: [{ emoji: '😀', group: 0, annotation: 'grinning face' }] };

    // Primary succeeds: fallback is never invoked.
    let fallbackCalls = 0;
    const direct = await importJsonWithJsFallback(
      () => Promise.resolve(sample),
      () => {
        fallbackCalls += 1;
        return Promise.resolve([]);
      },
    );
    expect(direct).to.equal(sample);
    expect(fallbackCalls).to.equal(0);

    // Primary fails with MIME/TypeError (e.g. dev server serving JSON as text/javascript): fallback succeeds.
    const mimeError = new TypeError(
      'Failed to load module script: Expected a JSON module script but the server responded with a MIME type of "text/javascript".',
    );
    const recovered = await loadEmojiDataOutcome('en', () =>
      importJsonWithJsFallback(
        () => Promise.reject(mimeError),
        () => {
          fallbackCalls += 1;
          return Promise.resolve(sample);
        },
      ),
    );
    expect(Array.isArray(recovered)).to.equal(true);
    expect(fallbackCalls).to.equal(1);

    // Primary fails with missing-peer error: fallback is skipped and missing reason is preserved.
    let missingOutcome: unknown;
    await captureWarnings(async () => {
      missingOutcome = await loadEmojiDataOutcome('en', () =>
        importJsonWithJsFallback(notInstalled, () => {
          fallbackCalls += 1;
          return Promise.resolve(sample);
        }),
      );
    });
    expect(missingOutcome).to.deep.equal({ reason: 'missing' });
    expect(fallbackCalls).to.equal(1);

    // Both primary and fallback fail: original failure propagates.
    let bothFailedOutcome: unknown;
    await captureWarnings(async () => {
      bothFailedOutcome = await loadEmojiDataOutcome('en', () =>
        importJsonWithJsFallback(
          () => Promise.reject(mimeError),
          () => Promise.reject(new Error('fallback also failed')),
        ),
      );
    });
    expect(bothFailedOutcome).to.deep.equal({ reason: 'failed' });
  });

  it('prefers the plain module import in browsers and falls back to JSON attributes only on non-missing failures', async () => {
    const sample = { default: [{ emoji: '😀', group: 0, annotation: 'grinning face' }] };
    let jsonCalls = 0;
    let moduleCalls = 0;

    // Browser-first succeeds via plain module import without invoking the JSON-attribute import.
    const browserDirect = await importLocaleJsonWithFallback(
      () => {
        jsonCalls += 1;
        return Promise.resolve([]);
      },
      () => {
        moduleCalls += 1;
        return Promise.resolve(sample);
      },
      false,
    );
    expect(browserDirect).to.equal(sample);
    expect([moduleCalls, jsonCalls]).to.deep.equal([1, 0]);

    // Missing peer short-circuits without trying the JSON-attribute fallback.
    let missingOutcome: unknown;
    await captureWarnings(async () => {
      missingOutcome = await loadEmojiDataOutcome('en', () =>
        importLocaleJsonWithFallback(
          () => {
            jsonCalls += 1;
            return Promise.resolve(sample);
          },
          notInstalled,
          false,
        ),
      );
    });
    expect(missingOutcome).to.deep.equal({ reason: 'missing' });
    expect(jsonCalls).to.equal(0);

    // Non-missing MIME error falls back to JSON-attribute import and recovers.
    const mimeError = new TypeError(
      'Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "application/json".',
    );
    const recovered = await importLocaleJsonWithFallback(
      () => {
        jsonCalls += 1;
        return Promise.resolve(sample);
      },
      () => Promise.reject(mimeError),
      false,
    );
    expect(recovered).to.equal(sample);
    expect(jsonCalls).to.equal(1);

    // When both fail, the original error propagates.
    let bothFailed: unknown;
    await captureWarnings(async () => {
      bothFailed = await loadEmojiDataOutcome('en', () =>
        importLocaleJsonWithFallback(
          () => Promise.reject(new Error('json failed')),
          () => Promise.reject(mimeError),
          false,
        ),
      );
    });
    expect(bothFailed).to.deep.equal({ reason: 'failed' });

    // Explicit Node/JSON-first mode delegates to importJsonWithJsFallback.
    const nodeDirect = await importLocaleJsonWithFallback(
      () => Promise.resolve(sample),
      () => Promise.reject(new Error('should not run')),
      true,
    );
    expect(nodeDirect).to.equal(sample);
  });
});

it('loads each bundled locale dataset through its own importer', async () => {
  for (const locale of ['en', 'en-gb', 'fr', 'ja', 'ru', 'sv', 'zh']) {
    const outcome = await loadEmojiDataOutcome(locale);
    expect(Array.isArray(outcome) && outcome.length > 0, locale).to.equal(true);
  }
  const fallback = await loadEmojiDataOutcome('tlh');
  expect(Array.isArray(fallback) && fallback.length > 0).to.equal(true);
});

it('keeps the string shortcodes of an emoji entry, including an empty shortcode list', async () => {
  const outcome = await loadEmojiDataOutcome('en', () => Promise.resolve([
    { emoji: 'x', annotation: 'x', group: 0, order: 1, shortcodes: ['one', 2, 'two'] },
    { emoji: 'y', annotation: 'y', group: 0, order: 2, shortcodes: [] },
  ]));
  expect(Array.isArray(outcome) && outcome[0]!.emojis[0]!.shortcodes).to.deep.equal(['one', 'two']);
  expect(Array.isArray(outcome) && outcome[0]!.emojis[1]!.shortcodes).to.deep.equal([]);
});

it('rejects hostile array lengths and reports snapshot admission limits accurately', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    for (const badLength of [-1, 1.5, 'not-a-number']) {
      const hostileArray = new Proxy([] as unknown[], {
        get(target, prop, receiver) {
          if (prop === 'length') return badLength;
          return Reflect.get(target, prop, receiver);
        },
      });
      const outcome = await loadEmojiDataOutcome('en', () => Promise.resolve(hostileArray));
      expect(outcome).to.deep.equal({ reason: 'failed' });
    }
  } finally {
    console.warn = originalWarn;
  }

  const badLengthArray = (lengthValue: unknown): unknown[] => new Proxy([] as unknown[], {
    get(target, prop, receiver) {
      if (prop === 'length') return lengthValue;
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwingLengthArray = new Proxy([] as unknown[], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('length blocked');
      return Reflect.get(target, prop, receiver);
    },
  });

  const emptyBadSource = snapshotEmojiGroups(badLengthArray(-1), new WeakMap(), new Map());
  expect(emptyBadSource).to.deep.equal([]);
  expect(groupSnapshotLimits.get(emptyBadSource)).to.equal(false);

  const emptyThrowingSource = snapshotEmojiGroups(throwingLengthArray, new WeakMap(), new Map());
  expect(emptyThrowingSource).to.deep.equal([]);
  expect(groupSnapshotLimits.get(emptyThrowingSource)).to.equal(false);

  const partial = snapshotEmojiGroups(
    [
      { key: 'bad-emojis', label: 'Bad', emojis: badLengthArray(-1) },
      {
        key: 'good',
        label: 'Good',
        emojis: [
          { emoji: '😀', name: 'bad shortcodes', shortcodes: badLengthArray(-1) },
          { emoji: '🎉', name: 'valid', shortcodes: ['party'] },
        ],
      },
    ],
    new WeakMap<object, EmojiPickerItem>(),
    new Map<EmojiPickerItem, EmojiPickerItem>(),
  );
  expect(partial.length).to.equal(1);
  expect(partial[0]!.emojis.map((item) => item.emoji)).to.deep.equal(['🎉']);

  const exactTwentyThousand = Array.from({ length: 20_000 }, (_, i) => ({ emoji: `e${i}`, name: `n${i}` }));
  const exactSnapshot = snapshotEmojiGroups(
    [{ key: 'all', label: 'All', emojis: exactTwentyThousand }],
    new WeakMap(),
    new Map(),
  );
  expect(groupSnapshotLimits.get(exactSnapshot)).to.equal(false);

  const overflowSnapshot = snapshotEmojiGroups(
    [
      { key: 'first', label: 'First', emojis: exactTwentyThousand },
      { key: 'second', label: 'Second', emojis: [{ emoji: '⭐', name: 'star' }] },
    ],
    new WeakMap(),
    new Map(),
  );
  expect(overflowSnapshot.length).to.equal(1);
  expect(groupSnapshotLimits.get(overflowSnapshot)).to.equal(true);

  const singleGroupOverflow = snapshotEmojiGroups(
    [{ key: 'over', label: 'Over', emojis: [...exactTwentyThousand, { emoji: '🔥', name: 'fire' }] }],
    new WeakMap(),
    new Map(),
  );
  expect(singleGroupOverflow[0]!.emojis.length).to.equal(20_000);
  expect(groupSnapshotLimits.get(singleGroupOverflow)).to.equal(true);

  const shortcodeOverflow = snapshotEmojiGroups(
    [{
      key: 'codes',
      label: 'Codes',
      emojis: [{
        emoji: '🎯',
        name: 'target',
        shortcodes: Array.from({ length: 65 }, (_, i) => `code_${i}`),
      }],
    }],
    new WeakMap(),
    new Map(),
  );
  expect(shortcodeOverflow[0]!.emojis[0]!.shortcodes?.length).to.equal(64);
  expect(groupSnapshotLimits.get(shortcodeOverflow)).to.equal(true);
});
