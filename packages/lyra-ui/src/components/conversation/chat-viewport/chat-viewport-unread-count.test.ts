import { expect, fixture, html } from '@open-wc/testing';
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
});
