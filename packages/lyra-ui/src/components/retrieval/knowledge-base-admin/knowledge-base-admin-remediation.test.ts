import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LitElement } from 'lit';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import '../../lr-knowledge-base-admin.js';
import type { LyraKnowledgeBaseAdmin } from './knowledge-base-admin.class.js';

// Holds the ingestion queue's registration so the shell can be observed before it settles.
let releaseQueue!: () => void;
const queueGate = new Promise<void>((resolve) => { releaseQueue = resolve; });
defineLazyChildren('knowledge-base-admin', {
  'ingestion-queue': () => queueGate.then(() => import('../../lr-ingestion-queue.js')),
});

const tabs = (el: LyraKnowledgeBaseAdmin) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]')];

it('moves roving focus to Ingestion before its queue registers, while updateComplete still waits for the queue', async () => {
  try {
    const el = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`);
    await focusByKeyboard(tabs(el)[0]!);
    await sendKeys({ press: 'ArrowRight' });
    const ingestionId = tabs(el)[1]!.id;
    await waitUntil(() => el.shadowRoot!.activeElement?.id === ingestionId, 'focus followed the activated tab');
    expect(customElements.get('lr-ingestion-queue') === undefined, 'the queue is still loading').to.equal(true);
    let settled = false;
    void el.updateComplete.then(() => { settled = true; });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(settled, 'updateComplete waits for the queue registration').to.equal(false);
    releaseQueue();
    await el.updateComplete;
    const queue = el.shadowRoot!.querySelector<LitElement>('lr-ingestion-queue')!;
    expect(queue.matches(':defined')).to.equal(true);
    expect(queue.hasUpdated).to.equal(true);
  } finally {
    releaseQueue();
  }
});

it('moves focus from inside the ingestion panel, or from an inactive Ingestion tab, to Sources when ingestion is hidden', async () => {
  const items = [{ id: 'job', document: { id: 'd', name: 'Doc' }, stage: 'queued' as const }];
  const active = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin
    active-tab="ingestion" .ingestionItems=${items}
  ></lr-knowledge-base-admin>`);
  await active.updateComplete;
  const queue = active.shadowRoot!.querySelector('lr-ingestion-queue')!;
  const cancel = () => queue.shadowRoot?.querySelector<HTMLButtonElement>('[part="cancel-button"]') ?? null;
  await waitUntil(() => cancel() !== null, 'queue action rendered');
  await focusByKeyboard(cancel()!);
  expect(active.shadowRoot!.activeElement?.localName).to.equal('lr-ingestion-queue');
  active.withoutIngestion = true;
  await active.updateComplete;
  expect(active.shadowRoot!.activeElement?.id).to.equal(tabs(active)[0]!.id);

  const inactive = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`);
  await focusByKeyboard(tabs(inactive)[1]!);
  inactive.withoutIngestion = true;
  await inactive.updateComplete;
  expect(inactive.shadowRoot!.activeElement?.id).to.equal(tabs(inactive)[0]!.id);
});

it('keeps a consumer selected tint under the pointer while every tab still answers it', async () => {
  const el = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin data-lr-theme-scope
    style="--lr-transition-fast: 0s; --lr-knowledge-base-admin-tab-selected-color: rgb(1, 2, 3);"
  ></lr-knowledge-base-admin>`);
  const [selected, other] = tabs(el) as [HTMLButtonElement, HTMLButtonElement];
  const restingFill = getComputedStyle(selected).backgroundColor;
  const restingOther = getComputedStyle(other).color;
  try {
    await hoverUntilMatched(selected, 'pointer did not reach the selected tab');
    await waitUntil(() => getComputedStyle(selected).backgroundColor !== restingFill, 'the selected tab showed no hover feedback');
    expect(getComputedStyle(selected).color).to.equal('rgb(1, 2, 3)');
    await hoverUntilMatched(other, 'pointer did not reach the other tab');
    await waitUntil(() => getComputedStyle(other).color !== restingOther, 'the unselected tab label did not strengthen');
  } finally {
    await resetMouse();
  }
});

it('marks only the selected tab with a Highlight underline under forced colors', async () => {
  const el = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin data-lr-theme-scope style="--lr-transition-fast: 0s;"></lr-knowledge-base-admin>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probe = document.createElement('span');
    probe.style.color = 'Highlight';
    el.after(probe);
    const highlight = getComputedStyle(probe).color;
    probe.remove();
    const [selected, other] = tabs(el) as [HTMLButtonElement, HTMLButtonElement];
    await waitUntil(() => getComputedStyle(selected).borderBottomColor === highlight, 'the selected underline never took Highlight');
    expect(getComputedStyle(other).borderBottomColor).to.not.equal(highlight);
  } finally {
    await setForcedColors('none');
  }
});

it('hides an empty heading and wraps a long unbroken one inside a narrow allocation', async () => {
  const empty = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin label=""></lr-knowledge-base-admin>`);
  expect(getComputedStyle(empty.shadowRoot!.querySelector('[part="heading"]')!).display).to.equal('none');
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px">
    <lr-knowledge-base-admin label=${'W'.repeat(120)}></lr-knowledge-base-admin>
  </div>`);
  const heading = wrapper.querySelector('lr-knowledge-base-admin')!.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
  expect(heading.scrollWidth).to.be.at.most(heading.clientWidth);
  expect(heading.getBoundingClientRect().width).to.be.at.most(320);
});
