import { expect, fixture } from '@open-wc/testing';
import {
  lengthLimitConverter,
  lengthValidityFlags,
  lengthValidityMessage,
  lengthViolations,
  normalizeLengthLimit,
} from './length-constraints.js';
import '../components/lr-input.js';
import '../components/lr-textarea.js';
import '../components/lr-code-editor.js';
import '../components/lr-chat-composer.js';
import '../components/lr-prompt-input.js';

it('reports no violation when neither limit is set, however long the value', () => {
  const long = 'x'.repeat(5000);
  expect(lengthViolations(long, undefined, undefined)).to.deep.equal({ tooShort: false, tooLong: false });
  expect(lengthViolations('', undefined, undefined)).to.deep.equal({ tooShort: false, tooLong: false });
});

it('flags a value longer than maxlength, and treats exactly maxlength as valid', () => {
  expect(lengthViolations('abcd', undefined, 3).tooLong).to.equal(true);
  expect(lengthViolations('abc', undefined, 3).tooLong).to.equal(false);
  expect(lengthViolations('ab', undefined, 3).tooLong).to.equal(false);
});

it('flags a value shorter than minlength, and treats exactly minlength as valid', () => {
  expect(lengthViolations('ab', 3, undefined).tooShort).to.equal(true);
  expect(lengthViolations('abc', 3, undefined).tooShort).to.equal(false);
  expect(lengthViolations('abcd', 3, undefined).tooShort).to.equal(false);
});

it('never reports an empty value as tooShort, matching native minlength', () => {
  // The platform applies minlength only to a non-empty value -- an optional field left blank
  // stays valid, and `required` is what rejects empty. A naive `length < minlength` would
  // wrongly flag '' here.
  expect(lengthViolations('', 5, undefined).tooShort).to.equal(false);
  expect(lengthViolations('', 5, 10)).to.deep.equal({ tooShort: false, tooLong: false });
});

it('counts UTF-16 code units, so one astral character counts twice — as the platform counts it', () => {
  // The HTML spec measures minlength/maxlength in "code-unit length", NOT code points, so a
  // surrogate pair counts as 2. Verified empirically in Chromium: `<input maxlength="3">` given
  // two thumbs-up keeps only one (4 code units > 3); `<input maxlength="2">` holding one
  // thumbs-up refuses a following 'x' (2 + 1 > 2); and `<input minlength="2">` holding one
  // thumbs-up reports tooShort === false. Code-point counting contradicts all three, and the
  // OR-with-native bridge in input/textarea depends on this helper agreeing with the control.
  const thumb = '👍';
  expect(thumb.length).to.equal(2);
  // One emoji already satisfies minlength=2 (2 code units), and overflows maxlength=1.
  expect(lengthViolations(thumb, 2, undefined).tooShort).to.equal(false);
  expect(lengthViolations(thumb, undefined, 1).tooLong).to.equal(true);
  expect(lengthViolations(thumb, undefined, 2).tooLong).to.equal(false);
  // Two emoji are 4 code units: over maxlength=3, and comfortably over minlength=2.
  expect(lengthViolations(`${thumb}${thumb}`, undefined, 3).tooLong).to.equal(true);
  expect(lengthViolations(`${thumb}${thumb}`, undefined, 4).tooLong).to.equal(false);
  expect(lengthViolations(`${thumb}${thumb}`, 2, undefined).tooShort).to.equal(false);
  // Below minlength=3 a single emoji is fine (2 < 3 -> tooShort), matching native.
  expect(lengthViolations(thumb, 3, undefined).tooShort).to.equal(true);
});

it('counts an unpaired surrogate as one code unit rather than dropping it', () => {
  // A lone high surrogate (no low surrogate follows) is a single code unit, so a truncated or
  // pasted fragment still counts toward maxlength and cannot slip past it.
  const lone = '\ud83d';
  expect(lone.length).to.equal(1);
  expect(lengthViolations(lone, undefined, 0).tooLong).to.equal(true);
  expect(lengthViolations(lone, undefined, 1).tooLong).to.equal(false);
  expect(lengthViolations(`a${lone}`, undefined, 1).tooLong).to.equal(true);
});

it('ignores a limit that is not a finite non-negative number, matching the platform parsing rules', () => {
  // Native minlength/maxlength use the "rules for parsing non-negative integers"; anything else
  // is ignored outright rather than constraining (or throwing).
  for (const bad of [NaN, -1, -5, Number.POSITIVE_INFINITY]) {
    expect(lengthViolations('abcdef', undefined, bad), `maxlength ${bad}`).to.deep.equal({
      tooShort: false,
      tooLong: false,
    });
    expect(lengthViolations('a', bad, undefined), `minlength ${bad}`).to.deep.equal({
      tooShort: false,
      tooLong: false,
    });
  }
});

it('honors a zero maxlength and a zero minlength', () => {
  // 0 is a legal non-negative integer: maxlength="0" admits only the empty value, while
  // minlength="0" can never be violated.
  expect(lengthViolations('a', undefined, 0).tooLong).to.equal(true);
  expect(lengthViolations('', undefined, 0).tooLong).to.equal(false);
  expect(lengthViolations('', 0, undefined).tooShort).to.equal(false);
  expect(lengthViolations('a', 0, undefined).tooShort).to.equal(false);
});

it('evaluates both bounds independently when they are set together', () => {
  expect(lengthViolations('ab', 3, 6)).to.deep.equal({ tooShort: true, tooLong: false });
  expect(lengthViolations('abcd', 3, 6)).to.deep.equal({ tooShort: false, tooLong: false });
  expect(lengthViolations('abcdefg', 3, 6)).to.deep.equal({ tooShort: false, tooLong: true });
});

it('truncates a fractional limit the way the platform parses it', () => {
  expect(normalizeLengthLimit(2.7)).to.equal(2);
  expect(lengthViolations('abc', undefined, 2.7).tooLong).to.equal(true);
  expect(lengthViolations('a', 2.7, undefined).tooShort).to.equal(true);
  expect(normalizeLengthLimit('2')).to.equal(undefined);
});

it('reads a blank length attribute as no limit and any other text as a number', () => {
  for (const blank of ['', '  ', null]) expect(lengthLimitConverter.fromAttribute(blank), String(blank)).to.equal(undefined);
  expect(lengthLimitConverter.fromAttribute('0')).to.equal(0);
  expect(lengthLimitConverter.fromAttribute('12')).to.equal(12);
});

for (const tag of ['lr-input', 'lr-textarea', 'lr-code-editor', 'lr-chat-composer', 'lr-prompt-input']) {
  it(`${tag} treats an empty minlength/maxlength attribute as no limit`, async () => {
    const host = await fixture<HTMLElement & { value: string; updateComplete: Promise<boolean> }>(
      `<${tag} minlength="" maxlength=" " value="abc"></${tag}>`,
    );
    await host.updateComplete;
    const control = host.shadowRoot!.querySelector('input, textarea') as HTMLInputElement | HTMLTextAreaElement | null
      ?? (host.shadowRoot!.querySelector('lr-chat-composer')!.shadowRoot!.querySelector('textarea') as HTMLTextAreaElement);
    expect(control.hasAttribute('maxlength'), 'maxlength forwarded').to.equal(false);
    expect(control.hasAttribute('minlength'), 'minlength forwarded').to.equal(false);
  });
}

describe('lengthValidityFlags', () => {
  it('is null in range and ORs the native flags into the recomputed ones', () => {
    expect(lengthValidityFlags('abc', 1, 5)).to.equal(null);
    expect(lengthValidityFlags('abcdef', 1, 5)).to.deep.equal({ tooShort: false, tooLong: true });
    expect(lengthValidityFlags('a', 2, undefined)).to.deep.equal({ tooShort: true, tooLong: false });
    expect(lengthValidityFlags('', 2, undefined)).to.equal(null);
    const native = { validity: { tooShort: true, tooLong: false } };
    expect(lengthValidityFlags('abc', undefined, undefined, native)).to.deep.equal({ tooShort: true, tooLong: false });
  });
});

describe('lengthValidityMessage', () => {
  const localize = (
    key: 'inputTooShort' | 'inputTooLong' | 'valueInvalid',
    _fallback?: string,
    values?: Record<string, string | number>,
  ): string => {
    if (key === 'inputTooShort') return `Minimum length: ${values?.['min']}.`;
    if (key === 'inputTooLong') return `Maximum length: ${values?.['max']}.`;
    return 'The value is invalid.';
  };

  it('uses inputTooShort/inputTooLong with normalized integer bounds and falls back to valueInvalid', () => {
    expect(lengthValidityMessage({ tooShort: true, tooLong: false }, 5.9, 10, localize))
      .to.equal('Minimum length: 5.');
    expect(lengthValidityMessage({ tooShort: false, tooLong: true }, 5, 10.7, localize))
      .to.equal('Maximum length: 10.');
    expect(lengthValidityMessage({ tooShort: true, tooLong: false }, undefined, 10, localize))
      .to.equal('The value is invalid.');
    expect(lengthValidityMessage({ tooShort: false, tooLong: true }, 5, -1, localize))
      .to.equal('The value is invalid.');
    expect(lengthValidityMessage({ tooShort: false, tooLong: false }, 5, 10, localize))
      .to.equal('The value is invalid.');
  });

  it('formats min and max through formatLocaleNumber when a locale is supplied and preserves numeric pluralCount', () => {
    const seen: Array<{ key: string; values?: Record<string, string | number> }> = [];
    const capture = (
      key: 'inputTooShort' | 'inputTooLong' | 'valueInvalid',
      _fallback?: string,
      values?: Record<string, string | number>,
    ): string => {
      seen.push({ key, values });
      return key === 'inputTooShort'
        ? `min:${values?.['min']}`
        : key === 'inputTooLong'
          ? `max:${values?.['max']}`
          : 'invalid';
    };

    const deShort = lengthValidityMessage({ tooShort: true, tooLong: false }, 1200, 2000, capture, 'de-DE');
    expect(deShort).to.equal(`min:${new Intl.NumberFormat('de-DE').format(1200)}`);
    expect(seen[0]!.values?.['pluralCount']).to.equal(1200);

    const arLong = lengthValidityMessage({ tooShort: false, tooLong: true }, 5, 1500, capture, 'ar-EG');
    expect(arLong).to.equal(`max:${new Intl.NumberFormat('ar-EG').format(1500)}`);
    expect(seen[1]!.values?.['pluralCount']).to.equal(1500);
  });
});
