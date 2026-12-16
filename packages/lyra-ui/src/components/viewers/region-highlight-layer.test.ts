import { expect, fixture, html } from '@open-wc/testing';
import { render } from 'lit';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../test/rendered-whitespace.js';
import { regionHighlightLabel, renderRegionHighlightActions, renderRegionHighlightLayer, sameRegionRect } from './region-highlight-layer.js';

describe('region highlight helpers', () => {
  const rect = { x: 1, y: 2, width: 3, height: 4 };

  it('compares region anchors by page and every rect edge', () => {
    expect(sameRegionRect({ rect }, { rect: { ...rect } })).to.equal(true);
    expect(sameRegionRect({ page: 1, rect }, { rect })).to.equal(false);
    expect(sameRegionRect({ rect }, { rect: { ...rect, height: 5 } })).to.equal(false);
  });

  it('names an action by its label, else by its position among the highlights', () => {
    const calls: Array<[string, Record<string, string>]> = [];
    const localize = (key: 'highlightWithLabel' | 'highlightOfTotal', values: Record<string, string>): string => {
      calls.push([key, values]);
      return key;
    };
    expect(regionHighlightLabel({ label: 'Result' }, 0, 2, 'en', localize)).to.equal('highlightWithLabel');
    expect(regionHighlightLabel({}, 1, 12, 'en', localize)).to.equal('highlightOfTotal');
    expect(calls).to.deep.equal([
      ['highlightWithLabel', { label: 'Result' }],
      ['highlightOfTotal', { index: '2', total: '12' }],
    ]);
  });
});

it('renders a localized ordinal on both controls for a whitespace-only region label', async () => {
  const root = await fixture<HTMLDivElement>(html`<div></div>`);
  const highlights = [
    { id: 'first', label: '  Named area  ', anchor: { rect: { x: 1, y: 2, width: 3, height: 4 } } },
    { id: 'second', label: '  \t  ', anchor: { rect: { x: 10, y: 20, width: 30, height: 40 } } },
  ];
  const name = (highlight: (typeof highlights)[number], index: number, total: number) =>
    regionHighlightLabel(highlight, index, total, 'en', (key, values) =>
      key === 'highlightWithLabel' ? `Area: ${values['label']}` : `Area ${values['index']} of ${values['total']}`);
  const activate = () => undefined;
  const controls = await fixture<HTMLDivElement>(html`<div>
    ${renderRegionHighlightLayer(highlights, null, true, name, activate)}
    ${renderRegionHighlightActions(highlights, null, name, root, false, activate)}
  </div>`);
  const names = (part: string) => Array.from(controls.querySelectorAll(`[part="${part}"]`), button => button.getAttribute('aria-label'));
  expect(names('region-highlight-target')).to.deep.equal(['Area: Named area', 'Area 2 of 2']);
  expect(names('region-highlight-action')).to.deep.equal(['Area: Named area', 'Area 2 of 2']);
  expect(Array.from(controls.querySelectorAll('[part="region-highlight-action"]'), button => button.textContent?.trim()))
    .to.deep.equal(['Named area', 'Area 2 of 2']);
});

it('exposes the active region as aria-current on every target and action', async () => {
  const root = await fixture<HTMLDivElement>(html`<div></div>`);
  const highlights = [
    { id: 'first', anchor: { rect: { x: 1, y: 2, width: 3, height: 4 } } },
    { id: 'second', anchor: { rect: { x: 10, y: 20, width: 30, height: 40 } } },
  ];
  const name = (_highlight: unknown, index: number) => `Area ${index + 1}`;
  const activate = () => undefined;
  const controls = await fixture<HTMLDivElement>(html`<div>
    ${renderRegionHighlightLayer(highlights, 'second', true, name, activate)}
    ${renderRegionHighlightActions(highlights, 'second', name, root, false, activate)}
  </div>`);
  const current = (part: string) => Array.from(controls.querySelectorAll(`[part="${part}"]`), button => button.getAttribute('aria-current'));
  expect(current('region-highlight-target')).to.deep.equal(['false', 'true']);
  expect(current('region-highlight-action')).to.deep.equal(['false', 'true']);
  expect(controls.querySelector('[part="region-highlight-target"]')!.hasAttribute('role')).to.equal(false);
});

describe('region highlight action list robustness', () => {
  const highlights = [
    { id: 'first', label: 'First', anchor: { rect: { x: 1, y: 2, width: 3, height: 4 } } },
    { id: 'second', label: 'Second', anchor: { rect: { x: 10, y: 20, width: 30, height: 40 } } },
    { id: 'third', label: 'Third', anchor: { rect: { x: 50, y: 50, width: 10, height: 10 } } },
  ];
  const name = (highlight: (typeof highlights)[number]) => highlight.label;

  it('renders action text without template whitespace inside a preserving context', async () => {
    const root = await fixture<HTMLDivElement>(html`<div></div>`);
    const controls = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap">${renderRegionHighlightActions(highlights, null, name, root, false, () => undefined)}</div>`);
    expect(renderedTemplateWhitespace(controls)).to.deep.equal([]);
    expect(Array.from(controls.querySelectorAll('[part="region-highlight-action"]'), button => button.textContent))
      .to.deep.equal(['First', 'Second', 'Third']);
  });

  it('yields to an earlier handler and skips inert or disabled actions', async () => {
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    render(renderRegionHighlightActions(highlights, null, name, container, false, () => undefined), container);
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[part="region-highlight-action"]'));
    await focusByKeyboard(buttons[0]!);
    const claim = (event: Event) => event.preventDefault();
    container.addEventListener('keydown', claim, { capture: true });
    buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    container.removeEventListener('keydown', claim, { capture: true });
    expect(document.activeElement === buttons[0], 'a claimed key does not move focus').to.equal(true);

    buttons[1]!.inert = true;
    buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement === buttons[2], 'an inert action is skipped').to.equal(true);
    buttons[1]!.inert = false;
    buttons[1]!.disabled = true;
    buttons[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(document.activeElement === buttons[0], 'a disabled action is skipped').to.equal(true);
  });
});
