import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../test/once-per-page.js';

// Measures the layout shift reservations.css prevents: the same markup is measured while its
// elements are still undefined (only the reservation styles them), then again after their
// definitions load in this same page. Nothing in this file registers these tags up front.
const loadedLinks: HTMLLinkElement[] = [];
async function loadStylesheet(name: 'tokens-root.css' | 'reservations.css'): Promise<void> {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL(`./${name}`, import.meta.url).href;
  const settled = new Promise<void>((resolve, reject) => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => reject(new Error(`Failed to load ${name}`)), { once: true });
  });
  document.head.append(link);
  loadedLinks.push(link);
  await settled;
}

after(() => {
  for (const link of loadedLinks) link.remove();
});

const TAGS = ['lr-badge', 'lr-checkbox', 'lr-chat-composer', 'lr-tab-group', 'lr-tab', 'lr-tab-panel',
  'lr-radio', 'lr-radio-button', 'lr-progress-bar'] as const;
type Box = { x: number; y: number; w: number; h: number };

function box(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
}

/** What a reader sees of the element. An upgraded badge paints its base part; its host is the line of
 *  text around that part, whose height depends on the font and the engine. */
function visible(el: Element): Element {
  return (el.localName === 'lr-badge' && el.shadowRoot?.querySelector('[part~="base"]')) || el;
}

const MEASURED = ['#first-group', '#first-group-after', '#active-group', '#active-group-after', 'lr-checkbox',
  '#checkbox-after', 'lr-badge', '#badge-line', 'lr-chat-composer', '#composer-after', '#composer-below', '#composer-below-after',
  'lr-radio', '#radio-after', '#radio-as-button', 'lr-radio-button', '#radio-button-after', '#bar', '#bar-labelled', '#bar-small', '#bar-after'] as const;

describe('reservations.css upgrade shift', () => {
  it('reserves tab group, tab, tab panel, checkbox, badge, radio, radio button, progress bar and chat composer (inline and below) at their upgraded size', async function () {
    oncePerPage(this);
    await loadStylesheet('tokens-root.css');
    await loadStylesheet('reservations.css');
    const root = await fixture<HTMLElement>(html`
      <div style="inline-size: 600px">
        <lr-tab-group id="first-group">
          <lr-tab panel="a">Alpha</lr-tab>
          <lr-tab panel="b">Beta</lr-tab>
          <lr-tab-panel name="a">Content A</lr-tab-panel>
          <lr-tab-panel name="b">Content B<br>second line</lr-tab-panel>
        </lr-tab-group>
        <p id="first-group-after">after</p>
        <lr-tab-group id="active-group">
          <lr-tab panel="a">Alpha</lr-tab>
          <lr-tab panel="b" active>Beta</lr-tab>
          <lr-tab-panel name="a">Content A</lr-tab-panel>
          <lr-tab-panel name="b" active>Content B<br>second line</lr-tab-panel>
        </lr-tab-group>
        <p id="active-group-after">after</p>
        <lr-checkbox>Opt in</lr-checkbox><span id="checkbox-after">after</span>
        <p id="badge-line"><lr-badge>New</lr-badge> after</p>
        <lr-chat-composer></lr-chat-composer>
        <p id="composer-after">after</p>
        <lr-chat-composer id="composer-below" actions-layout="below"></lr-chat-composer>
        <p id="composer-below-after">after</p>
        <lr-radio value="a">Basic</lr-radio><span id="radio-after">after</span>
        <div><lr-radio id="radio-as-button" appearance="button" value="b">Pro</lr-radio></div>
        <div><lr-radio-button value="c">Team</lr-radio-button><span id="radio-button-after">after</span></div>
        <lr-progress-bar id="bar" value="40"></lr-progress-bar>
        <lr-progress-bar id="bar-labelled" value="40">Uploading</lr-progress-bar>
        <lr-progress-bar id="bar-small" size="xs" value="40"></lr-progress-bar>
        <p id="bar-after">after</p>
      </div>
    `);
    for (const tagName of TAGS) expect(customElements.get(tagName) === undefined, `${tagName} must start undefined`).to.equal(true);
    const snapshot = (): Record<string, Box> =>
      Object.fromEntries(MEASURED.map((selector) => [selector, box(visible(root.querySelector(selector)!))]));
    const before = snapshot();
    expect(getComputedStyle(root.querySelector('#first-group > lr-tab-panel[name="b"]')!).display).to.equal('none');
    expect(getComputedStyle(root.querySelector('#active-group > lr-tab-panel[name="a"]')!).display).to.equal('none');

    await Promise.all([
      import('../components/lr-tab-group.js'),
      import('../components/lr-tab.js'),
      import('../components/lr-tab-panel.js'),
      import('../components/lr-checkbox.js'),
      import('../components/lr-badge.js'),
      import('../components/lr-chat-composer.js'),
      import('../components/lr-radio.js'),
      import('../components/lr-radio-button.js'),
      import('../components/lr-progress-bar.js'),
    ]);
    await waitUntil(() => TAGS.every((tagName) => customElements.get(tagName)), 'definitions did not load', { timeout: 5000 });
    for (const el of root.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>(TAGS.join(','))) {
      await el.updateComplete;
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const upgraded = snapshot();
    expect(visible(root.querySelector('lr-badge')!).localName, 'the base part of the badge').to.not.equal('lr-badge');

    const shifts: string[] = [];
    for (const selector of MEASURED) {
      const a = before[selector]!;
      const b = upgraded[selector]!;
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        // The badge's own block offset inside its line may differ by an engine's baseline rounding;
        // its line (#badge-line) and everything after it are still held to 1px.
        const tolerance = selector === 'lr-badge' && key === 'y' ? 2 : 1;
        if (Math.abs(a[key] - b[key]) > tolerance) shifts.push(`${selector} ${key}: reserved ${a[key]}, upgraded ${b[key]}`);
      }
    }
    expect(shifts).to.deep.equal([]);
  });

  it('lays out a vertical and an ordered timeline before upgrade at their upgraded size', async function () {
    oncePerPage(this);
    await loadStylesheet('tokens-root.css');
    await loadStylesheet('reservations.css');
    const root = await fixture<HTMLElement>(html`
      <div style="inline-size: 480px">
        <lr-timeline id="steps" ordered aria-label="Steps">
          <lr-timeline-item>Submit the form<span slot="timestamp">3 March</span><span slot="description">Online or at the desk.</span></lr-timeline-item>
          <lr-timeline-item variant="success">Pay the fee<span slot="description">Within ten working days.</span></lr-timeline-item>
          <lr-timeline-item>Collect the permit</lr-timeline-item>
        </lr-timeline>
        <p id="steps-after">after</p>
        <lr-timeline id="events" aria-label="Events">
          <lr-timeline-item>Created</lr-timeline-item>
          <lr-timeline-item>Approved<span slot="timestamp">today</span></lr-timeline-item>
        </lr-timeline>
        <p id="events-after">after</p>
      </div>
    `);
    const tags = ['lr-timeline', 'lr-timeline-item'];
    for (const tagName of tags) expect(customElements.get(tagName) === undefined, `${tagName} must start undefined`).to.equal(true);
    const items = [...root.querySelectorAll('lr-timeline-item')];
    const firstStep = items[0]!;
    expect(getComputedStyle(firstStep, '::before').content).to.include('counter');
    expect(getComputedStyle(firstStep, '::after').content).to.equal('""');
    expect(getComputedStyle(items[2]!, '::after').content).to.equal('none');
    const selectors = ['#steps', '#steps-after', '#events', '#events-after'];
    const snapshot = (): Record<string, Box> => ({
      ...Object.fromEntries(selectors.map((selector) => [selector, box(root.querySelector(selector)!)])),
      ...Object.fromEntries(items.map((item, index) => [`item ${index}`, box(item)])),
    });
    const before = snapshot();

    await import('../components/lr-timeline.js');
    await waitUntil(() => tags.every((tagName) => customElements.get(tagName)), 'definitions did not load', { timeout: 5000 });
    for (const el of root.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>(tags.join(','))) {
      await el.updateComplete;
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (const el of root.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>(tags.join(','))) {
      await el.updateComplete;
    }
    const upgraded = snapshot();
    const step = (firstStep.shadowRoot!.querySelector('[part="marker-number"]')?.textContent ?? '').trim();
    expect(step).to.equal('1');

    const shifts: string[] = [];
    for (const [selector, a] of Object.entries(before)) {
      const b = upgraded[selector]!;
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        if (Math.abs(a[key] - b[key]) > 1) shifts.push(`${selector} ${key}: reserved ${a[key]}, upgraded ${b[key]}`);
      }
    }
    expect(shifts).to.deep.equal([]);
  });

  it('reserves lr-icon, lr-callout, lr-empty and hidden lr-option close to their upgraded boxes', async function () {
    oncePerPage(this);
    await loadStylesheet('tokens-root.css');
    await loadStylesheet('reservations.css');
    const root = await fixture<HTMLElement>(html`
      <div style="inline-size: 480px; font-size: 16px">
        <p id="icon-line"><lr-icon id="ic" name="check"></lr-icon> Done</p>
        <lr-callout id="co">Status message text.</lr-callout>
        <p id="co-after">after callout</p>
        <lr-empty id="em"><span slot="heading">No items</span><span slot="description">Nothing yet.</span></lr-empty>
        <p id="em-after">after empty</p>
        <lr-option id="opt">Option label</lr-option>
      </div>
    `);
    const tags = ['lr-icon', 'lr-callout', 'lr-empty', 'lr-option'];
    for (const tagName of tags) {
      expect(customElements.get(tagName) === undefined, `${tagName} must start undefined`).to.equal(true);
    }
    expect(getComputedStyle(root.querySelector('#opt')!).display).to.equal('none');
    const selectors = ['#ic', '#icon-line', '#co', '#co-after', '#em', '#em-after'] as const;
    const snapshot = (): Record<string, Box> =>
      Object.fromEntries(selectors.map((selector) => [selector, box(root.querySelector(selector)!)]));
    const before = snapshot();

    await Promise.all([
      import('../components/lr-icon.js'),
      import('../components/lr-callout.js'),
      import('../components/lr-empty.js'),
      import('../components/lr-option.js'),
    ]);
    await waitUntil(() => tags.every((tagName) => customElements.get(tagName)), 'definitions did not load', { timeout: 5000 });
    for (const el of root.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>(tags.join(','))) {
      await el.updateComplete;
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const upgraded = snapshot();

    const shifts: string[] = [];
    for (const selector of selectors) {
      const a = before[selector]!;
      const b = upgraded[selector]!;
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        const tolerance = selector === '#ic' && key === 'y' ? 2 : 1;
        if (Math.abs(a[key] - b[key]) > tolerance) shifts.push(`${selector} ${key}: reserved ${a[key]}, upgraded ${b[key]}`);
      }
    }
    expect(shifts).to.deep.equal([]);
  });

  it('reserves lr-card, lr-stat, lr-flag and an lr-table of one row close to their upgraded boxes', async function () {
    oncePerPage(this);
    await loadStylesheet('tokens-root.css');
    await loadStylesheet('reservations.css');
    const root = await fixture<HTMLElement>(html`
      <div style="inline-size: 480px; font-size: 16px">
        <lr-card id="card">Card text.</lr-card>
        <p id="card-after">after card</p>
        <lr-card id="regions"><div slot="header">Title</div>Card text.<div slot="footer">Footer</div></lr-card>
        <p id="regions-after">after regions</p>
        <lr-card id="spaced" style="--spacing: 20px; --border-width: 3px">Card text.</lr-card>
        <p id="spaced-after">after spaced</p>
        <lr-stat id="stat" label="Total" value="10"></lr-stat>
        <p id="stat-after">after stat</p>
        <lr-stat id="wide-stat" orientation="horizontal" label="Total" value="10"></lr-stat>
        <p id="flag-line"><lr-flag id="flag" label="Lebanon" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'/%3E"></lr-flag> Lebanon</p>
        <p><lr-flag id="sized-flag" style="--lr-flag-size: 40px" label="Lebanon" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'/%3E"></lr-flag></p>
        <lr-table id="table" aria-label="Names"></lr-table>
        <p id="table-after">after table</p>
      </div>
    `);
    const tags = ['lr-card', 'lr-stat', 'lr-flag', 'lr-table'];
    for (const tagName of tags) expect(customElements.get(tagName) === undefined, `${tagName} must start undefined`).to.equal(true);
    const table = root.querySelector('#table') as HTMLElement & { columns: unknown; rows: unknown };
    const selectors = Array.from(root.querySelectorAll('[id]'), el => `#${el.id}`);
    const snapshot = (): Record<string, Box> => Object.fromEntries(selectors.map(selector => [selector, box(root.querySelector(selector)!)]));
    const before = snapshot();

    await Promise.all([
      import('../components/lr-card.js'),
      import('../components/lr-stat.js'),
      import('../components/lr-flag.js'),
      import('../components/lr-table.js'),
    ]);
    table.columns = [{ key: 'name', label: 'Name', cell: (row: { name: string }) => row.name }];
    table.rows = [{ name: 'Alpha' }];
    for (const el of root.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>(tags.join(','))) await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const upgraded = snapshot();

    const shifts: string[] = [];
    for (const selector of selectors) {
      const [a, b] = [before[selector]!, upgraded[selector]!];
      // A shift accumulates down the page, so each box is judged by its size only.
      for (const key of ['w', 'h'] as const) {
        if (Math.abs(a[key] - b[key]) > 2) shifts.push(`${selector} ${key}: reserved ${a[key]}, upgraded ${b[key]}`);
      }
    }
    expect(shifts).to.deep.equal([]);
  });

  it('reserves block form fields, lr-lite-chart, lr-qr-code and client-render surfaces with matching display and size', async function () {
    oncePerPage(this);
    await loadStylesheet('tokens-root.css');
    await loadStylesheet('reservations.css');
    const root = await fixture<HTMLElement>(html`
      <div style="inline-size: 480px; font-size: 16px">
        <lr-input id="r-input"></lr-input>
        <lr-number-input id="r-number"></lr-number-input>
        <lr-select id="r-select"></lr-select>
        <lr-combobox id="r-combobox"></lr-combobox>
        <lr-date-input id="r-date"></lr-date-input>
        <lr-phone-input id="r-phone"></lr-phone-input>
        <lr-lite-chart id="r-chart"></lr-lite-chart>
        <lr-qr-code id="r-qr"></lr-qr-code>
        <lr-video id="r-video"></lr-video>
      </div>
    `);
    for (const id of ['r-input', 'r-number', 'r-select', 'r-combobox', 'r-date', 'r-phone']) {
      const el = root.querySelector(`#${id}`)!;
      expect(getComputedStyle(el).display, id).to.equal('block');
      expect(Math.round(el.getBoundingClientRect().height), id).to.equal(36);
    }
    const chart = root.querySelector('#r-chart')!;
    expect(getComputedStyle(chart).display).to.equal('block');
    expect(Math.round(chart.getBoundingClientRect().height)).to.equal(280);
    expect(getComputedStyle(root.querySelector('#r-qr')!).display).to.equal('inline-flex');
    const video = root.querySelector('#r-video')!;
    expect(getComputedStyle(video).display).to.equal('block');
    expect(Math.round(video.getBoundingClientRect().height)).to.equal(270);
  });
});
