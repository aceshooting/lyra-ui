/** Options of {@link inNewPage}. */
export interface NewPageOptions {
  /** Paths from `src/` without extension whose import fails, as a chunk missing after a deploy does. */
  readonly blocked?: readonly string[];
  /** One such path whose import waits until the page calls `releaseChunk()`, and then loads or fails. */
  readonly held?: { readonly path: string; readonly fails: boolean };
  /** Reject imports of this path until releaseChunk() makes the real module available to a retry. */
  readonly offline?: string;
  /** Loads the modules as in a production build, without the development diagnostics. */
  readonly production?: boolean;
  /** Markup placed in the page before any module runs. */
  readonly head?: string;
  /** Load the build instead of `src/`. Server markup comes from the build, and only the same templates adopt it. */
  readonly built?: boolean;
}

/**
 * Runs `body`, the text of an async function, as a module in a new same-origin page and returns its
 * structured-cloneable result. For library state that belongs to the page and never goes back: a
 * registered locale, an on-demand chunk that has loaded.
 *
 * In `body`, `releaseChunk()` lets a held chunk go, `load(path)` imports a module from `src/` (or the build), and `settle(element)` waits until an
 * element has no update left, including one that a late chunk requests.
 */
export async function inNewPage<T>(body: string, { blocked = [], held, offline, production, head = '', built = false }: NewPageOptions = {}): Promise<T> {
  const sourceUrl = (path: string): string => new URL(`../${built ? 'dist' : 'src'}/${path}`, import.meta.url).href;
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    const view = frame.contentWindow!;
    if (blocked.length || held || offline || production) {
      // A module that throws stays failed in the module map. A thenable namespace instead
      // lets each dynamic import make a fresh decision, like a transient network failure.
      const offlineCode = (extension: string): string => `
        export function then(resolve, reject) {
          if (!globalThis.chunkReleased) reject(new Error("chunk unavailable"));
          else import(${JSON.stringify(`${sourceUrl(`${offline}.${extension}`)}?released`)}).then(resolve, reject);
        }`;
      const heldCode = (extension: string): string => 'await globalThis.heldChunk; ' +
        (held!.fails ? 'throw new Error("chunk unavailable")' : `export * from ${JSON.stringify(`${sourceUrl(`${held!.path}.${extension}`)}?released`)}`);
      const importMap = doc.createElement('script');
      importMap.type = 'importmap';
      importMap.textContent = JSON.stringify({
        imports: Object.fromEntries(['ts', 'js'].flatMap((extension) => [
          ...(production ? ['internal/dev-warning', 'internal/dev-mode-attribute-warning'] : [])
            .map((path) => [sourceUrl(`${path}.${extension}`), sourceUrl(`${path}.production.ts`)]),
          ...blocked.map((path) => [sourceUrl(`${path}.${extension}`), 'data:text/javascript,throw new Error("chunk unavailable")']),
          ...(offline ? [[sourceUrl(`${offline}.${extension}`), `data:text/javascript,${encodeURIComponent(offlineCode(extension))}`]] : []),
          ...(held ? [[sourceUrl(`${held.path}.${extension}`), `data:text/javascript,${encodeURIComponent(heldCode(extension))}`]] : []),
        ])),
      });
      doc.head.append(importMap);
    }
    doc.head.insertAdjacentHTML('beforeend', head);
    const result = new Promise<T>((resolve, reject) => {
      view.addEventListener('message', (event) => {
        if (event.data.error) reject(new Error(event.data.error));
        else resolve(event.data.value as T);
      }, { once: true });
      setTimeout(() => reject(new Error('the page did not answer')), 10_000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      const load = (path) => import(${JSON.stringify(sourceUrl(''))} + path);
      const settle = async (element) => {
        while (!(await element.updateComplete));
        await new Promise((resolve) => setTimeout(resolve, 50));
        while (!(await element.updateComplete));
      };
      let releaseChunk;
      globalThis.heldChunk = new Promise((resolve) => { releaseChunk = () => { globalThis.chunkReleased = true; resolve(); }; });
      try {
        window.postMessage({ value: await (async () => { ${body} })() });
      } catch (error) {
        window.postMessage({ error: String(error?.stack ?? error) });
      }
    `;
    doc.body.append(script);
    return await result;
  } finally {
    frame.remove();
  }
}
