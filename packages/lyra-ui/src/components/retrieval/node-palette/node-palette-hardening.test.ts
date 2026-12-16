import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-node-palette.js';
import type { LyraNodePalette, LyraPaletteItem } from '../../lr-node-palette.js';

const PRIVATE_LOCALE = 'x-palette';
expectLocaleFallback(PRIVATE_LOCALE, [
  'clear', 'nodePaletteDragHint', 'nodePaletteEmpty', 'nodePaletteLabel',
  'nodePalettePlaceholder', 'nodePaletteResultCount', 'reorderItemMoved', 'search',
]);

const items: LyraPaletteItem[] = [
  { type: 'llm', label: 'LLM call', category: 'AI' },
  { type: 'tool', label: 'Tool call', category: 'AI' },
  { type: 'off', label: 'Retired step', category: 'AI', disabled: true },
  { type: 'branch', label: 'Branch', category: 'AI' },
];

const rows = (el: LyraNodePalette): HTMLElement[] =>
  Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'));
const focusedLabel = (el: LyraNodePalette): string | null =>
  el.shadowRoot!.activeElement?.querySelector('[part="item-label"]')?.textContent ?? null;

interface AnnouncerProbe { announcer: { timerHost: unknown } }

describe('lr-node-palette hardening', () => {
  it('filters under a registered private-use locale tag instead of throwing', async () => {
    const el = await fixture<LyraNodePalette>(html`<lr-node-palette .items=${items}></lr-node-palette>`);
    el.locale = PRIVATE_LOCALE;
    await el.updateComplete;
    expect(rows(el).length).to.equal(4);
    const input = el.shadowRoot!.querySelector('input')!;
    input.value = 'TOOL';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(rows(el).map((row) => row.textContent?.trim())).to.deep.equal(['Tool call']);
  });

  it('never requests a reorder from a focused disabled row', async () => {
    const el = await fixture<LyraNodePalette>(html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`);
    let reorders = 0;
    el.addEventListener('lr-reorder', () => reorders++);
    const disabled = rows(el)[2]!;
    disabled.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', ctrlKey: true, bubbles: true, composed: true, cancelable: true }));
    disabled.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true, composed: true, cancelable: true }));
    expect(reorders).to.equal(0);
  });

  it('arrows from a pointer-focused disabled row reach its enabled neighbours', async () => {
    const el = await fixture<LyraNodePalette>(html`<lr-node-palette .items=${items}></lr-node-palette>`);
    rows(el)[2]!.focus();
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(focusedLabel(el)).to.equal('Branch');
    rows(el)[2]!.focus();
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(focusedLabel(el)).to.equal('Tool call');
  });

  it('keeps a tab stop when End is pressed on an all-disabled palette', async () => {
    const off = items.map((item) => ({ ...item, disabled: true }));
    const el = await fixture<LyraNodePalette>(html`<lr-node-palette .items=${off}></lr-node-palette>`);
    rows(el)[0]!.focus();
    await sendKeys({ press: 'End' });
    await el.updateComplete;
    expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(0);
  });

  it('does not place or drag an item that left the palette before the re-render', async () => {
    const el = await fixture<LyraNodePalette>(html`<lr-node-palette .items=${items}></lr-node-palette>`);
    let placed = 0;
    el.addEventListener('lr-palette-place', () => placed++);
    const row = rows(el)[0]!;
    el.items = [{ type: 'other', label: 'Other' }];
    row.click();
    const transfer = new DataTransfer();
    const drag = new DragEvent('dragstart', { bubbles: true, composed: true, cancelable: true, dataTransfer: transfer });
    row.dispatchEvent(drag);
    expect(placed).to.equal(0);
    expect(drag.defaultPrevented).to.equal(true);
    await el.updateComplete;
  });

  it('keeps the native search input events inside the component', async () => {
    const el = await fixture<LyraNodePalette>(html`<lr-node-palette .items=${items}></lr-node-palette>`);
    let leaked = 0;
    el.addEventListener('input', () => leaked++);
    await focusByKeyboard(el.shadowRoot!.querySelector('input')!);
    await sendKeys({ type: 'to' });
    await el.updateComplete;
    expect(rows(el).length).to.equal(1);
    expect(leaked).to.equal(0);
  });

  it('does not steal focus moved elsewhere while an arrow move is pending', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-node-palette .items=${items}></lr-node-palette><button id="outside">Outside</button></div>`);
    const el = wrapper.querySelector<LyraNodePalette>('lr-node-palette')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    await focusByKeyboard(rows(el)[0]!);
    rows(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    outside.focus();
    await el.updateComplete;
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal('outside');
  });

  it('releases a former window as announcer timer host on disconnect and viewless adoption', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameWindow = iframe.contentWindow!;
      const el = document.createElement('lr-node-palette') as LyraNodePalette;
      const frameDocument = iframe.contentDocument!;
      frameDocument.body.append(frameDocument.adoptNode(el));
      const probe = el as unknown as AnnouncerProbe;
      expect(probe.announcer.timerHost === frameWindow).to.equal(true);
      el.remove();
      expect(probe.announcer.timerHost === frameWindow).to.equal(false);

      frameDocument.body.append(el);
      expect(probe.announcer.timerHost === frameWindow).to.equal(true);
      el.remove();
      // Adoption alone arms the frame's window, so only the next adoption can release it.
      document.adoptNode(el); frameDocument.adoptNode(el);
      expect(probe.announcer.timerHost === frameWindow).to.equal(true);
      document.implementation.createHTMLDocument('').adoptNode(el);
      expect(probe.announcer.timerHost === frameWindow).to.equal(false);
    } finally {
      iframe.remove();
    }
  });

  it('renders category headers and the live region without template whitespace under pre-wrap', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-node-palette .items=${items}></lr-node-palette></div>`);
    wrapper.style.whiteSpace = 'pre-wrap';
    const el = wrapper.querySelector<LyraNodePalette>('lr-node-palette')!;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="group-header"]').length).to.equal(1);
    const own = (text: Text): boolean => text.getRootNode() !== el.shadowRoot;
    expect(renderedTemplateWhitespace(el.shadowRoot!, { allow: own })).to.deep.equal([]);
  });
});
