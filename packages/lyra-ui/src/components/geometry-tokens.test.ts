import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import './lr-app-rail.js';
import './lr-app-rail-item.js';
import './lr-callout.js';
import './lr-confirm-bar.js';
import './lr-context-meter.js';
import './lr-control-group.js';
import './lr-details.js';
import './lr-dialog.js';
import './lr-drawer.js';
import './lr-dropdown.js';
import './lr-markdown.js';
import './lr-menu.js';
import './lr-menu-item.js';
import './lr-message-actions.js';
import './lr-pan-zoom.js';
import './lr-popover.js';
import './lr-reorder-item.js';
import './lr-reorder-list.js';
import './lr-stepper.js';
import './lr-tab.js';
import './lr-tab-group.js';
import './lr-tab-panel.js';
import './lr-tooltip.js';
import './lr-widget.js';
import type { LyraElement } from '../internal/lyra-element.js';
import type { LyraStepper } from './layout/stepper/stepper.class.js';
import { resolvedInShadow } from '../../test/shadow-style.js';

interface Row {
  /** Markup; the element under test carries `data-target`, or is the first element. */
  readonly markup: string;
  readonly part: string;
  readonly property: string;
  /** The value without the token, as a CSS expression. */
  readonly unset: string;
  /** Token declarations, then the computed value they give. */
  readonly tokens: string;
  readonly set: string;
}

const row = (markup: string, part: string, property: string, unset: string, tokens: string, set: string): Row =>
  ({ markup, part, property, unset, tokens, set });

const RAIL = '<lr-app-rail label="Main"><lr-app-rail-item>Home</lr-app-rail-item><div slot="footer">Foot</div></lr-app-rail>';
const RAIL_ITEM = '<lr-app-rail-item>Home</lr-app-rail-item>';
const DIALOG = '<lr-dialog open label="Edit">Body</lr-dialog>';
const DRAWER = '<lr-drawer open label="Edit">Body</lr-drawer>';
const DETAILS = '<lr-details open summary="More"><button slot="header-actions">Act</button><p>One</p><p>Two</p></lr-details>';
const TABS = '<lr-tab-group><lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab><lr-tab-panel name="a">One</lr-tab-panel><lr-tab-panel name="b">Two</lr-tab-panel></lr-tab-group>';
const SIDE_TABS = TABS.replace('<lr-tab-group', '<lr-tab-group placement="start"');
const MENU = '<lr-menu label="Menu"><lr-menu-item data-target><span slot="icon">P</span>Profile</lr-menu-item></lr-menu>';
const PROSE = '<lr-markdown content="# Title&#10;&#10;Some `code`.&#10;&#10;```&#10;plain&#10;```"></lr-markdown>';
const METER = '<lr-context-meter total="100" with-legend></lr-context-meter>';
const REORDER = '<lr-reorder-list label="Order"><lr-reorder-item data-target value="a">A</lr-reorder-item></lr-reorder-list>';
const DENSE_BAR = '<lr-confirm-bar size="s" heading="Run?"></lr-confirm-bar>';
const STEPPER = '<lr-stepper></lr-stepper>';
const WIDGET = '<lr-widget label="Box" fill-body><p>One</p></lr-widget>';

const ROWS: readonly Row[] = [
  row(RAIL, '[part="footer"]', 'max-block-size', 'none', '--lr-app-rail-footer-max-block-size: 90px', '90px'),
  row(RAIL, '[part="footer"]', 'overflow-y', 'visible', '--lr-app-rail-footer-overflow: auto', 'auto'),
  row(RAIL_ITEM, '[part="base"]', 'padding-inline-start', 'var(--lr-space-s)', '--lr-app-rail-item-padding-inline-start: 21px', '21px'),
  row(RAIL_ITEM, '[part="base"]', 'padding-inline-end', 'var(--lr-space-s)', '--lr-app-rail-item-padding-inline-end: 22px', '22px'),
  row(RAIL_ITEM, '[part="base"]', 'padding-inline-end', 'var(--lr-space-s)', '--lr-app-rail-item-padding: 7px; --lr-app-rail-item-padding-inline-start: 21px', '7px'),
  row(RAIL_ITEM, '[part="base"]', 'padding-block-start', 'var(--lr-space-s)', '--lr-app-rail-item-padding-inline-start: 21px; --lr-app-rail-item-padding: 7px', '7px'),
  row('<lr-app-rail-item stacked>Home</lr-app-rail-item>', '[part="base"]', 'padding-inline-start', 'var(--lr-space-2xs)', '--lr-app-rail-item-padding-inline-start: 21px', '21px'),
  row('<lr-app-rail-item icon-only>Home</lr-app-rail-item>', '[part="base"]', 'padding-inline-start', '0px', '--lr-app-rail-item-padding-inline-start: 21px', '0px'),
  row(DIALOG, '[part~="panel"]', 'border-top-left-radius', 'var(--lr-radius-container)', '--lr-dialog-radius: 3px', '3px'),
  row(DIALOG, '[part~="panel"]', 'border-top-left-radius', 'var(--lr-radius-container)', '--lr-overlay-radius: 5px', '5px'),
  row(DIALOG, '[part~="close-button"]', 'border-top-left-radius', 'var(--lr-radius-container)', '--lr-dialog-close-radius: 4px', '4px'),
  row(DIALOG, '[part~="close-button"]', 'min-inline-size', 'var(--lr-icon-button-size)', '--lr-dialog-close-size: 60px', '60px'),
  row(DIALOG, '[part~="close-button"]', 'min-block-size', 'var(--lr-icon-button-size)', '--lr-dialog-close-size: 1px', '24px'),
  row(DIALOG, '[part~="close-button"]', 'min-block-size', 'var(--lr-icon-button-size)', '--lr-icon-button-size: 18px', '18px'),
  row(DRAWER, '[part~="panel"]', 'border-top-left-radius', '0px', '--lr-dialog-radius: 3px', '0px'),
  row(DETAILS, '[part~="header-actions"]', 'align-items', 'center', '--lr-details-header-actions-align: flex-start', 'flex-start'),
  row(DETAILS, '[part~="header-actions"]', 'justify-content', 'normal', '--lr-details-header-actions-justify: flex-end', 'flex-end'),
  row(DETAILS, '[part~="header-actions"]', 'padding-inline-end', '0px', '--lr-details-header-actions-padding-inline: 0 6px', '6px'),
  row(DETAILS, '[part="content"]', 'display', 'block', '--lr-details-content-display: flex', 'flex'),
  row(DETAILS, '[part="content"]', 'row-gap', 'normal', '--lr-details-content-gap: 9px', '9px'),
  row(DETAILS, '[part="content"]', 'overflow-y', 'auto', '--lr-details-content-overflow: visible', 'visible'),
  row(TABS, '[part~="base"]', 'row-gap', 'var(--lr-space-s)', '--lr-tab-group-gap: 0px', '0px'),
  row(TABS, '[part~="tablist"]', 'column-gap', 'var(--lr-space-m)', '--lr-tab-group-tablist-gap: 3px', '3px'),
  row(SIDE_TABS, '[part~="tablist"]', 'row-gap', 'var(--lr-space-2xs)', '--lr-tab-group-tablist-gap: 3px', '3px'),
  row(TABS, '[part~="base"]', 'max-block-size', '100%', '--lr-tab-group-block-size: auto', 'none'),
  row(MENU, '[part~="icon"]', 'inline-size', 'auto', '--lr-menu-item-icon-inline-size: 40px; --lr-menu-item-icon-size: 12px', '40px'),
  row(MENU, '[part~="icon"]', 'inline-size', 'auto', '--lr-menu-item-icon-size: 12px', '12px'),
  row(MENU, '[part~="icon"]', 'font-size', 'inherit', '--lr-menu-item-icon-inline-size: 40px; --lr-menu-item-icon-size: 12px', '12px'),
  row(PROSE, '[part="content"] p code', 'border-top-width', '0px', '--lr-markdown-inline-code-border: 2px solid red', '2px'),
  row(PROSE, '[part="code-block"] code', 'border-top-width', '0px', '--lr-markdown-inline-code-border: 2px solid red', '0px'),
  row(PROSE, '[part="heading"]', 'letter-spacing', 'normal', '--lr-markdown-heading-letter-spacing: 3px', '3px'),
  row(PROSE, '[part="code-block"]', 'overflow-x', 'auto', '--lr-markdown-code-block-overflow: clip', 'clip'),
  row(PROSE, '[part="code-block"]', 'overflow-y', 'hidden', '--lr-markdown-code-block-overflow: visible', 'visible'),
  row('<lr-callout>Note</lr-callout>', '[part="base"]', 'align-items', 'flex-start', '--lr-callout-align: center', 'center'),
  row('<lr-confirm-bar heading="Run?"></lr-confirm-bar>', '[part="footer"]', 'justify-content', 'flex-end', '--lr-confirm-bar-justify: flex-start', 'flex-start'),
  row(DENSE_BAR, '[part="base"]', 'justify-content', 'normal', '--lr-confirm-bar-justify: flex-end', 'flex-end'),
  row(METER, '[part="base"]', 'row-gap', 'var(--lr-space-xs)', '--lr-context-meter-gap: 0px', '0px'),
  row(METER, '[part~="legend-item"]', 'column-gap', 'var(--lr-space-2xs)', '--lr-context-meter-legend-item-gap: 9px', '9px'),
  row(REORDER, '[part~="move-up-button"]', 'margin-block-start', '0px', '--lr-reorder-item-move-button-margin-block-start: 5px', '5px'),
  row(REORDER, '[part="base"]', 'align-items', 'center', '--lr-reorder-item-align: flex-start', 'flex-start'),
  row(STEPPER, '[part~="base"]', 'justify-content', 'normal', '--lr-stepper-justify: space-between', 'space-between'),
  row('<lr-control-group label="Tools"><button>A</button></lr-control-group>', '[part="base"]', 'justify-content', 'normal', '--lr-control-group-justify: flex-end', 'flex-end'),
  row(WIDGET, '[part="body"]', 'row-gap', 'normal', '--lr-widget-body-gap: 11px', '11px'),
  row(METER, '[part="legend"]', 'margin-block-start', 'var(--lr-space-xs)', '--lr-context-meter-legend-margin-block-start: 13px', '13px'),
  row(METER, '[part="legend-value"]', 'color', 'var(--lr-color-text-quiet)', '--lr-context-meter-legend-value-color: rgb(1, 2, 3)', 'rgb(1, 2, 3)'),
];

/** The `max-content` width is only visible as a used size, so pan-zoom has its own test. */
async function mount(markup: string, tokens = ''): Promise<LyraElement> {
  const wrapper = await fixture<HTMLElement>(html`<div>${unsafeHTML(markup)}</div>`);
  const el = (wrapper.querySelector('[data-target]') ?? wrapper.firstElementChild) as LyraElement;
  for (const declaration of tokens.split(';').filter(part => part.trim() !== '')) {
    const [name, value] = declaration.split(/:(.*)/su);
    el.style.setProperty(name!.trim(), value!.trim());
  }
  if (el.localName === 'lr-context-meter') Object.assign(el, { legendDisplay: 'label-value', segments: [{ label: 'A', value: 30 }] });
  await el.updateComplete;
  return el;
}

async function partOf(el: LyraElement, selector: string): Promise<HTMLElement> {
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector(selector)), `${el.localName} renders ${selector}`);
  return el.shadowRoot!.querySelector<HTMLElement>(selector)!;
}

/** Engines differ in the serialized name of the flex keywords. */
const valueOf = (el: Element, property: string): string =>
  getComputedStyle(el).getPropertyValue(property).replace('flow-', 'flex-');

const heightOf = (el: Element): number => el.getBoundingClientRect().height;

describe('geometry tokens', () => {
  for (const { markup, part, property, unset, tokens, set } of ROWS) {
    const name = /<(lr-[a-z-]+)[^>]*data-target/u.exec(markup)?.[1] ?? /<(lr-[a-z-]+)/u.exec(markup)![1]!;
    it(`${name} ${part} ${property} follows "${tokens}" and keeps its value without it`, async () => {
      const plain = await mount(markup);
      const plainPart = await partOf(plain, part);
      // An inline probe has no used size, so a definite size is only resolved from an expression.
      const expected = unset.startsWith('var(') ? resolvedInShadow(plain, `display: block; ${property}: ${unset}`, property) : unset;
      const actual = valueOf(plainPart, property);
      if (unset === 'auto' && property === 'inline-size') {
        expect(plainPart.getBoundingClientRect().width).to.be.lessThan(40);
      } else if (unset === 'inherit') {
        expect(actual).to.equal(getComputedStyle(plainPart.parentElement!).getPropertyValue(property));
      } else {
        expect(actual).to.equal(expected);
      }
      const tuned = await mount(markup, tokens);
      expect(valueOf(await partOf(tuned, part), property)).to.equal(set);
    });
  }

  it('lr-app-rail scrolls a capped footer and leaves the navigation the rest', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="block-size: 300px">
      <lr-app-rail label="Main" style="--lr-app-rail-footer-max-block-size: 90px; --lr-app-rail-footer-overflow: auto">
        <lr-app-rail-item>Home</lr-app-rail-item>
        <div slot="footer" style="block-size: 400px">Foot</div>
      </lr-app-rail>
    </div>`);
    const footer = await partOf(wrapper.querySelector('lr-app-rail')!, '[part="footer"]');
    await waitUntil(() => heightOf(footer) > 0);
    expect(heightOf(footer)).to.be.closeTo(90, 1);
    expect(footer.scrollHeight).to.be.greaterThan(footer.clientHeight);
  });

  it('the open lr-app-rail drawer keeps its scrolling from the page behind it', async () => {
    const rail = await mount('<lr-app-rail label="Main" mobile-breakpoint="9999px"><lr-app-rail-item>Home</lr-app-rail-item></lr-app-rail>');
    Object.assign(rail, { open: true });
    await rail.updateComplete;
    const style = getComputedStyle(await partOf(rail, '[part="panel"]'));
    expect([style.overflowY, style.overscrollBehaviorY]).to.deep.equal(['auto', 'contain']);
  });

  it('lr-app-rail-item takes one edge from its own token over the padding its rail sets', async () => {
    const rail = await mount('<lr-app-rail label="Main" force-mode="full" style="--lr-app-rail-item-padding: 3px 5px"><lr-app-rail-item style="--lr-app-rail-item-padding-inline-start: 21px">Home</lr-app-rail-item></lr-app-rail>');
    const style = getComputedStyle(await partOf(rail.querySelector('lr-app-rail-item')!, '[part="base"]'));
    expect([style.paddingTop, style.paddingInlineEnd, style.paddingBottom, style.paddingInlineStart]).to.deep.equal(['3px', '5px', '3px', '21px']);
  });

  it('lr-details spaces its content once the layout is chosen, and keeps collapsing margins without it', async () => {
    const markup = '<lr-details open summary="More"><p style="margin: 10px 0; block-size: 10px"></p><p style="margin: 10px 0; block-size: 10px"></p></lr-details>';
    const distance = async (tokens: string): Promise<number> => {
      const el = await mount(markup, tokens);
      await partOf(el, '[part="content"]');
      const [first, second] = [...el.querySelectorAll('p')].map(p => p.getBoundingClientRect());
      return second!.top - first!.bottom;
    };
    expect(await distance('')).to.be.closeTo(10, 0.5);
    expect(await distance('--lr-details-content-gap: 7px')).to.be.closeTo(10, 0.5);
    expect(await distance('--lr-details-content-display: flex; --lr-details-content-gap: 7px')).to.be.closeTo(27, 0.5);
  });

  for (const dir of ['ltr', 'rtl']) {
    for (const justify of ['space-between', 'center', 'end']) {
      it(`lr-stepper places fitting steps with ${justify} and keeps overflowing ones reachable, ${dir}`, async () => {
        const el = await mount(`<lr-stepper dir="${dir}" style="inline-size: 700px; --lr-stepper-justify: ${justify}"></lr-stepper>`) as LyraStepper;
        el.steps = ['One', 'Two', 'Three'].map(label => ({ stepId: label, label, state: 'pending' }));
        await el.updateComplete;
        const track = await partOf(el, '[part~="base"]');
        const frames = async (): Promise<void> => {
          for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve));
        };
        /** Room before the first and after the last step. */
        const room = (): [number, number] => {
          const steps = [...track.querySelectorAll('[part="step"]')].map(step => step.getBoundingClientRect());
          const box = track.getBoundingClientRect();
          const left = Math.min(...steps.map(step => step.left)) - box.left;
          const right = box.right - Math.max(...steps.map(step => step.right));
          return dir === 'rtl' ? [right, left] : [left, right];
        };
        const expectFitting = (): void => {
          const [before, after] = room();
          expect(track.hasAttribute('data-scroll-overflow')).to.equal(false);
          if (justify === 'space-between') expect(before).to.be.closeTo(1, 1);
          else expect(before).to.be.greaterThan(50);
          if (justify === 'center') expect(before).to.be.closeTo(after, 1);
          else expect(after).to.be.closeTo(1, 1);
        };
        await frames();
        expectFitting();

        el.style.inlineSize = '120px';
        await waitUntil(() => track.hasAttribute('data-scroll-overflow'), 'the narrow strip overflows');
        for (let i = 0; i < 10; i++) {
          await frames();
          expect(track.hasAttribute('data-scroll-overflow'), 'the overflow state is stable').to.equal(true);
          expect(room()[0], 'the first step is at the start edge').to.be.closeTo(1, 1);
        }
        expect(track.hasAttribute('data-scroll-end')).to.equal(true);

        el.style.inlineSize = '700px';
        await waitUntil(() => !track.hasAttribute('data-scroll-overflow'), 'the wide strip fits again');
        await frames();
        expectFitting();
      });
    }
  }

  it('a dense lr-confirm-bar fills a wider host only by token', async () => {
    const markup = '<lr-confirm-bar size="s" heading="Run?" style="inline-size: 600px"></lr-confirm-bar>';
    const width = async (tokens: string): Promise<number> =>
      (await partOf(await mount(markup, tokens), '[part="base"]')).getBoundingClientRect().width;
    expect(await width('')).to.be.lessThan(590);
    expect(await width('--lr-confirm-bar-compact-inline-size: 100%')).to.be.closeTo(600, 1);
  });

  it('lr-app-rail-item mirrors its edge padding in right-to-left text', async () => {
    const el = await mount('<lr-app-rail-item dir="rtl">Home</lr-app-rail-item>', '--lr-app-rail-item-padding-inline-start: 21px');
    const base = await partOf(el, '[part="base"]');
    expect(getComputedStyle(base).paddingRight).to.equal('21px');
    expect(getComputedStyle(base).paddingLeft).to.not.equal('21px');
  });

  it('lr-dialog keeps its close tokens away from controls in its body', async () => {
    const el = await mount('<lr-dialog open label="Edit"><lr-dropdown><button slot="trigger">Go</button></lr-dropdown></lr-dialog>',
      '--lr-dialog-close-size: 60px');
    const close = await partOf(el, '[part~="close-button"]');
    expect(heightOf(close)).to.be.at.least(60);
    expect(getComputedStyle(el.querySelector('lr-dropdown')!).getPropertyValue('--lr-icon-button-size'))
      .to.equal(getComputedStyle(await mount('<lr-dropdown></lr-dropdown>')).getPropertyValue('--lr-icon-button-size'));
  });

  it('lr-tab-group takes its natural height for an outer scroller', async () => {
    const tall = TABS.replace('One', '<div style="block-size: 500px">One</div>').replace('<lr-tab-group', '<lr-tab-group style="block-size: 200px"');
    const scrolling = await mount(tall);
    expect(heightOf(await partOf(scrolling, '[part~="base"]'))).to.be.closeTo(200, 1);
    const natural = await mount(tall, '--lr-tab-group-block-size: auto; --lr-tab-group-body-overflow: visible');
    const body = await partOf(natural, '[part="body"]');
    await waitUntil(() => heightOf(body) >= 500, 'the body keeps the height of its panel');
    expect(body.scrollHeight).to.be.at.most(body.clientHeight + 1);
  });

  it('lr-pan-zoom sizes its content box by token and by content without it', async () => {
    const markup = '<lr-pan-zoom style="display: block; inline-size: 200px"><div style="inline-size: 600px; block-size: 20px"></div></lr-pan-zoom>';
    const width = async (tokens: string): Promise<number> =>
      (await partOf(await mount(markup, tokens), '[part="content"]')).getBoundingClientRect().width;
    expect(await width('')).to.be.closeTo(600, 1);
    expect(await width('--lr-pan-zoom-content-inline-size: 100%')).to.be.at.most(200);
  });

  for (const tag of ['lr-dropdown', 'lr-popover', 'lr-tooltip']) {
    const trigger = '<button slot="trigger" data-inner style="block-size: 20px">Go</button>';
    const markup = (style: string): string => `<div style="${style}; font-size: 16px; line-height: 3"><button data-plain style="block-size: 20px">Go</button><${tag}>${trigger}</${tag}></div>`;

    it(`${tag} is exactly as tall as its trigger in a flex toolbar with a loose line height`, async () => {
      const bar = await fixture<HTMLElement>(html`<div>${unsafeHTML(markup('display: flex; align-items: center'))}</div>`);
      const host = bar.querySelector<LyraElement>(tag)!;
      await host.updateComplete;
      expect(heightOf(host)).to.be.closeTo(20, 0.5);
    });

    it(`${tag} keeps its trigger on the baseline of the text beside it`, async () => {
      const line = await fixture<HTMLElement>(html`<div>${unsafeHTML(markup('display: block'))}</div>`);
      await line.querySelector<LyraElement>(tag)!.updateComplete;
      expect(line.querySelector('[data-inner]')!.getBoundingClientRect().top)
        .to.be.closeTo(line.querySelector('[data-plain]')!.getBoundingClientRect().top, 0.5);
    });
  }

  it('lr-message-actions gives its copy button the height of the button inside a loose line height', async () => {
    const bar = await fixture<HTMLElement>(html`<div style="font-size: 16px; line-height: 4"><lr-message-actions
      .controls=${['copy']} copy-text="Hello"></lr-message-actions></div>`);
    const copy = await partOf(bar.querySelector('lr-message-actions')!, '[part~="copy-button"]') as LyraElement;
    await customElements.whenDefined('lr-copy-button');
    await copy.updateComplete;
    const button = await partOf(copy, 'lr-icon-button');
    await (button as LyraElement).updateComplete;
    expect(heightOf(copy)).to.be.closeTo(heightOf(button), 0.5);
  });
});
