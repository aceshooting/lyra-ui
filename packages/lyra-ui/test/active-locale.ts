import { getLyraLocale, setLyraLocale } from '../src/internal/localization-runtime.js';

/**
 * Restores the page-level locale after every test of the calling file, even when one fails between
 * its `setLyraLocale()` and its own reset. Call it once at the top level of a test file.
 */
export function restoreLyraLocaleAfterEach(): void {
  let saved = getLyraLocale();
  beforeEach(() => {
    saved = getLyraLocale();
  });
  afterEach(() => {
    setLyraLocale(saved);
  });
}
