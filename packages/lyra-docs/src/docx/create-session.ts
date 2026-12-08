import { createBrowserDocxPort } from './browser-port.js';
import { createInternalDocxSession } from './session.js';
import type { DocxResult, DocxSession, DocxSessionOptions } from './types.js';

/**
 * Claim an empty, connected light-DOM mount for one experimental DOCX session.
 * Load the companion's docx/editor.css stylesheet before opening a document.
 * Removing or moving the mount destroys the session; reconnect creates a new one.
 * The optional document engine loads only when open() is called.
 */
export function createDocxSession(options: DocxSessionOptions): DocxResult<DocxSession> {
  let snapshot: DocxSessionOptions;
  try {
    if (!options || typeof options !== 'object') return { ok: false, code: 'invalid-option' };
    // The engine reads the language and translator when a document opens; later caller edits must not reach it.
    const { mount, readOnly, locale, translate } = options;
    snapshot = Object.freeze({ mount, ...(readOnly === undefined ? {} : { readOnly }),
      ...(locale === undefined ? {} : { locale }), ...(translate === undefined ? {} : { translate }) });
  } catch { return { ok: false, code: 'invalid-option' }; }
  if ((snapshot.locale !== undefined && typeof snapshot.locale !== 'string') ||
      (snapshot.translate !== undefined && typeof snapshot.translate !== 'function')) {
    return { ok: false, code: 'invalid-option' };
  }
  return createInternalDocxSession(snapshot, createBrowserDocxPort(snapshot));
}
