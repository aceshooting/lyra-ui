import type { DocxEditorInstance } from '@docx-editor.dev/core';
import type { DocxResult } from './types.js';

/** How long an open may go without visible progress before it fails. */
const OPEN_STALL_LIMIT = 30_000;
/** Fallback readiness probe; engine events wake the check sooner. */
const OPEN_PROBE_INTERVAL = 250;

/**
 * Settles once the engine reports painted pages, a failure, a cancellation or a lost mount. Engine
 * events wake the check; a coarse timer covers an open that paints without one. The deadline is a
 * stall limit, not a total: it restarts whenever the engine moves (an event, or a change in its
 * loading phase or page count) and whenever the page could not run timers on schedule (a busy main
 * thread or a background tab), so a large document on a slow device is not failed while it opens.
 */
export function waitForReadiness(
  editor: DocxEditorInstance, signal: AbortSignal, owned: () => boolean, failed: () => boolean,
): Promise<DocxResult<void>> {
  return new Promise(resolve => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dueAt = 0;
    let progress = '';
    const releases: Array<() => void> = [];
    const unsubscribe = (release: () => void) => {
      try { release(); } catch { /* a listener left behind only wakes a check that has already settled */ }
    };
    let deadline = Date.now() + OPEN_STALL_LIMIT;
    const finish = (result: DocxResult<void>) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', evaluate);
      for (const release of releases.splice(0)) unsubscribe(release);
      resolve(result);
    };
    const moved = () => { deadline = Date.now() + OPEN_STALL_LIMIT; };
    function evaluate() {
      if (finished) return;
      clearTimeout(timer);
      if (signal.aborted) { finish({ ok: false, code: 'aborted' }); return; }
      if (!owned()) { finish({ ok: false, code: 'invalid-mount' }); return; }
      try {
        const snapshot = editor.snapshot();
        if (failed() || snapshot.parseError) { finish({ ok: false, code: 'invalid-document' }); return; }
        if (!snapshot.isLoading && !snapshot.isOpening && snapshot.page.total > 0) {
          finish({ ok: true, value: undefined }); return;
        }
        const phase = `${snapshot.isLoading}:${snapshot.isOpening ?? false}:${snapshot.page.total}`;
        if (phase !== progress) { progress = phase; moved(); }
      } catch { finish({ ok: false, code: 'open-failed' }); return; }
      if (Date.now() >= deadline) { finish({ ok: false, code: 'open-failed' }); return; }
      dueAt = Date.now() + OPEN_PROBE_INTERVAL;
      timer = setTimeout(probe, OPEN_PROBE_INTERVAL);
    }
    const probe = () => {
      // A timer that fired well past its due time means the page was busy or throttled, not idle.
      const lateBy = Date.now() - dueAt;
      if (lateBy > OPEN_PROBE_INTERVAL) deadline += lateBy;
      evaluate();
    };
    // An engine event is progress; it also settles the open without waiting for the probe.
    const check = () => { moved(); evaluate(); };
    for (const event of ['selectionChange', 'change', 'diagnostic', 'error'] as const) {
      if (finished) break;
      const release = editor.on(event, check);
      // An engine may replay its state while subscribing, settling the open before this returns.
      if (finished) unsubscribe(release);
      else releases.push(release);
    }
    if (finished) return;
    signal.addEventListener('abort', evaluate, { once: true });
    evaluate();
  });
}
