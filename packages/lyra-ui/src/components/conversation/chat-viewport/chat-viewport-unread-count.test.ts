import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chat-message.js';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import type { TemplateResult } from 'lit';

const message = html`<lr-chat-message style="min-block-size: 80px">Hello</lr-chat-message>`;
const date = html`<div>Tuesday</div>`;

async function pillText(rows: TemplateResult[], unread: number): Promise<string> {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size: 120px" follow="false" unread-start-index=${unread}>${rows}</lr-chat-viewport>
  `);
  const pill = (): string => el.shadowRoot!.querySelector('[part="jump-pill"]')?.textContent?.trim() ?? '';
  const scroller = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  for (let attempt = 0; attempt < 40 && !pill(); attempt += 1) {
    scroller.scrollTop = 0;
    scroller.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => setTimeout(resolve, 25));
    await el.updateComplete;
  }
  return pill();
}

describe('jump pill unread count', () => {
  it('counts messages, not the date lines between them', async () => {
    expect(await pillText([message, message, date, message, message], 1)).to.equal('3 new messages');
  });

  it('counts a row that wraps a message', async () => {
    expect(await pillText([message, html`<div>${message}</div>`, date, message], 1)).to.equal('2 new messages');
  });

  it('counts every element of a transcript without lr-chat-message', async () => {
    const row = html`<p style="block-size: 80px">Hello</p>`;
    expect(await pillText([row, row, row, row], 1)).to.equal('3 new messages');
  });

  it('shows no count when only other elements are unread', async () => {
    expect(await pillText([message, message, message, date], 3)).to.equal('Jump to latest');
  });

  it('answers for unchanged rows without searching them again, and notices a message added later', async () => {
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport style="block-size: 120px" follow="false" unread-start-index="0">
        ${Array.from({ length: 6 }, () => html`<div style="block-size: 80px"></div>`)}
      </lr-chat-viewport>
    `);
    await el.updateComplete;
    const pill = (): string => el.shadowRoot!.querySelector('[part="jump-pill"]')?.textContent?.trim() ?? '';
    await waitUntil(() => pill() === '6 new messages');
    const rows = [...el.querySelectorAll('div[style]')];
    let searches = 0;
    for (const row of rows) {
      const native = row.querySelector.bind(row);
      row.querySelector = ((selector: string) => { searches += 1; return native(selector); }) as typeof row.querySelector;
    }
    el.append(Object.assign(document.createElement('div'), { textContent: 'Row' }));
    await waitUntil(() => pill() === '7 new messages');
    expect(searches).to.equal(0);

    rows[0]!.append(document.createElement('lr-chat-message'));
    el.append(Object.assign(document.createElement('div'), { textContent: 'Another row' }));
    await waitUntil(() => pill() !== '7 new messages', 'counted again');
    expect(pill(), 'only messages count from now on').to.equal('1 new message');
  });
});

/** Fields that hide the members a transcript walk reads from its rows. */
const FIELDS = ['hasAttribute', 'getAttribute', 'getElementsByTagName', 'getBoundingClientRect', 'querySelector', 'matches',
  'localName', 'nodeType', 'parentNode', 'children', 'childNodes', 'shadowRoot', 'ownerDocument', 'isConnected', 'assignedSlot'];

function formRow(): HTMLFormElement {
  const form = document.createElement('form');
  form.style.cssText = 'display: block; block-size: 80px; overflow: hidden';
  form.innerHTML = `${FIELDS.map((name) => `<input name="${name}" aria-label="${name}">`).join('')}`;
  return form;
}

it('shows and counts form rows whose fields are named like DOM members', async () => {
  const el = document.createElement('lr-chat-viewport');
  el.style.blockSize = '120px';
  Object.assign(el, { follow: false, unreadStartIndex: 1, live: 'polite' });
  el.append(formRow(), formRow(), formRow());
  const holder = await fixture<HTMLElement>(html`<div></div>`);
  holder.append(el);
  const pill = (): string => el.shadowRoot!.querySelector('[part="jump-pill"]')?.textContent?.trim() ?? '';
  await waitUntil(() => pill() === '2 new messages');
  const scroller = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  scroller.scrollTop = 90;
  scroller.dispatchEvent(new Event('scroll'));
  el.append(formRow());
  await waitUntil(() => pill() === '3 new messages');
});

it('counts again when a row leaves or joins the transcript by its slot alone', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size: 120px" follow="false" unread-start-index="0">
      ${[1, 2, 3].map(() => html`<p style="block-size: 80px">Hello</p>`)}
    </lr-chat-viewport>
  `);
  const pill = (): string => el.shadowRoot!.querySelector('[part="jump-pill"]')?.textContent?.trim() ?? '';
  await waitUntil(() => pill() === '3 new messages');
  // wait-reason: the count must stay as it is after all queued observer work, before a row leaves by its slot.
  await new Promise((resolve) => setTimeout(resolve, 100));
  const last = [...el.querySelectorAll('p')].at(-1)!;
  last.slot = 'unused';
  await waitUntil(() => pill() === '2 new messages');
  last.removeAttribute('slot');
  await waitUntil(() => pill() === '3 new messages');
});

it('keeps a single form row with fields named like the virtual list API in slotted mode', async () => {
  const el = document.createElement('lr-chat-viewport');
  el.style.blockSize = '60px';
  const form = document.createElement('form');
  form.style.cssText = 'display: block; block-size: 300px';
  form.innerHTML = '<input name="scrollToIndex"><input name="scrollContainer"><input name="addEventListener">';
  el.append(form);
  (await fixture<HTMLElement>(html`<div></div>`)).append(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-virtual')).to.equal(false);
  const scroller = el.shadowRoot!.querySelector('[part="scroll"]')!;
  await waitUntil(() => scroller.scrollTop > 200, 'the end of the row is followed');
});
