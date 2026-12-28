import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { normalizeTransfers } from './transfer-manager-metrics.js';
import type { LyraTransferManager } from '../../lr-transfer-manager.js';
import '../../lr-transfer-manager.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fr/utility.js';

const queue = [
  { id: 'second', name: 'Mountain.tif', status: 'active', bytesDone: 30, bytesTotal: 100 },
  { id: 'first', name: 'River.tif', status: 'queued', bytesDone: 0, bytesTotal: 100 },
  { id: 'hold', name: 'Forest.tif', status: 'paused', bytesDone: 20, bytesTotal: 100 },
  { id: 'bad', name: 'Cliff.tif', status: 'error', bytesDone: 0, bytesTotal: 100 },
  { id: 'stop', name: 'Sea.tif', status: 'cancelled', bytesDone: 0, bytesTotal: 300 },
  { id: 'ok', name: 'Cloud.tif', status: 'done', bytesDone: 100, bytesTotal: 100 },
] as const;

const byPart = <T extends HTMLElement>(el: ParentNode, part: string): T =>
  el.querySelector<T>(`[part~="${part}"]`)!;
const row = (el: LyraTransferManager, id: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="item"][data-id="${id}"]`)!;
const mount = (): Promise<LyraTransferManager> =>
  fixture<LyraTransferManager>(html`<lr-transfer-manager .transfers=${queue}></lr-transfer-manager>`);

describe('lr-transfer-manager', () => {
  it('exposes a named, accessible expanded queue with individual and byte-weighted overall progress', async () => {
    const el = await mount();
    const root = el.shadowRoot!;
    const overall = byPart<HTMLProgressElement>(root, 'overall-progress');
    const progress = byPart<HTMLProgressElement>(row(el, 'second'), 'progress');
    // Failed and cancelled rows leave the aggregate.
    expect(overall.position).to.equal(150 / 400);
    expect(progress.position).to.equal(0.3);
    expect(progress.getAttribute('aria-label')).to.equal('Mountain.tif');
    expect(root.querySelectorAll('[part~="item"]').length).to.equal(6);
    expect(byPart(root, 'base').getAttribute('aria-label')).to.equal('Transfers');
    expect(byPart(root, 'disclosure').getAttribute('aria-expanded')).to.equal('true');
    await expect(el).to.be.accessible();
    expect(accessibleName(byPart(root, 'disclosure'))).to.equal('6 transfers 37%');
  });

  it('collapses and expands from the keyboard while keeping overall progress visible', async () => {
    const el = await mount();
    const root = el.shadowRoot!;
    const toggle = byPart<HTMLButtonElement>(root, 'disclosure');
    const panel = root.getElementById(toggle.getAttribute('aria-controls')!)!;
    await focusByKeyboard(toggle);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.collapsed && el.hasAttribute('collapsed')).to.equal(true);
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(panel.getClientRects().length).to.equal(0);
    expect(byPart(root, 'overall-progress').getClientRects().length).to.be.greaterThan(0);
    expect(root.activeElement === toggle).to.equal(true);
    await expect(el).to.be.accessible();
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    expect(panel.getClientRects().length).to.be.greaterThan(0);
  });

  it('shows the localized overall percent in the compact disclosure and drops it for unknown totals', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager collapsed locale="fr"
      .transfers=${[{ ...queue[0], bytesDone: 37, bytesTotal: 100 }]}>
    </lr-transfer-manager>`);
    const root = el.shadowRoot!;
    const toggle = byPart<HTMLButtonElement>(root, 'disclosure');
    const percent = new Intl.NumberFormat('fr', { style: 'percent' }).format(0.37);
    expect(toggle.innerText).to.contain(percent);
    el.transfers = [{ id: 'photo', name: 'Photo', status: 'active', bytesDone: 37 }];
    await el.updateComplete;
    expect(toggle.innerText).to.not.contain('%');
    expect(toggle.innerText).to.contain('1');
    expect(byPart<HTMLProgressElement>(root, 'overall-progress').position).to.equal(-1);
  });

  it('shows exact whole percentages and never rounds up', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager collapsed></lr-transfer-manager>`);
    const max = Number.MAX_SAFE_INTEGER;
    const cases: readonly [number, number, string][] = [
      [29, 100, '29%'], [57, 100, '57%'], [2, 3, '66%'], [999, 1000, '99%'], [0, 100, '0%'], [100, 100, '100%'], [max - 1, max, '99%'],
    ];
    for (const [bytesDone, bytesTotal, expected] of cases) {
      el.transfers = [{ ...queue[0], bytesDone, bytesTotal }];
      await el.updateComplete;
      expect(accessibleName(byPart(el.shadowRoot!, 'disclosure')), `${bytesDone} of ${bytesTotal}`).to.equal(`1 transfer ${expected}`);
    }
  });

  it('repairs focus when host updates retire actions and preserves focus outside the queue', async () => {
    const container = await fixture<HTMLElement>(html`<div>
      <button type="button">Outside</button><lr-transfer-manager .transfers=${queue}></lr-transfer-manager>
    </div>`);
    const el = container.querySelector('lr-transfer-manager')!;
    const root = el.shadowRoot!;
    const transfer = row(el, 'second');
    await focusByKeyboard(transfer.querySelector<HTMLButtonElement>('[data-action="pause"]')!);
    el.transfers = [{ ...queue[0], status: 'paused' }, ...queue.slice(1)];
    await el.updateComplete;
    expect(transfer.contains(root.activeElement)).to.equal(true);
    expect(root.activeElement?.getAttribute('data-action')).to.be.oneOf(['resume', 'cancel']);
    el.collapsed = true;
    await el.updateComplete;
    expect(root.activeElement === byPart(root, 'disclosure')).to.equal(true);
    const outside = container.querySelector('button')!;
    await focusByKeyboard(outside);
    el.collapsed = false;
    el.transfers = [];
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
  });

  it('emits composed requests for eligible item and bulk IDs in input order without changing transfers', async () => {
    const el = await mount();
    const snapshot = JSON.stringify(el.transfers);
    const bulk = byPart(el.shadowRoot!, 'bulk-actions');
    const eligible = {
      pause: ['second', 'first'],
      resume: ['hold'],
      cancel: ['second', 'first', 'hold'],
      retry: ['bad', 'stop'],
    };
    for (const [action, ids] of Object.entries(eligible)) {
      for (const [scope, expected] of [[bulk, ids], [row(el, ids[0]!), [ids[0]!]]] as const) {
        const button = scope.querySelector<HTMLButtonElement>(`button[data-action="${action}"]`)!;
        const received = oneEvent(el.parentElement!, `lr-transfer-${action}`);
        await focusByKeyboard(button);
        await sendKeys({ press: 'Enter' });
        const event = await received;
        expect(event.detail.ids).to.deep.equal(expected);
        expect(event.composed && event.bubbles).to.equal(true);
        expect(JSON.stringify(el.transfers)).to.equal(snapshot);
      }
    }
    expect(row(el, 'ok').querySelectorAll('button:not(:disabled)').length).to.equal(0);
    expect(el.transfers).to.deep.equal(queue);
  });

  it('checks current eligibility when an old control is activated before the next render', async () => {
    const el = await mount();
    const oldPause = row(el, 'second').querySelector<HTMLButtonElement>('[data-action="pause"]')!;
    const oldBulkPause = byPart(el.shadowRoot!, 'bulk-actions').querySelector<HTMLButtonElement>('[data-action="pause"]')!;
    const requests: (readonly string[])[] = [];
    el.addEventListener('lr-transfer-pause', event => requests.push(event.detail.ids));
    el.transfers = [{ ...queue[0], status: 'done' }, queue[1]];
    oldPause.click();
    oldBulkPause.click();
    expect(requests).to.deep.equal([['first']]);
    await el.updateComplete;
    expect(row(el, 'second').querySelectorAll('[data-action="pause"]').length).to.equal(0);
  });

  it('requests clearing terminal transfers in input order and waits for a new snapshot', async () => {
    const el = await mount();
    const root = el.shadowRoot!;
    const snapshot = el.transfers;
    const clear = root.querySelector<HTMLButtonElement>('[data-action="clear"]');
    expect(clear?.textContent).to.equal('Clear finished');
    const received = oneEvent(el.parentElement!, 'lr-transfer-clear');
    await focusByKeyboard(clear!);
    await sendKeys({ press: 'Enter' });
    const event = await received;
    expect(event.detail.ids).to.deep.equal(['bad', 'stop', 'ok']);
    expect(event.composed && event.bubbles).to.equal(true);
    expect(Object.isFrozen(event.detail.ids)).to.equal(true);
    expect(el.transfers === snapshot).to.equal(true);

    el.locale = 'fr';
    await el.updateComplete;
    expect(clear!.textContent).to.equal('Retirer les transferts terminés');

    el.strings = { transferManagerClearFinished: 'Remove finished transfers' };
    await el.updateComplete;
    expect(clear!.textContent).to.equal('Remove finished transfers');

    let requests = 0;
    el.addEventListener('lr-transfer-clear', () => { requests += 1; });
    const cleared = new Set(event.detail.ids);
    el.transfers = el.transfers.filter(transfer => !cleared.has(transfer.id));
    clear!.click();
    expect(requests).to.equal(0);
    await el.updateComplete;
    expect(root.querySelector('[data-action="clear"]') === null).to.equal(true);
    expect(root.activeElement?.getAttribute('data-action')).to.equal('pause');
  });

  it('includes a terminal transfer beyond the mounted window in the clear request', async () => {
    const active = Array.from({ length: 100 }, (_, index) => ({ ...queue[0], id: String(index) }));
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager .transfers=${[...active, queue[5]]}></lr-transfer-manager>`);
    const root = el.shadowRoot!;
    expect(root.querySelectorAll('[part~="item"]').length).to.equal(100);
    expect(root.querySelectorAll('[data-id="ok"]').length).to.equal(0);
    const requested = oneEvent(el, 'lr-transfer-clear');
    root.querySelector<HTMLButtonElement>('[data-action="clear"]')!.click();
    expect((await requested).detail.ids).to.deep.equal(['ok']);
    expect(el.transfers.length).to.equal(101);
  });

  it('renders an optional row detail as caller-owned text and removes it with the next snapshot', async () => {
    const el = await mount();
    const detail = '<strong>Waiting for an available connection</strong>';
    el.transfers = [{ ...queue[0], detail }, queue[1]];
    await el.updateComplete;
    const rendered = byPart(row(el, 'second'), 'detail');
    expect(el.transfers[0]?.detail).to.equal(detail);
    expect(rendered.textContent).to.equal(detail);
    expect(rendered.querySelector('strong') === null).to.equal(true);
    expect(row(el, 'first').querySelector('[part="detail"]') === null).to.equal(true);

    el.transfers = queue;
    await el.updateComplete;
    expect(row(el, 'second').querySelector('[part="detail"]') === null).to.equal(true);
  });

  it('bounds the expanded window while summary and bulk actions include the entire queue', async () => {
    const transfers = Array.from({ length: 101 }, (_, i) => ({
      ...queue[0], id: String(i), bytesDone: i === 100 ? 100 : 0,
    }));
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager .transfers=${transfers}></lr-transfer-manager>`);
    const root = el.shadowRoot!;
    expect(root.querySelectorAll('[part~="item"]').length).to.equal(100);
    expect(byPart<HTMLProgressElement>(root, 'overall-progress').position).to.be.closeTo(1 / 101, 0.000001);
    const action = oneEvent(el, 'lr-transfer-pause');
    byPart(root, 'bulk-actions').querySelector<HTMLButtonElement>('[data-action="pause"]')!.click();
    expect((await action).detail.ids).to.deep.equal(transfers.map(item => item.id));
    root.querySelector<HTMLButtonElement>('[data-more]')!.click();
    await el.updateComplete;
    expect(root.querySelectorAll('[part~="item"]').length).to.equal(101);
    el.collapsed = true;
    await el.updateComplete;
    expect(root.querySelectorAll('[part~="item"]').length).to.equal(0);
  });

  it('shows unknown progress and ETA without announcing each counter update', async () => {
    const strings = { transferManagerUnknownEta: 'Remaining time unavailable' };
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager .strings=${strings}
      .transfers=${[{ ...queue[0], bytesTotal: undefined }]}></lr-transfer-manager>`);
    const root = el.shadowRoot!;
    expect(byPart<HTMLProgressElement>(root, 'overall-progress').position).to.equal(-1);
    expect(byPart<HTMLProgressElement>(row(el, 'second'), 'progress').position).to.equal(-1);
    expect(byPart(row(el, 'second'), 'eta').textContent).to.contain(strings.transferManagerUnknownEta);
    const sampleTime = performance.now();
    await waitUntil(() => performance.now() > sampleTime, 'a distinct clock sample is available for the byte rate');
    el.transfers = [{ ...queue[0], bytesDone: 80 }];
    await el.updateComplete;
    const item = row(el, 'second');
    expect(byPart<HTMLProgressElement>(item, 'progress').position).to.equal(0.8);
    expect(byPart(item, 'rate').textContent?.trim()).to.not.equal('');
    expect(byPart(item, 'eta').textContent).to.not.contain(strings.transferManagerUnknownEta);
    expect(root.textContent).to.not.match(/NaN|Infinity/);
    expect(byPart(item, 'metrics').closest('[aria-live="polite"], [aria-live="assertive"], [role="status"]') === null).to.equal(true);
    el.transfers = [{ ...queue[0], bytesDone: Number.NaN, bytesTotal: Infinity }];
    await el.updateComplete;
    expect(root.textContent).to.not.match(/NaN|Infinity/);
  });

  it('shows remaining time only while bytes move, and lets a stalled rate expire', async () => {
    const Ctor = customElements.get('lr-transfer-manager') as unknown as { staleRateMs: number };
    const saved = Ctor.staleRateMs;
    Ctor.staleRateMs = 150;
    try {
      const el = await mount();
      for (const id of ['first', 'hold', 'bad', 'stop', 'ok']) {
        expect(row(el, id).querySelector('[part~="eta"]') === null, id).to.equal(true);
      }
      const sampleTime = performance.now();
      await waitUntil(() => performance.now() > sampleTime + 1, 'a distinct clock sample is available');
      el.transfers = [{ ...queue[0], bytesDone: 80 }];
      await el.updateComplete;
      const item = row(el, 'second');
      expect(byPart(item, 'rate').textContent).to.match(/\/s/);
      await waitUntil(() => item.querySelector('[part~="rate"]') === null, 'the rate expires without a new snapshot');
      expect(byPart(item, 'eta').textContent).to.contain('Time remaining unknown');
    } finally {
      Ctor.staleRateMs = saved;
    }
  });

  it('announces completion and failure but not the initial state or counter updates', async () => {
    const el = await mount();
    const before = [sinkTexts('polite').length, sinkTexts('assertive').length];
    el.transfers = [{ ...queue[0], bytesDone: 60 }, ...queue.slice(1)];
    await el.updateComplete;
    expect([sinkTexts('polite').length, sinkTexts('assertive').length]).to.deep.equal(before);
    el.transfers = [{ ...queue[0], status: 'done', bytesDone: 100 }, { ...queue[1], status: 'error' }, ...queue.slice(2)];
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite').some(text => text.includes('Mountain.tif'))
      && sinkTexts('assertive').some(text => text.includes('River.tif')), 'status changes are announced');
  });

  it('localizes the section and the empty state and honors the host accessible name', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager
      .strings=${{ transferManagerLabel: 'My transfers', transferManagerEmpty: 'Nothing to transfer' }}>
    </lr-transfer-manager>`);
    expect(byPart(el.shadowRoot!, 'base').getAttribute('aria-label')).to.equal('My transfers');
    expect(byPart(el.shadowRoot!, 'empty').textContent?.trim()).to.equal('Nothing to transfer');
    el.setAttribute('aria-label', 'Photo transfers');
    await el.updateComplete;
    expect(byPart(el.shadowRoot!, 'base').getAttribute('aria-label')).to.equal('Photo transfers');
  });

  it('wraps long names at a narrow allocation and anchors floating placement at inline end in RTL', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager dir="rtl" style="inline-size:320px"
      .transfers=${[{ ...queue[0], name: 'x'.repeat(400) }]}></lr-transfer-manager>`);
    const base = byPart(el.shadowRoot!, 'base');
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    expect(getComputedStyle(el).position).to.not.equal('fixed');
    el.placement = 'floating';
    await el.updateComplete;
    expect(getComputedStyle(el).position).to.equal('fixed');
    const host = el.getBoundingClientRect();
    expect(host.left).to.be.below(innerWidth / 2);
    expect(host.right).to.be.below(innerWidth / 2);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
  });

  it('disables button transitions under reduced motion', async () => {
    try {
      await setReducedMotion('no-preference');
      const el = await mount();
      const toggle = byPart(el.shadowRoot!, 'disclosure');
      expect(getComputedStyle(toggle).transitionDuration).to.not.equal('0s');
      await setReducedMotion('reduce');
      expect(getComputedStyle(toggle).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });
  it('announces a row that arrives already finished and a reused id after it was cleared', async () => {
    const el = await mount();
    el.transfers = [...queue, { id: 'late', name: 'Late.tif', status: 'done', bytesDone: 5, bytesTotal: 5 }];
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite').some(text => text.includes('Late.tif')), 'a row added as done is announced');
    el.transfers = [...queue];
    await el.updateComplete;
    el.transfers = [...queue, { id: 'late', name: 'Again.tif', status: 'done', bytesDone: 5, bytesTotal: 5 }];
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite').some(text => text.includes('Again.tif')), 'a reused id is announced again');
  });

  it('normalizes an initial, removed, or programmatic unsupported placement to header', async () => {
    const initial = await fixture<LyraTransferManager>(html`<lr-transfer-manager placement="sideways"></lr-transfer-manager>`);
    expect(initial.placement).to.equal('header');
    expect(initial.getAttribute('placement')).to.equal('header');

    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager placement="floating"></lr-transfer-manager>`);
    el.removeAttribute('placement');
    await el.updateComplete;
    expect(el.placement).to.equal('header');
    el.setAttribute('placement', 'sideways');
    await el.updateComplete;
    expect(el.placement).to.equal('header');
    expect(el.getAttribute('placement')).to.equal('header');
    Reflect.set(el, 'placement', 'sideways');
    await el.updateComplete;
    expect(el.placement).to.equal('header');
    expect(el.getAttribute('placement')).to.equal('header');
  });

  it('formats a huge remaining time without overflowing to infinity', async () => {
    const el = await mount();
    const text = (el as unknown as { duration(seconds: number): string }).duration(Number.MAX_VALUE / 2);
    expect(text.includes('∞')).to.equal(false);
  });

  it('moves focus into the revealed rows when Show more reveals the last page', async () => {
    const rows = Array.from({ length: 150 }, (_, index) => ({ id: `t${index}`, name: `File ${index}`, status: 'active' as const, bytesDone: 0, bytesTotal: 10 }));
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager .transfers=${rows}></lr-transfer-manager>`);
    const more = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-more]')!;
    await focusByKeyboard(more);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement !== null, 'focus stays in the manager');
    const active = el.shadowRoot!.activeElement as HTMLElement;
    expect(active.closest<HTMLElement>('[part~="item"]')?.dataset['id'] ?? active.getAttribute('part')).to.equal('t100');
  });

  it('shows no aggregate percentage when no row counts toward it', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager></lr-transfer-manager>`);
    const disclosure = (): HTMLElement => byPart(el.shadowRoot!, 'disclosure');
    expect(disclosure().textContent?.includes('%')).to.equal(false);
    el.transfers = [queue[3], queue[4]];
    await el.updateComplete;
    expect(disclosure().textContent?.includes('%')).to.equal(false);
    el.transfers = queue;
    await el.updateComplete;
    expect(disclosure().textContent?.includes('%')).to.equal(true);
  });

  it('keeps bdi filenames and error details aligned to the RTL inline-start edge', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 560px">
        <lr-transfer-manager .transfers=${[
          { id: 'err', name: 'Trip notes.pdf', status: 'error', detail: 'The connection closed.', bytesDone: 0, bytesTotal: 740 },
        ]}></lr-transfer-manager>
      </div>
    `);
    const el = wrapper.querySelector('lr-transfer-manager') as LyraTransferManager;
    await el.updateComplete;
    for (const partName of ['name', 'detail'] as const) {
      const node = byPart(el.shadowRoot!, partName);
      expect(getComputedStyle(node).textAlign, partName).to.equal('right');
      const range = document.createRange();
      range.selectNodeContents(node);
      expect(node.getBoundingClientRect().right - range.getBoundingClientRect().right, partName).to.be.at.most(4);
    }
  });

  it('announces completion and failure after an empty initial mount', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager></lr-transfer-manager>`);
    await el.updateComplete;
    el.transfers = [
      { id: 'empty-done', name: 'EmptyDone.tif', status: 'done', bytesDone: 10, bytesTotal: 10 },
      { id: 'empty-err', name: 'EmptyErr.tif', status: 'error', bytesDone: 0, bytesTotal: 10 },
    ];
    await el.updateComplete;
    await waitUntil(
      () => sinkTexts('polite').some(text => text.includes('EmptyDone.tif'))
        && sinkTexts('assertive').some(text => text.includes('EmptyErr.tif')),
      'first transfers after an empty initial mount are announced',
    );
  });

  it('announces transitions after reconnect without announcing detached mutations', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div>
      <lr-transfer-manager .transfers=${[{ id: 'rec', name: 'Reconnect.tif', status: 'active', bytesDone: 10, bytesTotal: 100 }]}></lr-transfer-manager>
    </div>`);
    const el = parent.querySelector<LyraTransferManager>('lr-transfer-manager')!;
    await el.updateComplete;

    const beforeDetached = [sinkTexts('polite').length, sinkTexts('assertive').length];
    el.remove();
    el.transfers = [{ id: 'rec', name: 'Reconnect.tif', status: 'done', bytesDone: 100, bytesTotal: 100 }];
    await el.updateComplete;
    el.transfers = [{ id: 'rec', name: 'Reconnect.tif', status: 'error', bytesDone: 0, bytesTotal: 100 }];
    await el.updateComplete;
    expect([sinkTexts('polite').length, sinkTexts('assertive').length]).to.deep.equal(beforeDetached);

    parent.append(el);
    await el.updateComplete;
    expect([sinkTexts('polite').length, sinkTexts('assertive').length]).to.deep.equal(beforeDetached);

    el.transfers = [{ id: 'rec', name: 'Reconnect.tif', status: 'done', bytesDone: 100, bytesTotal: 100 }];
    await el.updateComplete;
    await waitUntil(
      () => sinkTexts('polite').some(text => text.includes('Reconnect.tif')),
      'completion after reconnect is announced',
    );
  });

  it('bounds sparse transfer arrays to PUBLIC_COLLECTION_ENTRY_LIMIT', () => {
    const sparse: unknown[] = [];
    for (let index = 0; index < PUBLIC_COLLECTION_ENTRY_LIMIT + 5; index += 1) {
      sparse[index * 2 + 100] = { id: `sparse-${index}`, name: `File ${index}`, status: 'active', bytesDone: 0, bytesTotal: 10 };
    }
    const normalized = normalizeTransfers(sparse);
    expect(normalized.length).to.equal(PUBLIC_COLLECTION_ENTRY_LIMIT);
    expect(normalized[0]?.id).to.equal('sparse-0');
    expect(normalized[PUBLIC_COLLECTION_ENTRY_LIMIT - 1]?.id).to.equal(`sparse-${PUBLIC_COLLECTION_ENTRY_LIMIT - 1}`);

    const far: unknown[] = [];
    far[1_000_000] = { id: 'far', name: 'Far.tif', status: 'queued', bytesDone: 0 };
    expect(normalizeTransfers(far).map(item => item.id)).to.deep.equal(['far']);
  });

  it('renders no template whitespace under inherited white-space: pre', async () => {
    const rows = Array.from({ length: 101 }, (_, index) => ({
      ...queue[index % queue.length]!,
      id: `ws-${index}`,
      detail: index === 0 ? 'Waiting for connection' : undefined,
    }));
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre">
      <lr-transfer-manager .transfers=${rows}></lr-transfer-manager>
    </div>`);
    const el = wrapper.querySelector<LyraTransferManager>('lr-transfer-manager')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);

    el.transfers = [];
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  });

  it('honours --lr-transfer-manager-z-index for floating placement', async () => {
    const el = await fixture<LyraTransferManager>(html`
      <lr-transfer-manager
        placement="floating"
        style="--lr-transfer-manager-z-index: 4321"
        .transfers=${[{ id: 'z1', name: 'a.bin', status: 'active', bytesDone: 1, bytesTotal: 2 }]}
      ></lr-transfer-manager>
    `);
    await el.updateComplete;
    expect(getComputedStyle(el).zIndex).to.equal('4321');
  });

  it('respects per-item allowedActions in both row and bulk actions while keeping default status derivation when omitted', async () => {
    const el = await fixture<LyraTransferManager>(html`
      <lr-transfer-manager
        .transfers=${[
          { id: 'err-non-retryable', name: 'Corrupt.bin', status: 'error', bytesDone: 0, bytesTotal: 100, allowedActions: ['remove'] },
          { id: 'err-retryable', name: 'Timeout.bin', status: 'error', bytesDone: 0, bytesTotal: 100 },
          { id: 'locked', name: 'Locked.bin', status: 'active', bytesDone: 50, bytesTotal: 100, allowedActions: [] },
        ]}
      ></lr-transfer-manager>
    `);
    await el.updateComplete;

    const nonRetryRow = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-id="err-non-retryable"]')!;
    expect([...nonRetryRow.querySelectorAll<HTMLButtonElement>('[part="item-actions"] [part="action"]')].map(b => b.dataset['action']))
      .to.deep.equal(['clear']);

    const retryRow = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-id="err-retryable"]')!;
    expect([...retryRow.querySelectorAll<HTMLButtonElement>('[part="item-actions"] [part="action"]')].map(b => b.dataset['action']))
      .to.deep.equal(['retry']);

    const lockedRow = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-id="locked"]')!;
    expect(lockedRow.querySelectorAll('[part="item-actions"] [part="action"]').length).to.equal(0);

    // Bulk Retry all only targets err-retryable; Pause all / Cancel all are hidden because locked disallows them.
    const bulkButtons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="bulk-actions"] [part="action"]')];
    expect(bulkButtons.map(b => b.dataset['action'])).to.deep.equal(['retry', 'clear']);

    const retryBulkPromise = oneEvent(el, 'lr-transfer-retry');
    bulkButtons.find(b => b.dataset['action'] === 'retry')!.click();
    expect((await retryBulkPromise).detail).to.deep.equal({ ids: ['err-retryable'] });

    // Per-row Remove button emits lr-transfer-clear with just that row's id.
    const rowClearPromise = oneEvent(el, 'lr-transfer-clear');
    nonRetryRow.querySelector<HTMLButtonElement>('[data-action="clear"]')!.click();
    expect((await rowClearPromise).detail).to.deep.equal({ ids: ['err-non-retryable'] });

    // Bulk Clear finished includes both rows eligible for remove/clear.
    const bulkClearPromise = oneEvent(el, 'lr-transfer-clear');
    bulkButtons.find(b => b.dataset['action'] === 'clear')!.click();
    expect((await bulkClearPromise).detail).to.deep.equal({ ids: ['err-non-retryable', 'err-retryable'] });

    // When all error rows disallow retry, bulk Retry all disappears.
    el.transfers = [
      { id: 'err-only', name: 'Denied.bin', status: 'error', bytesDone: 0, bytesTotal: 100, allowedActions: ['remove'] },
    ];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="bulk-actions"] [data-action="retry"]') === null).to.equal(true);
  });

  it('renders custom per-row actions with icons and disabled state, emitting lr-transfer-action with frozen detail', async () => {
    const el = await fixture<LyraTransferManager>(html`
      <lr-transfer-manager
        .transfers=${[
          {
            id: 't1',
            name: 'Report.pdf',
            status: 'done',
            bytesDone: 1024,
            bytesTotal: 1024,
            actions: [
              { id: 'open', label: 'Open file', icon: '↗' },
              { id: 'reveal', label: 'Show in folder', disabled: true },
              { id: 'open', label: 'Duplicate ignored' },
              { id: ' ', label: 'Blank id ignored' },
            ],
          },
        ]}
      ></lr-transfer-manager>
    `);
    await el.updateComplete;

    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="item"][data-id="t1"] [data-custom-action]')];
    expect(buttons.map(b => b.dataset['customAction'])).to.deep.equal(['open', 'reveal']);
    expect(buttons[0]!.querySelector('[part="action-icon"]')?.textContent).to.equal('↗');
    expect(buttons[0]!.querySelector('[part="action-icon"]')?.getAttribute('aria-hidden')).to.equal('true');
    expect(buttons[1]!.disabled).to.equal(true);

    const events: CustomEvent[] = [];
    el.addEventListener('lr-transfer-action', (event) => events.push(event as CustomEvent));
    buttons[1]!.click();
    expect(events).to.have.lengthOf(0);

    const actionPromise = oneEvent(el, 'lr-transfer-action');
    buttons[0]!.click();
    const actionEvent = await actionPromise;
    expect(actionEvent.detail).to.deep.equal({ transferId: 't1', actionId: 'open' });
    expect(Object.isFrozen(actionEvent.detail)).to.equal(true);
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    await expect(el).to.be.accessible();
  });
});

it('empties for a null queue, keeps its own rows on reassignment and re-reads nothing from the same input', async () => {
  const el = await mount();
  const input = [{ id: 'one', name: 'One.tif', status: 'queued', bytesDone: 0, bytesTotal: 10 }];
  el.transfers = input as typeof el.transfers;
  const own = el.transfers;
  input[0]!.name = 'Changed.tif';
  el.transfers = input as typeof el.transfers;
  expect(el.transfers === own).to.equal(true);
  el.transfers = own;
  expect(el.transfers === own).to.equal(true);
  el.transfers = null as never;
  await el.updateComplete;
  expect(el.transfers.length).to.equal(0);
  expect(row(el, 'one') === null).to.equal(true);
});
