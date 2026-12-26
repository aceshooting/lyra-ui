/** Render built `<lr-live-chat>` markup with `@lit-labs/ssr`, for the Node smoke test and the browser hydration test. */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { lyraSsrElementRenderers } from '@aceshooting/lyra-ui/ssr.js';

const uiRequire = createRequire(new URL('../../lyra-ui/package.json', import.meta.url));

export async function loadSsr() {
  const [{ render }, { collectResult }, { LitElementRenderer }] = await Promise.all([
    import(pathToFileURL(uiRequire.resolve('@lit-labs/ssr')).href),
    import(pathToFileURL(uiRequire.resolve('@lit-labs/ssr/lib/render-result.js')).href),
    import(pathToFileURL(uiRequire.resolve('@lit-labs/ssr/lib/lit-element-renderer.js')).href),
  ]);
  await import('../dist/live-chat.js');
  return {
    renderMarkup: async template => collectResult(render(template, {
      elementRenderers: lyraSsrElementRenderers(LitElementRenderer),
    })),
  };
}
