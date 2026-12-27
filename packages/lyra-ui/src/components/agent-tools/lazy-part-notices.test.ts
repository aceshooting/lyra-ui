import { fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-activity-feed.js';
import '../lr-agent-eval-dashboard.js';
import '../lr-agent-run.js';
import '../lr-context-inspector.js';
import '../lr-eval-dataset.js';
import '../lr-eval-result.js';
import '../lr-eval-run.js';
import '../lr-test-results.js';
import '../lr-tool-call-block.js';
import '../lr-tool-param-form.js';
import '../lr-tool-result-view.js';
import { defineLazyChildren } from '../../internal/lazy-children.js';
import { sinkTexts } from '../../../test/announcements.js';
import { captureConsoleWarnings } from '../../../test/expected-dev-warnings.js';

type Host = HTMLElement & { requestUpdate(name?: string, old?: unknown): void; updateComplete: Promise<boolean> };
const MESSAGE = 'This component could not be loaded.';
const hosts = [
  ['activity-feed', html`<lr-activity-feed expanded></lr-activity-feed>`],
  ['agent-eval-dashboard', html`<lr-agent-eval-dashboard .metrics=${[{ id: 'm', label: 'M', value: 1 }]}
    .runs=${[{ id: 'r', label: 'R', values: { m: 1 } }]}></lr-agent-eval-dashboard>`],
  ['agent-run', html`<lr-agent-run></lr-agent-run>`],
  ['context-inspector', html`<lr-context-inspector></lr-context-inspector>`],
  ['eval-dataset', html`<lr-eval-dataset searchable></lr-eval-dataset>`],
  ['eval-result', html`<lr-eval-result .runs=${[{ id: 'r', label: 'R', examples: [] }]}></lr-eval-result>`],
  ['eval-run', html`<lr-eval-run></lr-eval-run>`],
  ['test-results', html`<lr-test-results .dataSource=${{ revision: 1 }}></lr-test-results>`],
  ['tool-call-block', html`<lr-tool-call-block expanded .args=${{ a: 1 }}></lr-tool-call-block>`],
  ['tool-param-form', html`<lr-tool-param-form .schema=${{ type: 'object', properties: { mode: { type: 'string', enum: ['a', 'b'] } } }}></lr-tool-param-form>`],
  ['tool-result-view', html`<lr-tool-result-view .result=${{ a: 1 }}></lr-tool-result-view>`],
] as const;

describe('a part of an agent tool that cannot be loaded', () => {
  for (const [owner, template] of hosts) {
    it(`${owner} shows and announces it, and loads it with a later update`, async () => {
      // A stand-in child keeps the case independent of what other components registered already.
      const child = `${owner}-probe`;
      let online = false;
      defineLazyChildren(owner, {});
      const host = await fixture<Host>(template);
      host.shadowRoot!.append(document.createElement(`lr-${child}`));
      defineLazyChildren(owner, { [child]: () => {
        if (!online) return Promise.reject(new Error('chunk unavailable'));
        customElements.define(`lr-${child}`, class extends HTMLElement {});
        return Promise.resolve();
      } });
      const notice = (): string | undefined => host.shadowRoot!.querySelector('[part="load-error"]')?.textContent ?? undefined;
      const spoken = sinkTexts('assertive').length;
      await captureConsoleWarnings(async () => {
        host.requestUpdate('probe', null);
        await waitUntil(() => notice() === MESSAGE, 'the notice');
        await waitUntil(() => sinkTexts('assertive').slice(spoken).includes(MESSAGE), 'the announcement');
      });
      online = true;
      host.requestUpdate('probe', null);
      await waitUntil(() => notice() === undefined, 'the part arrives');
    });
  }
});
