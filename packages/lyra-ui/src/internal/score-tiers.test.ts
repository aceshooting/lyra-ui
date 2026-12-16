import { expect } from '@open-wc/testing';
import { DEFAULT_SCORE_THRESHOLDS, resolveScoreTiers } from './score-tiers.js';

describe('resolveScoreTiers', () => {
  const defaults = { high: 0.75, medium: 0.5 };

  it('falls back to the defaults for a missing or partial input', () => {
    expect(resolveScoreTiers(defaults, undefined)).to.deep.equal(defaults);
    expect(resolveScoreTiers(defaults, { high: 0.9 })).to.deep.equal({ high: 0.9, medium: 0.5 });
  });

  it('ignores non-finite values', () => {
    expect(resolveScoreTiers(defaults, { high: Number.NaN, medium: Infinity })).to.deep.equal(defaults);
  });

  it('reorders an inverted pair so the high tier stays the larger bound', () => {
    expect(resolveScoreTiers(defaults, { high: 0.5, medium: 0.8 })).to.deep.equal({ high: 0.8, medium: 0.5 });
  });
});

describe('DEFAULT_SCORE_THRESHOLDS', () => {
  it('is the shared 0.75 / 0.5 boundary pair', () => {
    expect(DEFAULT_SCORE_THRESHOLDS).to.deep.equal({ high: 0.75, medium: 0.5 });
  });
});

describe('resolveScoreTiers hostile input', () => {
  const defaults = { high: 0.75, medium: 0.5 };

  it('falls back instead of throwing for revoked proxies and throwing getters', () => {
    const { proxy, revoke } = Proxy.revocable({ high: 0.9 }, {});
    revoke();
    expect(resolveScoreTiers(defaults, proxy)).to.deep.equal(defaults);
    const throwing = Object.defineProperty({ medium: 0.2 }, 'high', {
      enumerable: true,
      get(): number {
        throw new Error('hostile getter');
      },
    }) as { high: number; medium: number };
    expect(resolveScoreTiers(defaults, throwing)).to.deep.equal({ high: 0.75, medium: 0.2 });
  });
});
