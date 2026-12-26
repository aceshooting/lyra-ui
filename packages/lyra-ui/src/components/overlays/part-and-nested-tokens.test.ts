import { expect, fixture } from '@open-wc/testing';
import '../lr-alert.js';
import '../lr-button.js';
import '../lr-checkbox.js';
import '../lr-dialog.js';
import '../lr-drawer.js';
import '../lr-help.js';
import '../lr-progress-ring.js';
import '../lr-switch.js';
import '../lr-timeline.js';
import '../lr-timeline-item.js';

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
