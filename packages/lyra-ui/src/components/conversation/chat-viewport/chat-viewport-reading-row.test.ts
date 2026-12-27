import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import '../../lr-chat-message.js';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import { nextFrame, twoFrames } from '../../../../test/frames.js';
import { findReadingRow } from './reading-row.js';

const box = (tagName: string, height: number, text = '', style = ''): HTMLElement => {
  const el = document.createElement(tagName);
  el.textContent = text;
  el.style.cssText = `display:block;box-sizing:border-box;margin:0;min-block-size:${height}px;${style}`;
  return el;
};
const message = (text: string) => box('lr-chat-message', 40, text);
const plain = (text: string) => box('div', 60, text);
const list = (count: number, make = message, prefix = 'Message') => Array.from({ length: count }, (_, i) => make(`${prefix} ${i}`));
const wrap = (rows: readonly HTMLElement[], style = '', tagName = 'div'): HTMLElement => {
  const el = document.createElement(tagName);
  el.style.cssText = style;
  el.append(...rows);
  return el;
};

const scrollOf = (el: LyraChatViewport) => el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
const offsetIn = (scroll: HTMLElement, child: Element) => child.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
async function frames(): Promise<void> {
  for (let i = 0; i < 4; i++) await twoFrames();
}

/** A released transcript of `rows`, scrolled to `top`. */
async function mount(rows: readonly HTMLElement[], top = 0): Promise<{ el: LyraChatViewport; scroll: HTMLElement }> {
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement('lr-chat-viewport');
  el.style.blockSize = '400px';
  el.follow = false;
  el.append(...rows);
  parent.append(el);
  await frames();
  const scroll = scrollOf(el);
  scroll.scrollTop = top;
  await frames();
  return { el, scroll };
}

const button = () => box('button', 30, 'Show earlier messages');
const dateLine = (style = '') => box('div', 20, 'Today', style);

/** One application element that renders the whole transcript in its own shadow root. */
const shadowed = (rows: readonly HTMLElement[]): HTMLElement => {
  const host = box('div', 0);
  host.attachShadow({ mode: 'open' }).append(document.createElement('style'), wrap(rows));
  return host;
};

/** Each shape: the direct children of the viewport for the given messages. */
const shapes: Record<string, (rows: HTMLElement[]) => HTMLElement[]> = {
  'one wrapper': rows => [wrap(rows, 'display:flex;flex-direction:column;gap:8px')],
  'one wrapper without a box': rows => [wrap(rows, 'display:contents')],
  'one element with its own shadow root': rows => [shadowed(rows)],
  'a button before direct messages': rows => [button(), ...rows],
  'a button before a wrapper': rows => [wrap([button()]), wrap(rows)],
  'a wrapper with a date line first': rows => [wrap([dateLine(), ...rows])],
  'a section with a sticky date': rows => [wrap([dateLine('position:sticky;inset-block-start:0'), ...rows], '', 'section')],
};

describe('the reading position in a transcript with wrappers and other rows', () => {
  for (const [name, build] of Object.entries(shapes)) {
    for (const top of [0, 500]) {
      it(`holds the message at offset ${top} with ${name}`, async () => {
        const rows = list(40);
        const { el, scroll } = await mount(build(rows), top);
        const reading = rows.find(row => offsetIn(scroll, row) + row.offsetHeight > 21)!;
        const before = offsetIn(scroll, reading);
        const older = list(10, message, 'Older');
        rows[0]!.before(...older);
        await frames();
        expect(offsetIn(scroll, reading)).to.be.closeTo(before, 1.5);
        older[3]!.style.minBlockSize = '240px';
        await frames();
        expect(offsetIn(scroll, reading)).to.be.closeTo(before, 1.5);
        expect(el.follow).to.equal(false);
      });
    }
  }

  it('holds plain rows below a button and inside one wrapper', async () => {
    for (const build of [shapes['one element with its own shadow root']!, shapes['a button before direct messages']!, shapes['one wrapper']!, shapes['a button before a wrapper']!]) {
      const rows = list(20, plain);
      const { scroll } = await mount(build(rows));
      const before = offsetIn(scroll, rows[0]!);
      rows[0]!.before(...list(10, plain, 'Older'));
      await frames();
      expect(offsetIn(scroll, rows[0]!)).to.be.closeTo(before, 1.5);
    }
  });

  // A scroll from a task reports before the resize of the same frame; one from a frame callback after it.
  for (const [when, wrapped] of [['task', true], ['task', false], ['animation frame', true], ['animation frame', false]] as const) {
    it(`accepts the application's own correction (${when}, ${wrapped ? 'wrapped' : 'direct'} messages)`, async () => {
      const rows = list(50);
      const { scroll } = await mount(wrapped ? [wrap(rows)] : rows);
      const before = offsetIn(scroll, rows[0]!);
      const older = list(50, message, 'Older');
      await (when === 'task' ? aTimeout(0) : nextFrame());
      rows[0]!.before(...older);
      scroll.scrollTop += offsetIn(scroll, rows[0]!);
      await frames();
      expect(offsetIn(scroll, rows[0]!)).to.be.closeTo(before, 1.5);
      for (const row of older) row.style.minBlockSize = '90px';
      await frames();
      expect(offsetIn(scroll, rows[0]!)).to.be.closeTo(before, 1.5);
    });
  }

  it('stays where the application scrolls after adding history', async () => {
    const rows = list(50);
    const { scroll } = await mount([wrap(rows)]);
    const older = list(50, plain, 'Older');
    rows[0]!.before(...older);
    scroll.scrollTop += offsetIn(scroll, older[20]!);
    await frames();
    expect(offsetIn(scroll, older[20]!)).to.be.closeTo(0, 1.5);
  });

  for (const [when, pause] of [['task', () => aTimeout(0)], ['animation frame', nextFrame]] as const) {
    it(`adds a reader's scroll in the same ${when} to the correction`, async () => {
      const rows = list(50);
      const { scroll } = await mount([wrap(rows)]);
      const before = offsetIn(scroll, rows[0]!);
      await pause();
      rows[0]!.before(...list(10, message, 'Older'));
      scroll.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true }));
      scroll.scrollTop = 30;
      await frames();
      expect(offsetIn(scroll, rows[0]!)).to.be.closeTo(before - 30, 1.5);
    });
  }

  it('holds the message below a button that is still in view after a short scroll', async () => {
    const rows = list(30);
    const { scroll } = await mount([button(), ...rows], 8);
    const before = offsetIn(scroll, rows[0]!);
    for (const prefix of ['Older', 'Oldest']) {
      rows[0]!.before(...list(5, message, prefix));
      await frames();
      expect(offsetIn(scroll, rows[0]!)).to.be.closeTo(before, 1.5);
    }
  });

  it('keeps a row above the message in place when that row itself grows', async () => {
    const card = box('div', 60, 'Tool call');
    const rows = list(30);
    const { scroll } = await mount([card, ...rows]);
    const before = offsetIn(scroll, card);
    card.style.minBlockSize = '180px';
    await frames();
    expect(offsetIn(scroll, card)).to.be.closeTo(before, 1.5);
    const reading = offsetIn(scroll, rows[0]!);
    rows[0]!.before(...list(5, message, 'Older'));
    await frames();
    expect(offsetIn(scroll, rows[0]!)).to.be.closeTo(reading, 1.5);
  });

  it('holds the message when the button goes with the last history', async () => {
    const earlier = button();
    const rows = list(30);
    const { scroll } = await mount([earlier, ...rows]);
    const before = offsetIn(scroll, rows[0]!);
    earlier.replaceWith(...list(10, message, 'Older'));
    await frames();
    expect(offsetIn(scroll, rows[0]!)).to.be.closeTo(before, 1.5);
  });

  it('starts from the present view when the remembered message is hidden or removed, and after a reconnect', async () => {
    const rows = list(40);
    const { el, scroll } = await mount([wrap(rows)]);
    rows[0]!.style.display = 'none';
    await frames();
    rows[1]!.remove();
    await frames();
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await frames();
    scroll.scrollTop = 0;
    await frames();
    const before = offsetIn(scroll, rows[2]!);
    rows[2]!.before(...list(10, message, 'Older'));
    await frames();
    expect(offsetIn(scroll, rows[2]!)).to.be.closeTo(before, 1.5);
  });
});

describe('findReadingRow', () => {
  /** The found row and the rows above it, by id, for a 200px high view at the top of `markup`. */
  async function find(markup: ReturnType<typeof html>): Promise<string> {
    const root = await fixture<HTMLElement>(html`<div style="inline-size:300px">${markup}</div>`);
    const { left, top } = root.getBoundingClientRect();
    const found = findReadingRow(Array.from(root.children) as HTMLElement[], new DOMRect(left, top, 300, 200));
    return found ? `${found.element.id}|${found.above.map(row => row.id).join()}|${found.isMessage}` : 'none';
  }

  it('finds nothing without a rendered row', async () => {
    expect(await find(html``)).to.equal('none');
    expect(await find(html`<p hidden id="a">A</p>`)).to.equal('none');
  });

  it('returns a lone button, and a large row over a message below the middle', async () => {
    expect(await find(html`<button id="more">More</button>`)).to.equal('more||false');
    expect(await find(html`<div id="card" style="height:150px">Card</div><lr-chat-message id="m">M</lr-chat-message>`)).to.equal('card||false');
  });

  it('does not enter a scroller, a row with its own text, or a wrapper whose rows are out of view', async () => {
    const rows = html`<div id="a" style="height:300px">A</div>`;
    expect(await find(html`<div id="box" style="height:300px;overflow:auto">${rows}</div>`)).to.equal('box||false');
    expect(await find(html`<div id="box">Text ${rows}</div>`)).to.equal('box||false');
    expect(await find(html`<div id="box" style="padding-block-start:250px">${rows}</div>`)).to.equal('box||false');
  });

  it('keeps an element whose content is its own text, whatever its shadow root holds', async () => {
    const host = await fixture<HTMLElement>(html`<div style="height:300px">Text</div>`);
    host.id = 'host';
    host.attachShadow({ mode: 'open' }).append(wrap([document.createElement('slot')]));
    expect(findReadingRow([host], host.getBoundingClientRect())!.element.id).to.equal('host');
  });

  it('looks through a forwarded slot', async () => {
    const host = await fixture<HTMLElement>(html`<div><lr-chat-message id="m">M</lr-chat-message></div>`);
    const root = host.attachShadow({ mode: 'open' });
    const wrapper = wrap([document.createElement('slot')]);
    root.append(wrapper);
    await nextFrame();
    const found = findReadingRow([wrapper], host.getBoundingClientRect());
    expect(found!.element.id).to.equal('m');
  });

  for (const row of ['lr-chat-message', 'div']) it(`descends into a short shadow transcript wrapper of ${row} rows beside a style tag and hidden sibling`, async () => {
    const host = await fixture<HTMLElement>(html`<div style="display:block;height:300px"></div>`);
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = '.row { display: block; height: 40px; }';
    const hiddenSibling = document.createElement('div');
    hiddenSibling.hidden = true;
    const rows = [box(row, 40, 'First'), box(row, 40, 'Second')];
    rows[0]!.id = 'first-msg';
    rows[1]!.id = 'second-msg';
    const listWrapper = wrap(rows);
    listWrapper.id = 'transcript-wrapper';
    root.append(style, hiddenSibling, listWrapper);
    await nextFrame();
    const found = findReadingRow([host], host.getBoundingClientRect());
    expect(found?.element.id).to.equal('first-msg');
  });
});
