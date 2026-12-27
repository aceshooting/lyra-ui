import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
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

describe('header actions on the server and during hydration', () => {
  for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
    it(`${tag} projects header actions even when they are the only header content`, async () => {
      const template = tag === 'lr-dialog'
        ? html`<lr-dialog open without-close aria-label="Settings">Body<button slot="header-actions">Help</button></lr-dialog>`
        : html`<lr-drawer open without-close aria-label="Settings">Body<button slot="header-actions">Help</button></lr-drawer>`;
      const checkActions = (host: Element): void => {
        const action = host.querySelector('button')!;
        expect(action.assignedSlot?.name).to.equal('header-actions');
        expect(action.assignedSlot!.closest('[part="header"]') !== null).to.equal(true);
        expect(action.assignedSlot!.closest('[hidden]') === null).to.equal(true);
      };
      const doc = await ssrStaticDocument(template);
      checkActions(doc.querySelector(tag)!);
      const host = await ssrFixture(template);
      checkActions(host);
      host.querySelector('button')!.remove();
      await waitUntil(() => !host.shadowRoot!.querySelector('[part="header"]'), 'empty header removed');
    });
  }
});

it('respects without-header on the server and drops an empty actions slot after hydration', async () => {
  const hidden = html`<lr-dialog open without-header label="Settings"><button slot="header-actions">Help</button></lr-dialog>`;
  const doc = await ssrStaticDocument(hidden);
  const header = (host: Element) => host.shadowRoot!.querySelector('[part="header"]');
  expect(header(doc.querySelector('lr-dialog')!) === null).to.equal(true);
  const empty = await ssrFixture(html`<lr-dialog open without-close aria-label="Settings">Body</lr-dialog>`);
  await waitUntil(() => !header(empty), 'no empty header once slots are known');
});

it('keeps menu labels accessible and named slots visible before script runs', async () => {
  const doc = await ssrStaticDocument(html`
    <lr-menu-item>Open<span slot="details">File</span></lr-menu-item>
    <lr-menubar-item>Tools</lr-menubar-item>
    <lr-tool-result-dialog open><button slot="footer">OK</button></lr-tool-result-dialog>
    <lr-agent-run .run=${{ id: 'run', status: { kind: 'done' }, steps: [] }}>
      <span slot="output">Ready</span><button slot="actions">Details</button>
    </lr-agent-run>
  `);
  for (const tag of ['lr-menu-item', 'lr-menubar-item']) {
    const label = doc.querySelector(tag)!.shadowRoot!.querySelector('[part="label"]')!;
    expect(label.getAttribute('aria-hidden'), tag).not.to.equal('true');
    expect(label.hasAttribute('inert'), tag).to.equal(false);
  }
  for (const name of ['details', 'footer', 'actions', 'output']) {
    const slot = doc.querySelector(`[slot="${name}"]`)!.assignedSlot;
    expect(slot?.name).to.equal(name);
    expect(slot!.closest('[hidden]') === null, name).to.equal(true);
  }
});
