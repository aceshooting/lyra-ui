import { layoutPassDone } from '../../../../test/layout-pass.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-widget.js';
import type { LyraWidget } from './widget.class.js';

for (const attribute of ['label', 'sublabel'] as const) {
  it(`treats removed ${attribute} as absent with the empty default and recovers`, async () => {
    const element = await fixture<LyraWidget>(html`<lr-widget label="Title" sublabel="Detail">Content</lr-widget>`);
    element.removeAttribute(attribute);
    await element.updateComplete;
    expect(element[attribute]).to.equal('');
    expect(element.shadowRoot!.querySelector(`[part="${attribute}"]`)?.textContent?.trim() ?? '').to.equal('');
    element.setAttribute(attribute, '');
    await element.updateComplete;
    expect(element[attribute]).to.equal('');
    element.setAttribute(attribute, 'Recovered');
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector(`[part="${attribute}"]`)?.textContent).to.equal('Recovered');
  });
}

it('keeps the views snapshot and schedules no update when the same array is rebound', async () => {
  const views = [{ viewId: 'chart', label: 'Chart' }, { viewId: 'table', label: 'Table' }];
  const element = await fixture<LyraWidget>(html`<lr-widget .views=${views}>Content</lr-widget>`);
  await element.updateComplete;
  const snapshot = element.views;
  element.views = views;
  expect(element.isUpdatePending).to.equal(false);
  expect(element.views === snapshot).to.equal(true);
  element.views = snapshot;
  expect(element.isUpdatePending).to.equal(false);
});

describe('lr-widget focus and naming repairs', () => {
  const views = [{ viewId: 'chart', label: 'Chart' }, { viewId: 'table', label: 'Table' }];
  const activeToggleId = (element: LyraWidget): string | null | undefined =>
    (element.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('data-view-id');

  it('hands focus to the new active view toggle when the fullscreen pane holding it is hidden', async () => {
    const element = await fixture<LyraWidget>(html`<lr-widget label="Sales" expandable .views=${views}>
      <div slot="view-chart"><button type="button">Chart detail</button></div>
      <p slot="view-table">Rows</p>
    </lr-widget>`);
    element.fullscreen = true;
    await element.updateComplete;
    // Inside the modal panel, so the keyboard sentinels stay reachable.
    const pane = element.querySelector<HTMLElement>('[slot="view-chart"]')!;
    await focusByKeyboard(pane.querySelector('button')!, pane);
    element.activeViewId = 'table';
    await element.updateComplete;
    expect(activeToggleId(element)).to.equal('table');
  });

  it('keeps focus in the widget when the views holding the focused toggle are cleared', async () => {
    const element = await fixture<LyraWidget>(html`<lr-widget label="Sales" expandable .views=${views}>
      <p slot="view-chart">Chart</p>
    </lr-widget>`);
    await focusByKeyboard(element.shadowRoot!.querySelector<HTMLElement>('[part="view-toggle"]')!);
    element.views = [];
    await element.updateComplete;
    expect(element.matches(':focus-within')).to.equal(true);
  });

  it('returns focus to the fullscreen button after a request listener committed the change itself', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="outside" type="button">Outside</button>
      <lr-widget label="Sales" expandable>Body</lr-widget>
    </div>`);
    const element = wrapper.querySelector<LyraWidget>('lr-widget')!;
    element.addEventListener('lr-fullscreen-request', (event) => { element.fullscreen = event.detail.fullscreen; });
    await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#outside')!);
    // A programmatic click leaves focus where it was, as a pointer click does in some engines.
    element.shadowRoot!.querySelector<HTMLButtonElement>('[part="fullscreen-button"]')!.click();
    await element.updateComplete;
    expect(element.fullscreen).to.equal(true);
    await sendKeys({ press: 'Escape' });
    await element.updateComplete;
    expect(element.fullscreen).to.equal(false);
    await waitUntil(() => element.shadowRoot!.activeElement?.getAttribute('part') === 'fullscreen-button',
      'focus returns to the button that opened fullscreen');
  });

  it('names the dialog from slotted label text past a blank label, and drops the stale title', async () => {
    const element = await fixture<LyraWidget>(html`<lr-widget label="   " expandable><span slot="label">Energy</span></lr-widget>`);
    const title = element.shadowRoot!.querySelector('[part="label"]')!;
    await waitUntil(() => element.shadowRoot!.querySelector<HTMLElement>('[part="fullscreen-button"]')?.getAttribute('aria-label')?.includes('Energy'));
    element.fullscreen = true;
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[role="dialog"]')?.getAttribute('aria-label')).to.equal('Energy');
    element.label = 'Power';
    await element.updateComplete;
    expect(title.getAttribute('title')).to.equal(null);
  });

  it('makes an overflowing body keyboard-scrollable on the first layout pass after expansion', async () => {
    const element = await fixture<LyraWidget>(html`
      <lr-widget label="Readings" collapsible collapsed style="display:block; inline-size:320px; block-size:160px">
        <div style="block-size:900px">History</div>
      </lr-widget>
    `);
    await layoutPassDone();
    expect(element.collapsed).to.be.true;

    const pass = layoutPassDone();
    element.collapsed = false;
    await element.updateComplete;
    await pass;
    const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(body.scrollHeight).to.be.greaterThan(body.clientHeight + 1);
    expect(body.getAttribute('tabindex')).to.equal('0');
  });

  it('avoids synchronous scroll-geometry reads during collapsed, collapsible, expandable and fill-body toggles', async () => {
    const element = await fixture<LyraWidget>(html`<lr-widget></lr-widget>`);
    await element.updateComplete;
    const actions = element.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
    const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    let layoutReads = 0;
    const actionsScrollWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!;
    const bodyScrollHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!;
    Object.defineProperty(actions, 'scrollWidth', {
      configurable: true,
      get() { layoutReads += 1; return actionsScrollWidth.get!.call(this); },
    });
    Object.defineProperty(body, 'scrollHeight', {
      configurable: true,
      get() { layoutReads += 1; return bodyScrollHeight.get!.call(this); },
    });
    try {
      for (const attr of ['collapsed', 'collapsible', 'expandable', 'fill-body'] as const) {
        element.toggleAttribute(attr);
        await element.updateComplete;
      }
      expect(layoutReads, 'empty widget toggles never read scrollWidth/scrollHeight synchronously').to.equal(0);
    } finally {
      Reflect.deleteProperty(actions, 'scrollWidth');
      Reflect.deleteProperty(body, 'scrollHeight');
    }
  });
});
