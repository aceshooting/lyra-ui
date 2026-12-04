import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-alert.js';
import '../../lr-button.js';
import '../../lr-callout.js';
import type { LyraAlert } from '../../lr-alert.js';
import type { LyraCallout } from '../../lr-callout.js';

const centre = (el: Element): number => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
const part = (el: HTMLElement, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

type Host = LyraCallout | LyraAlert;

async function mount(tag: 'lr-callout' | 'lr-alert', closable: boolean, text: string, width: number): Promise<Host> {
  const wrapper = await fixture<HTMLElement>(tag === 'lr-callout'
    ? html`<div style=${`inline-size: ${width}px`}><lr-callout ?closable=${closable}><span slot="icon">i</span><span class="text">${text}</span><lr-button slot="actions">Retry</lr-button></lr-callout></div>`
    : html`<div style=${`inline-size: ${width}px`}><lr-alert open ?closable=${closable}><span slot="icon">i</span><span class="text">${text}</span><lr-button slot="actions">Retry</lr-button></lr-alert></div>`);
  const el = wrapper.firstElementChild as Host;
  await el.updateComplete;
  await (el.querySelector('lr-button') as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  return el;
}

for (const tag of ['lr-callout', 'lr-alert'] as const) {
  describe(`${tag} actions alignment`, () => {
    for (const closable of [false, true]) {
      it(`centres a one-line message and the icon on the action ${closable ? 'beside a close control' : 'without a close control'}`, async () => {
        const el = await mount(tag, closable, 'Short message', 900);
        const text = el.querySelector('.text')!;
        const actions = part(el, 'actions');
        // Compare numbers, never nodes, so a failure cannot carry a DOM node.
        expect(Math.abs(centre(text) - centre(actions)), 'message').to.be.at.most(1);
        expect(Math.abs(centre(el.querySelector('[slot="icon"]')!) - centre(actions)), 'icon').to.be.at.most(1);
      });
    }

    it('keeps a wrapped message top-aligned beside the actions', async () => {
      const el = await mount(tag, false, 'A long message that wraps onto several lines because the panel only leaves it a narrow column beside the action, and it keeps going for a while longer so that it is clearly taller than the button', 520);
      const text = el.querySelector('.text')!.getBoundingClientRect();
      const actions = part(el, 'actions').getBoundingClientRect();
      expect(text.height).to.be.greaterThan(actions.height);
      expect(text.top).to.be.at.most(actions.top + 1);
    });

    it('still wraps the actions below the message on a narrow surface', async () => {
      const el = await mount(tag, false, 'A message long enough to need the room beside it', 240);
      expect(part(el, 'actions').getBoundingClientRect().top).to.be.at.least(el.querySelector('.text')!.getBoundingClientRect().bottom - 1);
    });
  });
}
