import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-widget.js';
import type { LyraWidget } from '../../lr-widget.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';

describe('lr-widget interactions', () => {
  it('names an icon-only view toggle from its fallback when the label is whitespace', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget></lr-widget>`);
    el.views = [
      { viewId: 'chart', label: '   ', ariaLabel: '  ' },
      { viewId: 'table', label: 'Table' },
    ];
    await el.updateComplete;
    const [chart, table] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="view-toggle"]')];
    expect(chart!.getAttribute('aria-label')).to.equal('chart');
    expect(chart!.querySelector('[part="view-label"]') === null).to.equal(true);
    expect(table!.getAttribute('aria-label') === null).to.equal(true);
  });

  it('keeps focus in the widget when the body that held it collapses', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget collapsible label="Panel"
      ><button id="inner">Inner</button></lr-widget
    >`);
    const inner = el.querySelector<HTMLElement>('#inner')!;
    await focusByKeyboard(inner);
    expect(deepActiveElementIn(document) === inner).to.equal(true);
    el.collapsed = true;
    await el.updateComplete;
    await waitUntil(
      () => deepActiveElementIn(document) === el.shadowRoot!.querySelector('[part="collapse-button"]'),
      'focus moves to the collapse button',
    );
  });

  it('draws the view toggle focus ring inside its clipping row', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget></lr-widget>`);
    el.views = [{ viewId: 'a', label: 'A' }, { viewId: 'b', label: 'B' }];
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="view-toggle"]')!;
    await focusByKeyboard(toggle);
    expect(parseFloat(getComputedStyle(toggle).outlineOffset) < 0).to.equal(true);
  });

  it('leaves room around slotted header actions for their focus ring', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget label="W"><button slot="actions">Act</button></lr-widget>`);
    const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
    const button = el.querySelector<HTMLElement>('button')!;
    const ring = parseFloat(getComputedStyle(el).getPropertyValue('--lr-focus-ring-width')) || 3;
    const room = button.getBoundingClientRect().top - actions.getBoundingClientRect().top;
    expect(room >= ring, 'actions row extends past the button by the ring width').to.equal(true);
  });

  it('marks the pressed view toggle with a system outline under forced colors', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget></lr-widget>`);
    el.views = [{ viewId: 'a', label: 'A' }, { viewId: 'b', label: 'B' }];
    el.activeViewId = 'a';
    await el.updateComplete;
    await setForcedColors('active');
    try {
      expect(matchMedia('(forced-colors: active)').matches).to.equal(true);
      const [pressed, resting] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="view-toggle"]')];
      expect(getComputedStyle(pressed!).outlineStyle).to.equal('solid');
      expect(getComputedStyle(resting!).outlineStyle).to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });

  it('reflects the host aria-describedby onto the fullscreen dialog', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div
      ><p id="note">Explains the panel</p
      ><lr-widget expandable label="W" aria-describedby="note" fullscreen>Body</lr-widget></div
    >`);
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector<HTMLElement>('[part="base"][role="dialog"], [data-native-modal-carrier]')!;
    const described = dialog.ariaDescribedByElements ?? [];
    expect(described.length === 1 && described[0] === wrapper.querySelector('#note')).to.equal(true);
  });
});

it('preserves an explicit fullscreen write by a request listener', async () => {
  const el = await fixture<LyraWidget>(html`<lr-widget expandable label="Panel">Body</lr-widget>`);
  let commits = 0;
  el.addEventListener('lr-fullscreen-request', () => { el.fullscreen = false; });
  el.addEventListener('lr-fullscreen-change', () => commits++);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="fullscreen-button"]')!.click();
  await el.updateComplete;
  expect(el.fullscreen).to.equal(false);
  expect(commits).to.equal(0);
});

it('inherits widget surface and spacing overrides', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="--lr-widget-bg: rgb(1, 2, 3); --lr-widget-border-color: rgb(4, 5, 6); --lr-widget-radius: 13px; --lr-widget-header-padding: 19px; --lr-widget-body-padding: 21px; --lr-widget-gap: 15px">
    <lr-widget label="Sales"></lr-widget>
  </div>`);
  const el = wrapper.querySelector('lr-widget')!;
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="base"]')!).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="base"]')!).borderTopColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="base"]')!).borderTopLeftRadius).to.equal('13px');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="header"]')!).paddingTop).to.equal('19px');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="body"]')!).paddingTop).to.equal('21px');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="header"]')!).columnGap).to.equal('15px');
});

it('accepts a programmatic accessibleLabel on the base', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-widget']>(html`<lr-widget expandable fullscreen>Body</lr-widget>`);
  el.accessibleLabel = 'Quarterly results';
  await el.updateComplete;
  const owner = el.shadowRoot!.querySelector('[part~="base"]')!;
  expect(owner.getAttribute('aria-label')).to.equal('Quarterly results');
});

it('reports its own view switch under a widget-specific name a descendant view change cannot share', async () => {
  const el = await fixture<LyraWidget>(html`<lr-widget><span>Content</span></lr-widget>`);
  el.views = [{ viewId: 'chart', label: 'Chart' }, { viewId: 'table', label: 'Table' }];
  await el.updateComplete;
  const seen: string[] = [];
  el.addEventListener('lr-widget-view-change', (event) => seen.push(event.detail.viewId));
  el.addEventListener('lr-view-change', () => seen.push('generic'));
  el.addEventListener('lr-view-request', () => seen.push('generic request'));
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-view-id="table"]')!.click();
  expect(seen).to.deep.equal(['table']);
});

it('drops an activation from a rendered view toggle after the view list is replaced', async () => {
  const el = await fixture<LyraWidget>(html`<lr-widget></lr-widget>`);
  el.views = [{ viewId: 'chart', label: 'Chart' }, { viewId: 'table', label: 'Table' }];
  await el.updateComplete;
  const oldToggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-view-id="table"]')!;
  const requests: string[] = [];
  const activations: string[] = [];
  el.addEventListener('lr-widget-view-change-request', ({ detail }) => requests.push(detail.viewId));
  el.addEventListener('lr-activate', ({ detail }) => activations.push(detail.value));

  el.views = [{ viewId: 'chart', label: 'Chart' }, { viewId: 'summary', label: 'Summary' }];
  oldToggle.click();
  await el.updateComplete;
  expect(el.activeViewId).to.equal('chart');
  expect(requests).to.deep.equal([]);
  expect(activations).to.deep.equal([]);

  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-view-id="summary"]')!.click();
  expect(el.activeViewId).to.equal('summary');
  expect(requests).to.deep.equal(['summary']);
  expect(activations).to.deep.equal(['summary']);
});

it('cancels a fullscreen request when its listener reparents the widget', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-widget expandable label="Sales">Body</lr-widget><section></section></div>
  `);
  const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
  const destination = wrapper.querySelector('section')!;
  const changes: boolean[] = [];
  el.addEventListener('lr-fullscreen-request', () => destination.append(el), { once: true });
  el.addEventListener('lr-fullscreen-change', ({ detail }) => changes.push(detail.fullscreen));
  const toggle = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="fullscreen-button"]')!;

  toggle().click();
  await el.updateComplete;
  expect(el.parentElement === destination).to.equal(true);
  expect(el.fullscreen).to.equal(false);
  expect(changes).to.deep.equal([]);

  toggle().click();
  await el.updateComplete;
  expect(el.fullscreen).to.equal(true);
  expect(changes).to.deep.equal([true]);
});

it('starts overlay focus management when opened while detached and then reinserted', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-widget expandable label="Reports"><button>Report action</button></lr-widget></div>
  `);
  const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
  el.remove();
  el.fullscreen = true;
  wrapper.append(el);
  await waitUntil(() => document.activeElement === el || el.contains(document.activeElement));
  expect(el.fullscreen).to.equal(true);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="fullscreen-button"]')!.click();
  await waitUntil(() => !el.fullscreen);
});

it('ignores a collapse or fullscreen activation re-entered from its own request listener', async () => {
  const el = await fixture<LyraWidget>(html`<lr-widget collapsible expandable label="Panel">Body</lr-widget>`);
  const collapse = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="collapse-button"]')!;
  const fullscreen = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="fullscreen-button"]')!;
  const seen: string[] = [];
  // click() is a no-op while the same element's click is in progress, so re-enter with a dispatched click.
  const reenter = (button: HTMLElement) => button.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  el.addEventListener('lr-toggle-request', () => { seen.push('toggle-request'); reenter(collapse); });
  el.addEventListener('lr-toggle', () => seen.push('toggle'));
  el.addEventListener('lr-fullscreen-request', () => { seen.push('fullscreen-request'); reenter(fullscreen); });
  el.addEventListener('lr-fullscreen-change', () => seen.push('fullscreen-change'));
  try {
    collapse.click();
    await el.updateComplete;
    expect(el.collapsed).to.equal(true);
    fullscreen.click();
    await el.updateComplete;
    expect(el.fullscreen).to.equal(true);
    expect(seen).to.deep.equal(['toggle-request', 'toggle', 'fullscreen-request', 'fullscreen-change']);
  } finally {
    el.fullscreen = false;
    await el.updateComplete;
  }
});

it('never stays fullscreen behind a closed carrier when its native modal is closed out from under it', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <dialog><button>Older action</button></dialog>
    <lr-widget expandable label="Panel"><button>Widget action</button></lr-widget>
  </div>`);
  const older = wrapper.querySelector('dialog')!;
  const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
  const changes: boolean[] = [];
  el.addEventListener('lr-fullscreen-change', (event) => changes.push(event.detail.fullscreen));
  older.showModal();
  try {
    el.fullscreen = true;
    await el.updateComplete;
    const carrier = () => el.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]');
    await waitUntil(() => carrier()?.matches(':modal') === true, 'the widget is carried by a native modal');
    expect(el.hasAttribute('data-native-modal-active')).to.equal(true);
    carrier()!.close();
    // Either the widget exits fullscreen (reporting it), or it presents its carrier again; it is
    // never left fullscreen with the native modal closed.
    await waitUntil(() => !el.fullscreen || carrier()?.matches(':modal') === true, 'the widget recovers from the close');
    await el.updateComplete;
    expect([el.fullscreen ? carrier()?.open === true : true, changes]).to.deep.equal([true, el.fullscreen ? [] : [false]]);
  } finally {
    el.fullscreen = false;
    await el.updateComplete;
    if (older.open) older.close();
  }
});
