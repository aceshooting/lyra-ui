import { glyphRect } from '../../../../test/geometry.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-terminal.js';
import type { LyraTerminal } from '../../lr-terminal.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { settleClipboard, settleVirtualList } from '../../../../test/terminal-fixtures.js';

async function assertTokenizedPointerBackground(
  target: HTMLElement,
  hover: string,
  active: string,
  description: string,
): Promise<void> {
  try {
    await hoverUntilMatched(target, `${description} never registered :hover`);
    await waitUntil(
      () => getComputedStyle(target).backgroundColor === hover,
      `${description} hover background never reached ${hover}`,
    );
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => target.matches(':active') && getComputedStyle(target).backgroundColor === active,
      `${description} active background never reached ${active}`,
    );
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
}

describe('lr-terminal: inverse, hover', () => {
  it('pressing End in the viewport re-engages follow via the same jump-to-latest path', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const released = oneEvent(el, 'lr-follow-change');
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', {
      detail: { start: 0, end: 0 },
      bubbles: true,
      composed: true,
    }));
    expect((await released as CustomEvent<{ following: boolean }>).detail.following).to.be.false;
    await el.updateComplete;
    const listener = oneEvent(el, 'lr-follow-change');
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
    viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    const event = (await listener) as CustomEvent<{ following: boolean }>;
    expect(event.detail.following).to.be.true;
    expect(el.follow).to.be.true;
  });

  it('write() recomputes search matches when scrollback trimming drops a matched line, clamping an out-of-range active index', async () => {
    const el = (await fixture(html`<lr-terminal max-scrollback="3"></lr-terminal>`)) as LyraTerminal;
    el.write('error\nerror\nerror');
    await el.updateComplete;
    await el.search('error');
    el.searchNext();
    el.searchNext();
    const priv = el as unknown as { searchActiveIndex: number; searchMatches: { lineNumber: number }[] };
    expect(priv.searchActiveIndex).to.equal(2);
    el.write('\nx'); // trims line 1 ('error') out of the 3-line scrollback -- searchQuery is
    // still set at this point, so this write() also exercises the writeInternal() recompute path.
    await el.updateComplete;
    expect(priv.searchMatches).to.have.lengthOf(2);
    expect(priv.searchActiveIndex).to.equal(0); // clamped back into range rather than left dangling at 2
  });

  it('write() clears the active search index to -1 when scrollback trimming removes the last remaining match', async () => {
    const el = (await fixture(html`<lr-terminal max-scrollback="1"></lr-terminal>`)) as LyraTerminal;
    el.write('error');
    await el.updateComplete;
    await el.search('error');
    const priv = el as unknown as { searchActiveIndex: number; searchMatches: { lineNumber: number }[] };
    expect(priv.searchActiveIndex).to.equal(0);
    el.write('\nx'); // trims the only 'error' line out of the 1-line scrollback
    await el.updateComplete;
    expect(priv.searchMatches).to.have.lengthOf(0);
    expect(priv.searchActiveIndex).to.equal(-1);
  });

  it('Enter or Space on a highlighted line activates it, same as a click', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 2, end: 2 }, tone: 'warning' }];
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = list.shadowRoot!.querySelector('[data-line-number="2"]') as HTMLElement;
    const enterListener = oneEvent(el, 'lr-highlight-activate');
    line.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(((await enterListener) as CustomEvent<{ highlightId: string }>).detail.highlightId)
      .to.equal('h1');
    const spaceListener = oneEvent(el, 'lr-highlight-activate');
    line.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(((await spaceListener) as CustomEvent<{ highlightId: string }>).detail.highlightId)
      .to.equal('h1');
  });

  it('a synchronously-throwing clipboard write emits failure without false success', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => {
          throw new Error('denied');
        },
      },
    });
    try {
      const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
      el.write('secret');
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      let copies = 0;
      el.addEventListener('lr-copy', () => { copies += 1; });
      const errorListener = oneEvent(el, 'lr-copy-error');
      button.click();
      const errorEvent = (await errorListener) as CustomEvent<{ ok: false; text: string; reason: string; error: unknown }>;
      expect(errorEvent.detail.ok).to.equal(false);
      expect(errorEvent.detail.text).to.equal('secret');
      expect(errorEvent.detail.reason).to.equal('failed');
      expect(copies).to.equal(0);
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal('Copy failed');
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
  });

  it('copy button label swaps to the localized "copied" confirmation, then reverts after ~1.5s', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    try {
      const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
      el.write('hi');
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      expect(button.textContent!.trim()).to.equal('Copy');
      button.click();
      await settleClipboard(el);
      expect(button.textContent!.trim()).to.equal('Copied!');
      await waitUntil(() => button.textContent!.trim() === 'Copy', 'copied feedback reverted', { timeout: 5000 });
      expect(button.textContent!.trim()).to.equal('Copy');
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('coalesces multiple write() bursts inside one throttle window into a single announcement', async () => {
    const el = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    el.write('first chunk');
    el.write('second chunk');
    await el.updateComplete;
    const region = el.shadowRoot!.querySelector('[part="announcer"]')!;
    await waitUntil(() => region.textContent !== '', 'announcement rendered');
    expect(region.textContent).to.equal('first chunk\nsecond chunk');
  });

  it('announces the visible logical output without ANSI or editing control sequences', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal announce-output></lr-terminal>`);
    el.write('\x1b[31mabc\rX\tY\bZ\x1b[0m');
    await el.updateComplete;
    const visible = 'Xbc     Z';
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="announcer"]')!.textContent === visible,
      'announcement rendered',
    );
    expect(el.getPlainText()).to.equal(visible);
    expect(el.shadowRoot!.querySelector('[part="announcer"]')!.textContent).to.equal(visible);
    expect(el.shadowRoot!.querySelector('[part="announcer"]')!.textContent).not.to.match(/[\u001b\r\t\b]/);
  });

  it('cancels queued output when clear(), content replacement, or announce-output=false invalidates it', async () => {
    const el = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    const region = el.shadowRoot!.querySelector('[part="announcer"]')!;

    el.write('cleared before speech');
    el.clear();
    // wait-reason: asserting nothing is announced; the announcer throttle is a real timer
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(region.textContent).to.equal('');

    el.write('stale before replacement');
    el.content = 'replacement output';
    await el.updateComplete;
    await waitUntil(() => region.textContent === 'replacement output', 'replacement announced');
    expect(region.textContent).to.equal('replacement output');

    region.textContent = '';
    el.write('disabled before speech');
    el.announceOutput = false;
    await el.updateComplete;
    // wait-reason: asserting nothing is announced; the announcer throttle is a real timer
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(region.textContent).to.equal('');
  });

  it('lr-text-select resolves a null anchor when a selection endpoint is not inside any mounted line', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('first\nsecond');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
    const scaffold = document.createTextNode('viewport text');
    viewport.append(scaffold);
    const range = document.createRange();
    range.setStart(scaffold, 0);
    range.setEnd(scaffold, scaffold.data.length);
    const fakeSelection = {
      isCollapsed: false,
      anchorNode: scaffold,
      focusNode: scaffold,
      getRangeAt: () => range,
    } as unknown as Selection;
    (list.shadowRoot as unknown as { getSelection: () => Selection }).getSelection = () => fakeSelection;
    const listener = oneEvent(el, 'lr-text-select');
    el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    const event = (await listener) as CustomEvent<{ text: string; anchor: unknown }>;
    expect(event.detail.text).to.equal('viewport text');
    expect(event.detail.anchor).to.be.null;
  });

  it('lr-text-select falls back to empty rects when reading the selection range throws', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('first\nsecond');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = list.shadowRoot!.querySelector('[data-line-number="1"]') as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(line);
    Object.defineProperty(range, 'getClientRects', {
      configurable: true,
      value: () => { throw new Error('no rects'); },
    });
    const fakeSelection = {
      isCollapsed: false,
      anchorNode: line,
      focusNode: line,
      getRangeAt: () => range,
    } as unknown as Selection;
    (list.shadowRoot as unknown as { getSelection: () => Selection }).getSelection = () => fakeSelection;
    const listener = oneEvent(el, 'lr-text-select');
    el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    const event = (await listener) as CustomEvent<{ text: string; rects: readonly DOMRectReadOnly[] }>;
    expect(event.detail.text).to.equal('first');
    expect(event.detail.rects).to.deep.equal([]);
  });

  it('renders bold/dim/italic/underline/inverse SGR styles, including inverse swapping fg/bg', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write(
      '\x1b[1mbold\x1b[22m\x1b[2mdim\x1b[22m\x1b[3mitalic\x1b[23m\x1b[4munderline\x1b[24m\x1b[7;41minverse\x1b[0m',
    );
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const spans = [...list.shadowRoot!.querySelectorAll('[data-line-number="1"] span')] as HTMLElement[];
    const byText = (t: string): HTMLElement => spans.find((s) => s.textContent === t)!;
    expect(byText('bold').style.fontWeight).to.equal('bold');
    expect(byText('dim').style.opacity).to.equal('0.7');
    expect(byText('italic').style.fontStyle).to.equal('italic');
    expect(byText('underline').style.textDecoration).to.equal('underline');
    const inverse = byText('inverse');
    // \x1b[41m set an explicit background (red); inverse swaps it into `color`, and the unset
    // foreground's own fallback var into `background-color`.
    expect(inverse.style.color).to.equal('var(--lr-terminal-bg-red)');
    expect(inverse.style.backgroundColor).to.equal('var(--lr-color-text)');
  });

  it('uses the terminal surface as inverse foreground when no explicit background exists', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    el.write('\x1b[7minverse-default\x1b[0m');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const segment = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="1"] span')!;
    expect(segment.style.color).to.equal('var(--lr-terminal-surface-color, var(--lr-color-surface-raised))');
    expect(segment.style.backgroundColor).to.equal('var(--lr-color-text)');
  });

  it('uses a live terminal surface token for card chrome and inverse ANSI while plain remains transparent', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div><lr-terminal></lr-terminal></div>`);
    const el = parent.querySelector<LyraTerminal>('lr-terminal')!;
    el.write('\x1b[7minverse-default\x1b[0m');
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const segment = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="1"] span')!;

    parent.style.setProperty('--lr-terminal-surface-color', 'rgb(7, 8, 9)');
    expect(getComputedStyle(base).backgroundColor).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(segment).color).to.equal('rgb(7, 8, 9)');

    el.frame = 'plain';
    await el.updateComplete;
    expect(getComputedStyle(base).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('omits the toolbar entirely when without-copy-button is set and downloadable is false', async () => {
    const el = (await fixture(
      html`<lr-terminal without-copy-button .downloadable=${false}></lr-terminal>`,
    )) as LyraTerminal;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="toolbar"]')) === null).to.be.true;
  });

  it('renders only the download button when without-copy-button is set and downloadable is true', async () => {
    const el = (await fixture(html`<lr-terminal without-copy-button downloadable></lr-terminal>`)) as LyraTerminal;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="copy-button"]')) === null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="download-button"]')).to.exist;
  });

  it('without-wrap uses a fixed 24px row-height on the virtual list instead of "auto"', async () => {
    const el = (await fixture(html`<lr-terminal without-wrap></lr-terminal>`)) as LyraTerminal;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    expect(list.getAttribute('row-height')).to.equal('24');
  });

  it('without-wrap makes the painted line span its full horizontal scroll extent', async () => {
    const container = document.createElement('div');
    container.style.inlineSize = '320px';
    const el = await fixture<LyraTerminal>(html`
      <lr-terminal without-wrap .highlights=${[
        { id: 'long', anchor: { kind: 'line-range', start: 1 }, tone: 'danger' },
      ]}></lr-terminal>
    `, { parentNode: container });
    el.write('unbroken'.repeat(200));
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="1"]')!;
    expect(line.getBoundingClientRect().width).to.be.greaterThan(320);
    expect(Math.abs(line.getBoundingClientRect().width - line.scrollWidth)).to.be.lessThan(2);
  });

  it('exports the virtualized line part so a consumer stylesheet reaches it', async () => {
    // `line` is rendered inside <lr-virtual-list>'s own shadow root, two hops from a consumer:
    // without exportparts on that element, lr-terminal::part(line) matches nothing at all.
    const style = document.createElement('style');
    style.textContent = 'lr-terminal::part(line) { padding-block-start: 3px; }';
    document.head.append(style);
    try {
      const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
      el.content = 'alpha\nbravo';
      await el.updateComplete;
      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      const line = list.shadowRoot!.querySelector('[part="line"]') as HTMLElement;
      expect(line.getAttribute('data-line-number')).to.equal('1');
      expect(getComputedStyle(line).paddingBlockStart).to.equal('3px');
    } finally {
      style.remove();
    }
  });

  // :focus-visible follows the page's last input modality, and a real press elsewhere in this file
  // switches it to pointer. focusByKeyboard() sets keyboard modality first, so these assertions
  // hold in any order.
  for (const part of ['copy-button', 'download-button', 'jump-to-latest']) {
    it(`gives ${part} a visible :focus-visible outline, matching its :hover/:active treatment`, async () => {
      const el = (await fixture(html`<lr-terminal downloadable></lr-terminal>`)) as LyraTerminal;
      // jump-to-latest only renders once the viewport has stopped following the tail -- see the
      // hover/press test below for why `follow` is set only after this settling delay.
      el.write('a\nb\nc');
      await el.updateComplete;
      await settleVirtualList(el);
      el.follow = false;
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLButtonElement;
      expect((button) != null, `${part} must be rendered for this fixture`).to.equal(true);
      await focusByKeyboard(button);
      expect(getComputedStyle(button).outlineStyle, `${part} :focus-visible outlineStyle`).to.equal('solid');
      expect(getComputedStyle(button).outlineWidth, `${part} :focus-visible outlineWidth`).to.equal('3px');
    });
  }

  it('floors copy, download and jump-to-latest at the shared action hit area', async () => {
    const el = (await fixture(html`<lr-terminal
      downloadable
      style="--lr-icon-button-size: 44px; --lr-button-size-m: 44px"
    ></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    await el.updateComplete;
    await settleVirtualList(el);
    el.follow = false;
    await el.updateComplete;
    for (const part of ['copy-button', 'download-button', 'jump-to-latest']) {
      const box = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!.getBoundingClientRect();
      expect(box.height, `${part} height`).to.be.at.least(44);
      expect(box.width, `${part} width`).to.be.at.least(44);
    }
  });

  it('gives an interactive (highlight-owning) line a visible :focus-visible outline', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    // No tone: a toned highlight sets its background inline (styleMap), which would mask the
    // CSS hover/focus-visible background below it under the same specificity rules the class
    // doc's `lineStateStyle` comment already spells out for this component.
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 2, end: 2 } }];
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = list.shadowRoot!.querySelector('[data-line-number="2"]') as HTMLElement;
    expect(line.getAttribute('tabindex')).to.equal('0');
    await focusByKeyboard(line);
    expect(getComputedStyle(line).outlineStyle, 'line :focus-visible outlineStyle').to.equal('solid');
    expect(getComputedStyle(line).outlineWidth, 'line :focus-visible outlineWidth').to.equal('3px');
  });

  it('uses inherited toolbar and line hover/active background tokens in their live pointer states', async () => {
    const parent = await fixture<HTMLDivElement>(html`
      <div
        style="--lr-terminal-toolbar-button-hover-bg: rgb(1, 2, 3); --lr-terminal-toolbar-button-active-bg: rgb(4, 5, 6); --lr-terminal-line-hover-bg: rgb(7, 8, 9); --lr-terminal-line-active-bg: rgb(10, 11, 12)"
      ><lr-terminal></lr-terminal></div>
    `);
    const el = parent.querySelector<LyraTerminal>('lr-terminal')!;
    el.write('highlighted terminal line');
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 1, end: 1 } }];
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="1"]')!;
    const preventCopy = (event: Event): void => event.stopImmediatePropagation();
    button.addEventListener('click', preventCopy, { capture: true });
    try {
      await assertTokenizedPointerBackground(
        button,
        'rgb(1, 2, 3)',
        'rgb(4, 5, 6)',
        'terminal toolbar button',
      );
      await assertTokenizedPointerBackground(
        line,
        'rgb(7, 8, 9)',
        'rgb(10, 11, 12)',
        'terminal line',
      );
    } finally {
      button.removeEventListener('click', preventCopy, { capture: true });
    }
  });

  for (const part of ['copy-button', 'download-button', 'jump-to-latest']) {
    it(`tints ${part} on hover, and further again while pressed`, async () => {
      const el = (await fixture(html`<lr-terminal downloadable></lr-terminal>`)) as LyraTerminal;
      // jump-to-latest only renders once the viewport has stopped following the tail. `follow` is
      // set only after the virtual list's own initial visible-range events have settled: those
      // re-derive `follow` from whether the last line is on screen, so an earlier assignment gets
      // silently undone a few milliseconds later and the pill disappears mid-test.
      el.write('a\nb\nc');
      await el.updateComplete;
      await settleVirtualList(el);
      el.follow = false;
      await el.updateComplete;
      // Re-queried on every read rather than captured once: this component re-renders while the
      // pointer commands are in flight (each is a real round-trip through the test runner), and a
      // getComputedStyle() call against a node Lit has already swapped out returns '' for every
      // property -- which reads as "hover did nothing" instead of failing honestly.
      const button = (): HTMLButtonElement =>
        el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLButtonElement;
      expect((button()) != null, `${part} must be rendered for this fixture`).to.equal(true);
      const rest = getComputedStyle(button()).backgroundColor;
      try {
        // sendMouse positions are window coordinates, so a target below the fold is simply
        // unreachable — the pointer lands on nothing and the test reports "hover did nothing". The
        // jump-to-latest pill sits at the far bottom of a 20rem viewport and hits exactly that.
        // hoverUntilMatched() scrolls the target into view, then re-reads its rect and
        // re-dispatches until the browser has actually applied :hover -- sendMouse's own promise
        // only means the synthesized command completed, never that the native pointer event was
        // processed, and this component's late layout settle can move the target under it.
        // Both rendered colours are then polled rather than read straight after the command; the
        // empty-string guard keeps a getComputedStyle() against a swapped-out node (which returns
        // '' for every property) from reading as "the colour changed".
        await hoverUntilMatched(button(), `${part} never registered :hover`);
        let hovered = rest;
        await waitUntil(() => {
          const current = getComputedStyle(button()).backgroundColor;
          hovered = current;
          return current !== '' && current !== rest;
        }, 'hover must move the fill off its resting colour');
        await sendMouse({ type: 'down' });
        let pressed = hovered;
        await waitUntil(() => {
          const current = getComputedStyle(button()).backgroundColor;
          pressed = current;
          return current !== '' && current !== hovered;
        }, 'pressed must be visibly stronger than hover, not identical to it');
        await sendMouse({ type: 'up' });
        expect(hovered, 'hover must move the fill off its resting colour').to.not.equal(rest);
        expect(pressed, 'pressed must be visibly stronger than hover, not identical to it').to.not.equal(
          hovered,
        );
        expect(pressed).to.not.equal(rest);
      } finally {
        await resetMouse();
      }
    });
  }

  it('tints an interactive (highlight-owning) line on hover', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 2, end: 2 } }];
    await el.updateComplete;
    // Matches the copy/download/jump-to-latest hover tests above: the virtual list's own
    // initial visible-range/row-measurement events are still settling right after write(), and
    // an early getBoundingClientRect() races that settling -- the row can shift under the
    // pointer between this capture and sendMouse's round trip, landing the hover on nothing.
    await settleVirtualList(el);
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = (): HTMLElement => list.shadowRoot!.querySelector('[data-line-number="2"]') as HTMLElement;
    const rest = getComputedStyle(line()).backgroundColor;
    try {
      // hoverUntilMatched() scrolls the row into view, then re-reads its rect and re-dispatches
      // until :hover really matches -- a single move can land on nothing when the row shifts
      // between the rect capture and the command's round trip. The tint is then polled; reading
      // it straight after sendMouse samples before the native pointer event was processed.
      await hoverUntilMatched(line(), 'the interactive line never registered :hover');
      let hovered = rest;
      await waitUntil(() => {
        const current = getComputedStyle(line()).backgroundColor;
        hovered = current;
        return current !== '' && current !== rest;
      }, 'hover must move the fill off its resting colour');
      expect(hovered, 'hover must move the fill off its resting colour').to.not.equal(rest);
    } finally {
      await resetMouse();
    }
  });

  it('preserves a semantic danger highlight through real pointer hover', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    el.write('danger line');
    el.highlights = [{ id: 'danger', anchor: { kind: 'line-range', start: 1 }, tone: 'danger' }];
    await el.updateComplete;
    await settleVirtualList(el);
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="1"]')!;
    expect(line.getAttribute('part')).to.contain('line-highlight-danger');
    const rest = getComputedStyle(line).backgroundColor;
    try {
      // "hover changed nothing" cannot be polled -- a pointer event the browser has not processed
      // yet reads exactly like a correctly inert one. So prove the pointer arrived
      // (hoverUntilMatched scrolls the row in, re-reads its rect and re-dispatches until :hover
      // matches), then give the browser two frames to apply any tint before reading back.
      await hoverUntilMatched(line, 'the danger-toned line never registered :hover');
      await settlePointer();
      expect(getComputedStyle(line).backgroundColor).to.equal(rest);
    } finally {
      await resetMouse();
    }
  });
});

it('normalizes duplicate highlight ids first-wins before line ownership', async () => {
  const el = await fixture<LyraTerminal>(html`
    <lr-terminal
      .content=${'first\nsecond'}
      .highlights=${[
        { id: 'same', anchor: { kind: 'line-range', start: 1 }, tone: 'success' },
        { id: 'same', anchor: { kind: 'line-range', start: 2 }, tone: 'danger' },
      ] satisfies LyraHighlight[]}
    ></lr-terminal>
  `);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  const first = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="1"]')!;
  const second = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="2"]')!;
  expect(first.getAttribute('part')).to.contain('line-highlight-success');
  expect(second.getAttribute('part')).not.to.contain('line-highlight-danger');
});

it('searchNext/searchPrevious resolve a boolean, matching the shared viewer search contract', async () => {
  // `internal/text-viewer-target.ts`'s `LyraTextViewerTarget` declares both as
  // `Promise<boolean>`. These returned `void`, so a host driving several viewers through that one
  // typed surface -- `if (await viewer.searchNext())` -- got `undefined` here and took the
  // "nothing to move to" branch on every press, while every other viewer returned a real boolean.
  const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('error: bad\ninfo: ok\nerror: worse');
    await el.updateComplete;
  await el.updateComplete;

  expect(await el.search('error')).to.be.greaterThan(0);
  expect(await el.searchNext(), 'moved to the next match').to.be.true;
  expect(await el.searchPrevious(), 'moved to the previous match').to.be.true;

  expect(await el.search('__definitely_absent__')).to.equal(0);
  expect(await el.searchNext(), 'no matches to move to').to.be.false;
  expect(await el.searchPrevious(), 'no matches to move to').to.be.false;
});

it('stops the jump-to-latest opacity transition under reduced motion', async () => {
  try {
    await setReducedMotion('no-preference');
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement;
    list.dispatchEvent(
      new CustomEvent('lr-visible-range-change', {
        detail: { start: 0, end: 0 },
        bubbles: true,
        composed: true,
      }),
    );
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="jump-to-latest"]') as HTMLButtonElement;
    expect(button != null).to.equal(true);
    expect(getComputedStyle(button).transitionDuration).to.not.equal('0s');

    await setReducedMotion('reduce');
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(getComputedStyle(button).transitionDuration).to.equal('0s');
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('reads its border widths from --lr-border-width-thin, not the generic --lr-size-1px scale (regression: theming purpose)', async () => {
  const el = (await fixture(html`
    <lr-terminal data-lr-theme-scope style="--lr-theme-border-width-thin: 11px; --lr-theme-size-1px: 21px;"></lr-terminal>
  `)) as LyraTerminal;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const toolbar = el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
  const copyButton = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLElement;
  expect(copyButton, 'copy button renders by default').to.exist;
  // A consumer retuning the documented --lr-theme-border-width-thin input must move these
  // borders; retuning the unrelated --lr-theme-size-1px sizing scale must not.
  expect(getComputedStyle(base).borderTopWidth).to.equal('11px');
  expect(getComputedStyle(toolbar).borderBottomWidth).to.equal('11px');
  expect(getComputedStyle(copyButton).borderTopWidth).to.equal('11px');
});

it('scrolls an unwrapped terminal from the start of its lines under RTL and follows the page when wrapping', async () => {
  const host = await fixture<HTMLElement>(html`<div dir="rtl" style="inline-size: 360px">
    <lr-terminal without-wrap></lr-terminal>
  </div>`);
  const el = host.querySelector('lr-terminal') as LyraTerminal;
  el.content = `short\n${'x'.repeat(200)}`;
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
  await waitUntil(() => Boolean(list.shadowRoot?.querySelector('[part~="line"]')), 'terminal lines never rendered');
  const scrollport = list.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  expect(getComputedStyle(scrollport).direction).to.equal('ltr');
  const port = scrollport.getBoundingClientRect();
  const first = glyphRect(list.shadowRoot!, 'short');
  expect(first.left).to.be.within(port.left, port.right);
  el.withoutWrap = false;
  await el.updateComplete;
  expect(getComputedStyle(scrollport).direction).to.equal('rtl');
});
