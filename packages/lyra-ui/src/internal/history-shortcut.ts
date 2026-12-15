import { isHandledOrComposingKey } from './list-navigation.js';

/** Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo. Composition, Alt chords and keys an
 *  earlier listener already claimed are not history shortcuts. */
export function historyShortcut(event: KeyboardEvent): 'undo' | 'redo' | undefined {
  if (typeof event.key !== 'string' || isHandledOrComposingKey(event) || event.altKey || !(event.ctrlKey || event.metaKey)) {
    return undefined;
  }
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  return key === 'y' && !event.shiftKey ? 'redo' : undefined;
}
