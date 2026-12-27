import { expect, fixture } from '@open-wc/testing';
import '../lr-activity-feed.js';
import '../lr-alert.js';
import '../lr-badge.js';
import '../lr-button.js';
import '../lr-card.js';
import '../lr-checkbox.js';
import '../lr-chip.js';
import '../lr-date-input.js';
import '../lr-date-picker.js';
import '../lr-details.js';
import '../lr-dialog.js';
import '../lr-divider.js';
import '../lr-drawer.js';
import '../lr-editable.js';
import '../lr-help.js';
import '../lr-markdown-editor.js';
import '../lr-progress-ring.js';
import '../lr-radio.js';
import '../lr-rating.js';
import '../lr-sheet.js';
import '../lr-slider.js';
import '../lr-switch.js';
import '../lr-tag.js';
import '../lr-task-list.js';
import '../lr-thinking-panel.js';
import '../lr-time-input.js';
import '../lr-time-range.js';
import '../lr-timeline.js';
import '../lr-timeline-item.js';
import '../lr-toast-item.js';
import '../lr-transfer-list.js';
import '../lr-tree-select.js';
import '../lr-widget.js';

type Updating = HTMLElement & { updateComplete: Promise<unknown> };
async function mount(markup: string): Promise<HTMLElement> {
  const root = await fixture<HTMLElement>(`<div>${markup}</div>`);
  for (const el of root.querySelectorAll<Updating>('*')) await el.updateComplete;
  return root;
}
const partOf = (el: Element, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

describe('public size tokens set on a part', () => {
  const cases = [
    ['<lr-button>Go</lr-button>', 'base', '--lr-button-height: 20px', 'min-height', '20px'],
    ['<lr-checkbox>Agree</lr-checkbox>', 'box', '--lr-checkbox-box-size: 31px', 'min-width', '31px'],
    ['<lr-switch>On</lr-switch>', 'track', '--lr-switch-track-inline-size: 71px', 'width', '71px'],
    ['<lr-switch>On</lr-switch>', 'track', '--lr-switch-track-block-size: 30px', 'width', '54px'],
    ['<lr-progress-ring value="40"></lr-progress-ring>', 'track', '--track-width: 9px', 'stroke-width', '9px'],
    ['<lr-help>Text</lr-help>', 'trigger', '--lr-help-icon-size: 27px', '--lr-icon-size', '27px'],
    ['<lr-button>Go</lr-button>', 'base', '--lr-button-padding-block: 9px', 'padding-top', '9px'],
    ['<lr-radio>One</lr-radio>', 'circle', '--lr-radio-circle-size: 33px', 'min-width', '33px'],
    ['<lr-slider value="40"></lr-slider>', 'track', '--track-size: 9px', 'height', '9px'],
    ['<lr-slider value="40"></lr-slider>', 'base', '--lr-slider-row-size: 61px', 'height', '61px'],
    ['<lr-card>Text</lr-card>', 'base', '--border-width: 7px', 'border-top-width', '7px'],
    ['<lr-details summary="More">Text</lr-details>', 'base', '--lr-details-radius: 11px', 'border-top-left-radius', '11px'],
    ['<lr-details summary="More">Text</lr-details>', 'summary', '--lr-details-spacing: 23px', 'padding-top', '23px'],
    ['<lr-chip>Tag</lr-chip>', 'base', '--lr-chip-radius: 3px', 'border-top-left-radius', '3px'],
    ['<lr-divider></lr-divider>', 'base', '--width: 5px', 'border-top-width', '5px'],
    ['<lr-rating value="2"></lr-rating>', 'star', '--lr-rating-size: 41px', 'font-size', '41px'],
    ['<lr-badge dot aria-label="Online"></lr-badge>', 'dot', '--lr-badge-dot-size: 21px', 'width', '21px'],
    ['<lr-badge dot attention="pulse" aria-label="Online"></lr-badge>', 'dot', '--lr-badge-attention-duration: 3s', 'animation-duration', '3s'],
    ['<lr-badge attention="pulse">New</lr-badge>', 'base', '--lr-badge-attention-easing: linear', 'animation-timing-function', 'linear'],
    ['<lr-badge attention="bounce">New</lr-badge>', 'base', '--lr-badge-attention-duration: 3s', 'animation-duration', '3s'],
    ['<lr-tag attention="pulse">New</lr-tag>', 'base', '--lr-badge-attention-duration: 3s', 'animation-duration', '3s'],
    ['<lr-editable value="Text"></lr-editable>', 'preview', '--lr-editable-padding: 13px', 'padding-top', '13px'],
    ['<lr-date-input></lr-date-input>', 'input-wrapper', '--lr-date-input-radius: 13px', 'border-top-left-radius', '13px'],
    ['<lr-time-input open></lr-time-input>', 'column-item', '--column-item-height: 61px', 'min-height', '61px'],
    ['<lr-thinking-panel></lr-thinking-panel>', 'base', '--lr-thinking-panel-radius: 13px', 'border-top-left-radius', '13px'],
    ['<lr-task-list></lr-task-list>', 'base', '--lr-task-list-radius: 13px', 'border-top-left-radius', '13px'],
    ['<lr-activity-feed></lr-activity-feed>', 'base', '--lr-activity-feed-radius: 13px', 'border-top-left-radius', '13px'],
    ['<lr-markdown-editor></lr-markdown-editor>', 'base', '--lr-markdown-editor-radius: 13px', 'border-top-left-radius', '13px'],
    ['<lr-toast-item>Saved</lr-toast-item>', 'toast-item', '--lr-toast-padding: 17px', 'padding-top', '17px'],
    ['<lr-sheet label="Sheet">Text</lr-sheet>', 'body', '--lr-sheet-spacing: 17px', 'padding-top', '17px'],
  ] as const;
  for (const [markup, part, token, property, value] of cases) {
    it(`${markup.match(/<([\w-]+)/)![1]}::part(${part}) takes ${token}`, async () => {
      const root = await mount(`<style>.themed::part(${part}) { ${token}; }</style>${markup.replace(/^<([\w-]+)/, '<$1 class="themed"')}`);
      const target = partOf(root.querySelector('.themed')!, part);
      expect(getComputedStyle(target).getPropertyValue(property).trim()).to.equal(value);
    });
  }
});

describe('the diameter of lr-progress-ring', () => {
  const rules = {
    'the host': '.ring',
    '::part(base)': '.ring::part(base)',
    '::part(progress-ring)': '.ring::part(progress-ring)',
  };
  for (const [where, selector] of Object.entries(rules)) {
    for (const token of ['--size', '--lr-progress-ring-size']) {
      it(`follows ${token} on ${where}, and the label with it`, async () => {
        const root = await mount(`<style>${selector} { ${token}: 32px; }</style>
          <lr-progress-ring class="ring" value="40" size="xl"></lr-progress-ring>`);
        const ring = root.querySelector('.ring')!;
        const svg = ring.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
        expect([svg.width, svg.height]).to.deep.equal([32, 32]);
        expect(getComputedStyle(partOf(ring, 'label')).fontSize).to.equal('8px');
      });
    }
  }

  it('keeps the label its own size token', async () => {
    const root = await mount(`<style>.ring::part(label) { --size: 24px; }</style>
      <lr-progress-ring class="ring" value="40"></lr-progress-ring>`);
    const ring = root.querySelector('.ring')!;
    expect(getComputedStyle(partOf(ring, 'label')).fontSize).to.equal('6px');
    expect(ring.shadowRoot!.querySelector('svg')!.getBoundingClientRect().width).to.equal(40);
  });
});

describe('private tokens of an outer component', () => {
  it('do not reach an alert with another appearance', async () => {
    const root = await mount(`<lr-alert open appearance="accent" variant="danger">Outer
      <lr-alert open variant="success" class="inner">Inner</lr-alert></lr-alert><lr-alert open variant="success" class="plain">Plain</lr-alert>`);
    const paint = (name: string): string[] => {
      const style = getComputedStyle(partOf(root.querySelector(name)!, 'base'));
      return [style.backgroundColor, style.color, style.borderTopColor];
    };
    expect(paint('.inner')).to.deep.equal(paint('.plain'));
  });

  it('do not reach a dialog or a drawer inside a floating drawer', async () => {
    const root = await mount(`<lr-drawer open floating label="Outer" style="--lr-overlay-radius: 12px; --lr-duration-base: 0ms">
      <lr-dialog open label="Inner" style="--lr-dialog-close-color: rgb(1, 2, 3)">Body</lr-dialog>
      <lr-drawer open label="Second">Body</lr-drawer></lr-drawer>`);
    const drawers = root.querySelectorAll<Updating & { open: boolean }>('lr-drawer');
    const dialog = root.querySelector<Updating & { open: boolean }>('lr-dialog')!;
    try {
      expect(getComputedStyle(partOf(dialog, 'close-button')).color).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(partOf(drawers[1]!, 'panel')).borderStartStartRadius).to.equal('0px');
    } finally {
      for (const el of [dialog, ...drawers]) el.open = false;
      await Promise.all([dialog, ...drawers].map((el) => el.updateComplete));
    }
  });

  it('do not reach a tree select in the label of a transfer list', async () => {
    const root = await mount(`<lr-transfer-list searchable style="--lr-transfer-list-pane-border-color: rgb(1, 2, 3)">
      <lr-tree-select slot="label" label="Team" searchable open></lr-tree-select></lr-transfer-list>`);
    const line = (name: string): string => getComputedStyle(partOf(root.querySelector(name)!, 'search')).borderBlockEndColor;
    expect(line('lr-transfer-list')).to.equal('rgb(1, 2, 3)');
    expect(line('lr-tree-select')).to.not.equal('rgb(1, 2, 3)');
  });

  it('do not reach the presets of a time range in the footer of a date picker', async () => {
    const range = '<lr-time-range slot="footer"></lr-time-range>';
    const root = await mount(`<lr-date-picker>${range}</lr-date-picker>${range}`);
    const names = ['bg', 'image', 'border-color'].map((name) => `--_lr-preset-selected-pressed-${name}`);
    const [inner, plain] = [...root.querySelectorAll('lr-time-range')].map((el) => names.map((name) => getComputedStyle(el).getPropertyValue(name)));
    expect(inner).to.deep.equal(plain);
  });

  it('do not reach a widget inside a maximized widget', async () => {
    const root = await mount(`<lr-widget fullscreen label="Outer"><lr-widget label="Inner" style="block-size: 300px">
      <div class="probe" style="block-size: var(--_lr-fill-block-size, 37px)"></div></lr-widget>
      <div class="outer" style="block-size: var(--_lr-fill-block-size, 37px)"></div></lr-widget>`);
    const height = (name: string): number => root.querySelector(name)!.getBoundingClientRect().height;
    expect(height('.outer')).to.be.greaterThan(37);
    expect(height('.probe')).to.equal(37);
  });

  it('do not reach a timeline inside a timeline item', async () => {
    const inner = '<lr-timeline class="inner"><lr-timeline-item>One</lr-timeline-item><lr-timeline-item>Two</lr-timeline-item></lr-timeline>';
    const read = (root: HTMLElement): string[] => {
      const item = root.querySelector('.inner lr-timeline-item')!;
      const base = getComputedStyle(partOf(item, 'base'));
      const rail = getComputedStyle(partOf(item, 'rail'));
      const content = getComputedStyle(partOf(item, 'content'));
      return [base.display, base.flexDirection, rail.position, rail.visibility, rail.backgroundColor, content.textAlign, getComputedStyle(item).maxInlineSize];
    };
    const expected = read(await mount(inner));
    for (const attrs of ['orientation="horizontal"', 'marker-placement="end"', 'marker-alignment="center"', 'marker-placement="alternate"']) {
      const root = await mount(`<div style="inline-size: 800px"><lr-timeline ${attrs}><lr-timeline-item>${inner}</lr-timeline-item></lr-timeline></div>`);
      expect(read(root), attrs).to.deep.equal(expected);
    }
  });
});
