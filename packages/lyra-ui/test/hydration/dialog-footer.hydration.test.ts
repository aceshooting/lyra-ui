import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

const footerHidden = (host: Element): boolean =>
  host.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!.hidden === true;

describe('hydrated dialog footers', () => {
  for (const tag of ['lr-dialog', 'lr-drawer', 'lr-tool-select-dialog', 'lr-tool-result-dialog'] as const) {
    it(`${tag} reveals a slotted footer after hydration`, async () => {
      const template = {
        'lr-dialog': html`<lr-dialog open label="Settings">Body<button slot="footer">Done</button></lr-dialog>`,
        'lr-drawer': html`<lr-drawer open label="Settings">Body<button slot="footer">Done</button></lr-drawer>`,
        'lr-tool-select-dialog': html`<lr-tool-select-dialog open><button slot="footer">Done</button></lr-tool-select-dialog>`,
        'lr-tool-result-dialog': html`<lr-tool-result-dialog open><button slot="footer">Done</button></lr-tool-result-dialog>`,
      }[tag];
      const host = await ssrFixture<HTMLElement>(template);
      await waitUntil(() => !footerHidden(host), `${tag} keeps its slotted footer hidden after hydration`);
      expect(footerHidden(host)).to.equal(false);
    });
  }
});
