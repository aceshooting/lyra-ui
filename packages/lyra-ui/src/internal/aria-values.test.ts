import { expect } from '@open-wc/testing';
import { isAriaTrue, validAriaCurrent, validAriaPressed } from './aria-values.js';
import { isAriaTrue as visibilityIsAriaTrue } from './accessibility-visibility.js';

describe('aria-values', () => {
  it('reads an ASCII case-insensitive, trimmed true token', () => {
    expect(isAriaTrue('true')).to.equal(true);
    expect(isAriaTrue(' TRUE ')).to.equal(true);
    expect(isAriaTrue('false')).to.equal(false);
    expect(isAriaTrue('')).to.equal(false);
    expect(isAriaTrue(null)).to.equal(false);
  });

  it('stays the same function the accessibility-visibility module exports', () => {
    expect(visibilityIsAriaTrue === isAriaTrue).to.equal(true);
  });

  it('validates aria-pressed with property precedence over raw host attributes', () => {
    expect(validAriaPressed('false', 'mixed')).to.equal('mixed');
    expect(validAriaPressed('false', true)).to.equal('true');
    expect(validAriaPressed('true', false)).to.equal('false');
    expect(validAriaPressed('true', null)).to.equal('true');
    expect(validAriaPressed('false', undefined)).to.equal('false');
    expect(validAriaPressed('mixed')).to.equal('mixed');
    expect(validAriaPressed('invalid')).to.equal(undefined);
    expect(validAriaPressed(null)).to.equal(undefined);
  });

  it('validates aria-current against the WAI-ARIA token set', () => {
    for (const token of ['page', 'step', 'location', 'date', 'time', 'true', 'false']) {
      expect(validAriaCurrent(token)).to.equal(token);
    }
    expect(validAriaCurrent('other')).to.equal(undefined);
    expect(validAriaCurrent('')).to.equal(undefined);
    expect(validAriaCurrent(null)).to.equal(undefined);
  });
});
