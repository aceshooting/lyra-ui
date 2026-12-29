import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-conversation-item.js';
import type { ConversationItemStatus, LyraConversationItem } from '../../lr-conversation-item.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { selectButtonEl } from '../../../../test/conversation-item-fixtures.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';

const part = (el: LyraConversationItem) => el.shadowRoot!.querySelector<HTMLElement>('[part="status"]');
const glyph = (el: LyraConversationItem) => part(el)!.querySelector('svg')!;
const text = (el: LyraConversationItem) => part(el)!.textContent!.replace(/\s+/g, ' ').trim();
const describedBy = (el: LyraConversationItem): string => {
  const button = selectButtonEl(el);
  const ids = (button.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
  const elements = ids.length
    ? ids.map((id) => el.shadowRoot!.getElementById(id))
    : [...(button.ariaDescribedByElements ?? [])];
  return elements.map((node) => node?.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
};

it('renders nothing while unset, idle or unknown, also with a label and an elapsed time', async () => {
  const plain = await fixture<LyraConversationItem>(html`<lr-conversation-item label="Build"></lr-conversation-item>`);
  expect([part(plain) === null, plain.hasAttribute('status'), plain.status]).to.deep.equal([true, false, 'idle']);
  for (const status of ['idle', 'bogus']) {
    const el = await fixture<LyraConversationItem>(html`<lr-conversation-item
      label="Build" status=${status} status-label="Hidden" elapsed="5000"></lr-conversation-item>`);
    expect(part(el) === null, status).to.equal(true);
  }
  plain.status = 'bogus' as ConversationItemStatus;
  await plain.updateComplete;
  expect(part(plain) === null).to.equal(true);
});

it('names each state with its own glyph and text in the accessible name', async () => {
  const shapes = new Set<string>();
  for (const [status, label] of [['running', 'Running'], ['waiting', 'Waiting for input'], ['error', 'Error']] as const) {
    const el = await fixture<LyraConversationItem>(html`<lr-conversation-item label="Build" status=${status}></lr-conversation-item>`);
    await expect(el).to.be.accessible();
    expect(accessibleName(selectButtonEl(el)).replace(/\s+/g, ' ').trim()).to.equal(`Build ${label}`);
    expect(describedBy(el), 'not said twice').to.equal('');
    expect(glyph(el).getAttribute('aria-hidden')).to.equal('true');
    expect(el.shadowRoot!.querySelectorAll('[aria-live], [role="status"], lr-live-region').length).to.equal(0);
    expect(part(el)!.querySelector('.sr-only')!.getBoundingClientRect().width).to.be.at.most(1);
    shapes.add(glyph(el).innerHTML.replace(/<!--.*?-->/g, ''));
  }
  expect(shapes.size).to.equal(3);
});

it('describes the row with the status while a host aria-label names it', async () => {
  const el = await fixture<LyraConversationItem>(html`<lr-conversation-item
    label="Build" aria-label="Session" status="error"></lr-conversation-item>`);
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  expect(accessibleName(selectButtonEl(el))).to.equal('Session');
  expect(describedBy(el)).to.equal('Error');
  expect(selectButtonEl(el).getAttribute('aria-describedby'), 'also without element references').to.equal('status');
  el.status = 'idle';
  await el.updateComplete;
  expect(describedBy(el)).to.equal('');
});

it('keeps the status in the name only while the host aria-label is blank', async () => {
  for (const blank of ['', '   ']) {
    const el = await fixture<LyraConversationItem>(html`<lr-conversation-item
      label="Build" aria-label=${blank} status="error"></lr-conversation-item>`);
    expect(describedBy(el), JSON.stringify(blank)).to.equal('');
  }
});

it('takes the text from status-label, then strings', async () => {
  const el = await fixture<LyraConversationItem>(html`<lr-conversation-item
    label="Build" status="running" .strings=${{ statusRunning: 'Arbeitet' }}></lr-conversation-item>`);
  expect(text(el)).to.equal('Arbeitet');
  el.statusLabel = 'Compiling';
  await el.updateComplete;
  expect(text(el)).to.equal('Compiling');
});

it('shows the elapsed time the application sets and nothing for a missing or invalid one', async () => {
  const el = await fixture<LyraConversationItem>(html`<lr-conversation-item
    lang="en" label="Build" status="running" elapsed="252000"></lr-conversation-item>`);
  expect(text(el)).to.match(/^Running 4\s?m,? 12\s?s$/);
  for (const [elapsed, shown] of [[0, /^Running 0\s?s$/], [-5, /^Running 0\s?s$/], [Number.NaN, /^Running$/], [undefined, /^Running$/]] as const) {
    el.elapsed = elapsed;
    await el.updateComplete;
    expect(text(el), String(elapsed)).to.match(shown);
  }
  el.setAttribute('elapsed', '');
  await el.updateComplete;
  expect(el.elapsed).to.equal(undefined);
});

it('spins only the running glyph and stops under reduced motion', async () => {
  const animation = (el: LyraConversationItem) => getComputedStyle(glyph(el)).animationName;
  const running = await fixture<LyraConversationItem>(html`<lr-conversation-item label="A" status="running"></lr-conversation-item>`);
  const waiting = await fixture<LyraConversationItem>(html`<lr-conversation-item label="B" status="waiting"></lr-conversation-item>`);
  try {
    await setReducedMotion('no-preference');
    expect([animation(running), animation(waiting)]).to.deep.equal(['lr-conversation-item-spin', 'none']);
    await setReducedMotion('reduce');
    expect(animation(running)).to.equal('none');
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('paints the status in the active and the forced color of the row text', async function () {
  const el = await fixture<LyraConversationItem>(html`<lr-conversation-item
    label="Build" status="error" elapsed="1000" active style="--lr-conversation-item-active-color: rgb(1, 2, 3)"></lr-conversation-item>`);
  expect([getComputedStyle(part(el)!).color, getComputedStyle(glyph(el)).color]).to.deep.equal(['rgb(1, 2, 3)', 'rgb(1, 2, 3)']);
  if (!(await enterForcedColors())) this.skip();
  try {
    const label = getComputedStyle(el.shadowRoot!.querySelector('[part="label"]')!).color;
    expect([getComputedStyle(part(el)!).color, getComputedStyle(glyph(el)).color]).to.deep.equal([label, label]);
  } finally {
    await setForcedColors('none');
  }
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`keeps a long title, the status and the time inside 320 px (${dir})`, async () => {
    const box = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 320px">
      <lr-conversation-item label=${'Unbroken'.repeat(30)} status="waiting" elapsed="93784000" .timestamp=${new Date(2024, 0, 2)}></lr-conversation-item>
    </div>`);
    const el = box.querySelector('lr-conversation-item')!;
    const outer = box.getBoundingClientRect();
    const status = part(el)!.getBoundingClientRect();
    const label = el.shadowRoot!.querySelector('[part="label"]')!.getBoundingClientRect();
    expect(box.scrollWidth).to.be.at.most(320);
    expect([status.left >= outer.left, status.right <= outer.right, label.width > 0]).to.deep.equal([true, true, true]);
    expect(dir === 'ltr' ? status.left >= label.right : status.right <= label.left).to.equal(true);
    await expect(el).to.be.accessible();
  });
}
