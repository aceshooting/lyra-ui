import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { enterForcedColors, setForcedColors } from '../../../test/wtr-media.js';
import '../lr-app-rail-item.js';
import '../lr-button.js';
import '../lr-chat-composer.js';
import '../lr-color-picker.js';
import '../lr-combobox.js';
import '../lr-date-input.js';
import '../lr-date-picker.js';
import '../lr-file-input.js';
import '../lr-input.js';
import '../lr-media-card.js';
import '../lr-menu-item.js';
import '../lr-option.js';
import '../lr-org-chart.js';
import '../lr-rating.js';
import '../lr-select.js';
import '../lr-step.js';
import '../lr-stepper.js';
import '../lr-swatch-picker.js';
import '../lr-time-input.js';
import '../lr-token-input.js';
import '../lr-transfer-list.js';
import '../lr-tree-select.js';

const ITEMS = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }];
const CHART = [{ id: 'root', name: 'Ada', title: 'Lead', department: 'Research', disabled: true, children: [{ id: 'child', name: 'Ben' }] }];
const TREE = [{ id: 'a', label: 'Alpha', disabled: true }, { id: 'b', label: 'Beta' }];

const OPTIONS = html`<lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>`;

/** Each control with the parts that are unavailable in it, or in the elements `within` it. */
const CASES: readonly (readonly [name: string, markup: TemplateResult, parts: string, within?: string])[] = [
  ['link button', html`<lr-button disabled appearance="link">Save</lr-button>`, 'button'],
  ['link button with an address', html`<lr-button disabled appearance="link" href="#a">Open</lr-button>`, 'a[aria-disabled="true"]'],
  ['accent button', html`<lr-button disabled variant="brand" appearance="accent">Save</lr-button>`, 'button'],
  ['accent button with an address', html`<lr-button disabled variant="brand" appearance="accent" href="#a">Open</lr-button>`, 'a[aria-disabled="true"]'],
  ['accent select', html`<lr-select disabled multiple clearable appearance="accent" label="Team" .value=${['a', 'b']}>${OPTIONS}</lr-select>`,
    '[part="trigger"], [part~="tag"], [part~="tag__remove-button"], [part="clear-button"]'],
  ['accent combobox', html`<lr-combobox disabled multiple clearable appearance="accent" label="Team" .value=${['a', 'b']}>${OPTIONS}</lr-combobox>`,
    '[part="combobox"], [part~="tag"], [part~="tag__remove-button"], [part="clear-button"]'],
  ['accent tree select', html`<lr-tree-select disabled multiple clearable appearance="accent" label="Team" .values=${['b']} .nodes=${TREE}></lr-tree-select>`,
    '[part="trigger"], [part~="tag"], [part~="tag__remove-button"], [part="clear-button"]'],
  ['time input', html`<lr-time-input disabled clearable label="Start" value="10:30"></lr-time-input>`, '[part="segment"], button'],
  ['date range picker with times', html`<lr-date-picker disabled mode="range" with-time value="2026-07-15/2026-07-18"></lr-date-picker>`,
    '[part="segment"], button', 'lr-time-input'],
  ['file input', html`<lr-file-input disabled label="Files"></lr-file-input>`, '.dropzone-content'],
  ['file card', html`<lr-media-card disabled src="https://example.test/a.zip" filename="a.zip" mime-type="application/zip"></lr-media-card>`, '[part="filename"]'],
  ['danger menu item', html`<lr-menu-item disabled variant="danger">Delete</lr-menu-item>`, '[part="base"]'],
  ['current rail item', html`<lr-app-rail-item disabled current>Home</lr-app-rail-item>`, '[part="base"]'],
  ['active step', html`<lr-stepper clickable><lr-step active disabled>Plan</lr-step></lr-stepper>`, 'button.body', 'lr-step'],
  ['transfer list', html`<lr-transfer-list disabled searchable reorderable label="Roles" .items=${ITEMS} .value=${['b']}></lr-transfer-list>`,
    '[part="item"], button, input'],
  ['chat composer', html`<lr-chat-composer disabled value="Hello"></lr-chat-composer>`, '[part="action-button"], textarea'],
  ['org chart', html`<lr-org-chart default-expanded-depth="2" .nodes=${CHART}></lr-org-chart>`, '[part~="card-disabled"], [part="toggle"]:disabled'],
  ['token input', html`<lr-token-input disabled label="Tags" .value=${['one', 'two']}></lr-token-input>`, 'button, input, [part~="token"]'],
  ['date picker', html`<lr-date-picker disabled caption-layout="dropdown" value="2026-07-15"></lr-date-picker>`, 'button:disabled, select:disabled'],
  ['date input', html`<lr-date-input disabled label="Day" value="2026-07-15"><span slot="start">On</span></lr-date-input>`, '[part="input-wrapper"]'],
  ['combobox with a value', html`<lr-combobox disabled label="Team" value="a">${OPTIONS}</lr-combobox>`, '[part="combobox"]'],
  ['input', html`<lr-input disabled label="Name" value="Ada"></lr-input>`, 'input'],
  ['select', html`<lr-select disabled label="Team"></lr-select>`, '[part="trigger"]'],
  ['color picker', html`<lr-color-picker disabled label="Accent"></lr-color-picker>`, 'button, input'],
  ['tree select', html`<lr-tree-select open label="Team" value="a" .nodes=${TREE}></lr-tree-select>`, '[part~="node"][aria-disabled="true"]'],
];

/** The opacity an element is painted with: its own times that of everything around it, up to a popup that fades in. */
function painted(element: Element): number {
  let opacity = 1;
  for (let node: Node | null = element; node; node = node.parentNode ?? (node as Partial<ShadowRoot>).host ?? null) {
    if (node instanceof Element && node.getAttribute('part') === 'popup') break;
    if (node instanceof Element) opacity *= Number(getComputedStyle(node).opacity);
  }
  return opacity;
}

async function partsOf(markup: TemplateResult, parts: string, within?: string): Promise<Element[]> {
  const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(markup);
  await el.updateComplete;
  const owners = (): Element[] => within ? [...el.querySelectorAll(within), ...el.shadowRoot!.querySelectorAll(within)] : [el];
  const found = (): Element[] => owners().flatMap((owner) => [...(owner.shadowRoot?.querySelectorAll(parts) ?? [])]);
  await waitUntil(() => found().length > 0, `${el.localName} shows ${parts}`);
  return found();
}

/** The element and what is inside it that shows text of its own; the list of a closed select is not shown. */
const withText = (element: Element): Element[] => [element, ...[...element.querySelectorAll(':not(option)')].filter((inner) =>
  [...inner.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== ''))];

const partName = (element: Element): string => element.getAttribute('part') ?? element.localName;

describe('disabled parts', () => {
  for (const [name, markup, parts, within] of CASES) {
    it(`of a ${name} are dimmed once, and gray instead with forced colors`, async () => {
      for (const element of await partsOf(markup, parts, within)) {
        // Only the frame of a drop zone is dimmed, and the tags beside a trigger keep their opacity.
        if (name !== 'file input' && !(name.endsWith('select') && partName(element).startsWith('tag tag__base'))) expect(painted(element), partName(element)).to.equal(0.5);
      }
      if (!(await enterForcedColors())) return;
      try {
        const gray = await fixture<HTMLElement>(html`<span style="forced-color-adjust: none; color: GrayText"></span>`);
        const canvas = await fixture<HTMLElement>(html`<span style="forced-color-adjust: none; background: Canvas"></span>`);
        for (const element of await partsOf(markup, parts, within)) {
          expect(painted(element), partName(element)).to.equal(1);
          for (const shown of withText(element)) {
            expect(getComputedStyle(shown).color, `${partName(element)}: ${partName(shown)}`).to.equal(getComputedStyle(gray).color);
          }
          if (name.startsWith('accent')) {
            const background = getComputedStyle(element).backgroundColor;
            if (!background.endsWith(', 0)')) expect(background, partName(element)).to.equal(getComputedStyle(canvas).backgroundColor);
          }
        }
      } finally {
        await setForcedColors('none');
      }
    });
  }

  it('show the placeholder of an empty field in the gray of the field', async () => {
    const el = await fixture<HTMLElement>(html`<lr-input disabled label="Name" placeholder="Ada"></lr-input>`);
    const input = el.shadowRoot!.querySelector('input')!;
    try {
      if (await enterForcedColors()) expect(getComputedStyle(input, '::placeholder').color).to.equal(getComputedStyle(input).color);
    } finally {
      await setForcedColors('none');
    }
  });

  it('keep colors that carry a value, and are dimmed instead', async () => {
    const icon = html`<svg viewBox="0 0 1 1"><path d="M0 0h1v1z" fill="currentColor"></path></svg>`;
    const root = await fixture<HTMLElement>(html`<div><lr-rating disabled value="2"></lr-rating>
      <lr-swatch-picker disabled aria-label="Accent" .items=${[{ value: 'a', label: 'Red', color: 'rgb(200, 0, 0)', icon }]}></lr-swatch-picker></div>`);
    const part = (tag: string, selector: string): Element => root.querySelector(tag)!.shadowRoot!.querySelector(selector)!;
    await waitUntil(() => part('lr-rating', '[part="star-fill"]') && part('lr-swatch-picker', '[part="swatch-icon"]'), 'both are shown');
    try {
      if (!(await enterForcedColors())) return;
      expect(getComputedStyle(part('lr-rating', '[part="star-fill"]')).color).to.not.equal(getComputedStyle(part('lr-rating', '[part="star"]')).color);
      expect(painted(part('lr-rating', '[part="star-fill"]'))).to.equal(0.5);
      expect(getComputedStyle(part('lr-swatch-picker', '[part="swatch-icon"]')).color).to.equal('rgb(200, 0, 0)');
      expect(painted(part('lr-swatch-picker', '[part="swatch-icon"]'))).to.equal(0.5);
    } finally {
      await setForcedColors('none');
    }
  });
});
