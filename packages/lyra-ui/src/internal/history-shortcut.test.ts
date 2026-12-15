import { expect } from '@open-wc/testing';
import { historyShortcut } from './history-shortcut.js';

describe('historyShortcut', () => {
  it('maps Ctrl/Meta+Z to undo and Ctrl/Meta+Shift+Z or Ctrl/Meta+Y to redo', () => {
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }))).to.equal('undo');
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'Z', metaKey: true }))).to.equal('undo');
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true }))).to.equal('redo');
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'Z', metaKey: true, shiftKey: true }))).to.equal('redo');
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }))).to.equal('redo');
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'Y', metaKey: true }))).to.equal('redo');
  });

  it('ignores unmodified keys, Alt chords, Shift+Y and unrelated keys', () => {
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'z' }))).to.equal(undefined);
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'y' }))).to.equal(undefined);
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, altKey: true }))).to.equal(undefined);
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, shiftKey: true }))).to.equal(undefined);
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'x', ctrlKey: true }))).to.equal(undefined);
  });

  it('ignores already-handled, composing, legacy keyCode 229 and non-string key events', () => {
    const prevented = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true });
    prevented.preventDefault();
    expect(historyShortcut(prevented)).to.equal(undefined);

    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, isComposing: true }))).to.equal(undefined);
    expect(historyShortcut(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, keyCode: 229 }))).to.equal(undefined);
    expect(historyShortcut(new Event('keydown') as KeyboardEvent)).to.equal(undefined);
    expect(historyShortcut({ ctrlKey: true, key: undefined } as unknown as KeyboardEvent)).to.equal(undefined);
  });
});
