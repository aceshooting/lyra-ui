import { aTimeout, expect } from '@open-wc/testing';
import { TypeAheadBuffer, type TypeAheadMemo } from './type-ahead-buffer.js';
import { foldSearchText } from './search-haystack.js';

describe('type-ahead buffer', () => {
  it('keeps the original prefix and repeated-key fallback after the live buffer clears', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    buffer.add('b', 'en');
    buffer.add('b', 'en');
    const pending = buffer.snapshot();
    buffer.clear();
    buffer.add('a', 'en');
    const rows = ['Beta', 'Alpha', 'Bravo'];
    expect(pending.match(rows, 0, row => row, 'en')).to.equal(2);
    expect(buffer.match(rows, 0, row => row, 'en')).to.equal(1);
    buffer.clear();
  });

  it('matches from after the active row and skips unavailable matches', () => {
    const host = document.createElement('div');
    const buffer = new TypeAheadBuffer(host);
    const rows = [
      { label: 'Alpha', disabled: false },
      { label: 'Beta', disabled: true },
      { label: 'Bravo', disabled: false },
    ];
    buffer.add('b', 'en');
    expect(buffer.match(rows, 0, row => row.label, 'en', row => !row.disabled)).to.equal(2);
    expect(buffer.match(rows, 2, row => row.label, 'en', row => !row.disabled)).to.equal(2);
    buffer.clear();
    expect(buffer.match(rows, 0, row => row.label, 'en')).to.equal(null);
  });

  it('accepts one character of any plane, not named keys', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    const accepts = (key: string): boolean => buffer.accepts(new KeyboardEvent('keydown', { key }));
    expect(['a', '\u{1e900}', 'F2', 'Tab'].map(accepts)).to.deep.equal([true, true, false, false]);
    buffer.add('\u{1e900}', 'ff');
    expect(buffer.match(['a', '\u{1e922}b'], -1, (item) => item, 'ff')).to.equal(1);
  });

  it('ignores modified and composing key events', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    expect(buffer.accepts(new KeyboardEvent('keydown', { key: 'a' }))).to.equal(true);
    expect(buffer.accepts(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true }))).to.equal(false);
    expect(buffer.accepts(new KeyboardEvent('keydown', { key: 'a', isComposing: true }))).to.equal(false);
  });

  it('folds each label once per label and locale when given a memo', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    const rows = [{ label: 'Alpha' }, { label: 'Bravo' }];
    let reads = 0;
    const label = (row: { label: string }): string => {
      reads++;
      return row.label;
    };
    const memo: TypeAheadMemo = new WeakMap();
    buffer.add('b', 'en');
    expect(buffer.match(rows, -1, label, 'en', () => true, memo)).to.equal(1);
    const first = memo.get(rows[1]!)!;
    expect(first.folded).to.equal('bravo');
    expect(buffer.match(rows, -1, label, 'en', () => true, memo)).to.equal(1);
    expect(memo.get(rows[1]!)).to.equal(first);
    rows[1]!.label = 'Bison';
    expect(buffer.match(rows, -1, label, 'en', () => true, memo)).to.equal(1);
    expect(memo.get(rows[1]!)).to.not.equal(first);
    expect(memo.get(rows[1]!)!.folded).to.equal('bison');
    expect(reads).to.be.greaterThan(0);
  });

  it('folds with the locale (Turkish dotted capital I) and refolds on a locale change', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    const rows = [{ label: 'Işık' }];
    const memo: TypeAheadMemo = new WeakMap();
    buffer.add('ı', 'en');
    expect(buffer.match(rows, -1, r => r.label, 'en', () => true, memo)).to.equal(null);
    buffer.clear();
    buffer.add('ı', 'tr');
    expect(buffer.match(rows, -1, r => r.label, 'tr', () => true, memo)).to.equal(0);
  });

  it('matches primitive items without a memo entry', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    buffer.add('b', 'en');
    expect(buffer.match(['a', 'b'], -1, x => x, 'en', () => true, new WeakMap())).to.equal(1);
  });
  it('applies a custom fold to keys and memoized labels', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'), foldSearchText);
    const rows = [{ label: 'Alpha' }, { label: 'École' }];
    const memo: TypeAheadMemo = new WeakMap();
    buffer.add('E', 'fr');
    expect(buffer.text).to.equal('e');
    expect(buffer.match(rows, -1, r => r.label, 'fr', () => true, memo)).to.equal(1);
    expect(memo.get(rows[1]!)!.folded).to.equal('ecole');
    buffer.clear();
    buffer.add('é', 'fr');
    expect(buffer.match(rows, -1, r => r.label, 'fr')).to.equal(1);
  });

  it('stays on the currently matching item while narrowing a multi-key prefix and advances once it stops matching', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    const rows = [{ label: 'Banana' }, { label: 'Band' }, { label: 'Bat' }];
    buffer.add('b', 'en');
    const first = buffer.match(rows, -1, r => r.label, 'en');
    expect(first).to.equal(0);

    buffer.add('a', 'en');
    expect(buffer.match(rows, first!, r => r.label, 'en'), 'narrowing "ba" stays on Banana').to.equal(0);

    buffer.add('n', 'en');
    expect(buffer.match(rows, first!, r => r.label, 'en'), 'narrowing "ban" stays on Banana').to.equal(0);

    buffer.add('d', 'en');
    expect(buffer.match(rows, first!, r => r.label, 'en'), 'narrowing "band" moves to Band').to.equal(1);

    // When current is -1 with multiple keys buffered, scanning still starts at index 0.
    buffer.clear();
    buffer.add('b', 'en');
    buffer.add('a', 'en');
    expect(buffer.match(rows, -1, r => r.label, 'en')).to.equal(0);
    buffer.clear();
  });

  it('cycles again on a single-key press after clear() or timer expiry, even for multi-code-unit folds', async () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    const rows = [{ label: 'Banana' }, { label: 'Band' }];

    buffer.add('b', 'en');
    expect(buffer.match(rows, -1, r => r.label, 'en')).to.equal(0);
    buffer.add('a', 'en');
    expect(buffer.match(rows, 0, r => r.label, 'en')).to.equal(0);

    // wait-reason: allow the real 500ms buffer reset timer to expire so both text and key count reset.
    await aTimeout(550);
    expect(buffer.text).to.equal('');

    buffer.add('b', 'en');
    expect(buffer.match(rows, 0, r => r.label, 'en'), 'single key after timer expiry cycles to next match').to.equal(1);
    buffer.clear();

    // A single key that folds to 2 code units (\u0130 -> "i\u0307" in en) is still one keystroke.
    const dotted = [{ label: '\u0130stanbul' }, { label: '\u0130zmir' }];
    buffer.add('\u0130', 'en');
    expect(buffer.text.length).to.be.greaterThan(1);
    expect(buffer.match(dotted, 0, r => r.label, 'en'), 'single key with multi-code-unit fold still cycles').to.equal(1);
    buffer.clear();
  });

  it('cycles through matching items when the same character is repeated within 500ms, preferring real double-letter matches first', () => {
    const buffer = new TypeAheadBuffer(document.createElement('div'));
    const fruits = [{ label: 'Apple' }, { label: 'Apricot' }, { label: 'Avocado' }];
    buffer.add('a', 'en');
    expect(buffer.match(fruits, -1, r => r.label, 'en')).to.equal(0);
    buffer.add('a', 'en');
    expect(buffer.match(fruits, 0, r => r.label, 'en'), 'second "a" cycles to Apricot').to.equal(1);
    buffer.add('a', 'en');
    expect(buffer.match(fruits, 1, r => r.label, 'en'), 'third "a" cycles to Avocado').to.equal(2);
    buffer.add('a', 'en');
    expect(buffer.match(fruits, 2, r => r.label, 'en'), 'fourth "a" wraps back to Apple').to.equal(0);
    buffer.clear();

    // When a real repeated-character prefix exists, narrowing beats cycling.
    const animals = [{ label: 'Aardvark' }, { label: 'Apple' }, { label: 'Apricot' }];
    buffer.add('a', 'en');
    expect(buffer.match(animals, -1, r => r.label, 'en')).to.equal(0);
    buffer.add('a', 'en');
    expect(buffer.match(animals, 0, r => r.label, 'en'), 'narrowing "aa" matches Aardvark first').to.equal(0);
    buffer.add('a', 'en');
    expect(buffer.match(animals, 0, r => r.label, 'en'), '"aaa" falls back to cycling past Aardvark').to.equal(1);
    buffer.clear();

    // Non-repeated multi-key buffers that match nothing must NOT cycle on the first character.
    buffer.add('a', 'en');
    buffer.add('z', 'en');
    expect(buffer.match(fruits, 0, r => r.label, 'en')).to.equal(null);
    buffer.clear();
  });
});
