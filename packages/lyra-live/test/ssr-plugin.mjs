import { html } from 'lit';
import { loadSsr } from './ssr-markup.mjs';

/** Serve actual Node-rendered `<lr-live-chat>` markup to the browser hydration test. */
export default function liveSsrFixturePlugin() {
  return {
    name: 'lyra-live-server-markup-fixture',
    async serve(context) {
      if (context.path !== '/__lyra_live_ssr_fixture') return;
      const { renderMarkup } = await loadSsr();
      return { body: await renderMarkup(html`<lr-live-chat mode="server"></lr-live-chat>`), type: 'html' };
    },
  };
}
