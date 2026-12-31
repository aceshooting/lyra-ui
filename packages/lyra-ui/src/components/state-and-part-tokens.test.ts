import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { activeFill, activeFillDoubled, hoverFill, hoverFillDoubled } from '../internal/interactive-control.styles.js';
import { resolvedInShadow } from '../../test/shadow-style.js';
import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import './lr-attachment-trigger.js';
import './lr-audio-player.js';
import './lr-audio-waveform.js';
import './lr-av-player.js';
import './lr-barcode-scanner.js';
import './lr-copy-button.js';
import './lr-diagram-viewer.js';
import './lr-diff-view.js';
import './lr-document-preview.js';
import './lr-file-input.js';
import './lr-flag.js';
import './lr-icon-button.js';
import './lr-image-editor.js';
import './lr-json-viewer.js';
import './lr-known-date.js';
import './lr-lightbox-item.js';
import './lr-multi-split.js';
import './lr-node-palette.js';
import './lr-page.js';
import './lr-poll-status.js';
import './lr-random-content.js';
import './lr-source-picker.js';
import './lr-step.js';
import './lr-stepper.js';
import './lr-tab.js';
import './lr-tour.js';

type Mounted = HTMLElement & { updateComplete: Promise<unknown> };

async function mount(template: TemplateResult): Promise<Mounted> {
  const el = await fixture<Mounted>(template);
  await el.updateComplete;
  return el;
}

const query = (root: Element | ShadowRoot, selector: string): HTMLElement => root.querySelector<HTMLElement>(selector)!;

/** Markup that needs a camera or a loaded file, put straight into the shadow tree that styles it. */
function insert(root: Element | ShadowRoot, markup: string): HTMLElement {
  const holder = document.createElement('div');
  holder.innerHTML = markup;
  const node = holder.firstElementChild as HTMLElement;
  root.append(node);
  return node;
}

async function pointerStates(part: HTMLElement, read: () => string, hovered: string, pressed: string): Promise<void> {
  try {
    await hoverUntilMatched(part, 'the pointer is on the part');
    await waitUntil(() => read() === hovered, `hover: ${read()} instead of ${hovered}`);
    await sendMouse({ type: 'down' });
    await waitUntil(() => read() === pressed, `press: ${read()} instead of ${pressed}`);
  } finally {
    // Move off non-draggable buttons before releasing so press-style probes do not click live
    // controls (such as <lr-attachment-trigger>'s file picker or <lr-audio-player>'s play button)
    // without initiating a native drag on anchors, images, or split dividers.
    if (part.tagName === 'BUTTON' && !part.querySelector('img')) {
      await sendMouse({ type: 'move', position: [0, 0] });
    }
    await resetMouse();
  }
}

const RED = 'rgb(200, 0, 0)';
const IMAGE = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/%3E';

describe('hover and press step from the color that was set', () => {
  const soft = [hoverFill, activeFill] as const;
  const strong = [hoverFillDoubled, activeFillDoubled] as const;
  const button = async (host: Mounted, find: (host: Mounted) => HTMLElement): Promise<HTMLElement> => find(host);
  const inTrigger = (host: Mounted): HTMLElement => query(query(host.shadowRoot!, '.trigger-button').shadowRoot!, '[part~="button"]');
  const inPlayer = (host: Mounted): HTMLElement => query(host.shadowRoot!, '[part="play-button"]');
  const inScanner = (host: Mounted): HTMLElement => insert(host.shadowRoot!, '<button part="switch-camera-button">C</button>');
  const cases = [
    ['lr-attachment-trigger', () => html`<lr-attachment-trigger></lr-attachment-trigger>`, inTrigger, soft],
    ['lr-audio-player', () => html`<lr-audio-player src="data:audio/wav;base64,"></lr-audio-player>`, inPlayer, strong],
    ['lr-barcode-scanner', () => html`<lr-barcode-scanner></lr-barcode-scanner>`, inScanner, soft],
  ] as const;
  for (const [name, template, find, [hover, active]] of cases) {
    it(`${name}: icon button colors`, async () => {
      const host = await mount(template());
      const part = await button(host, find);
      await waitUntil(() => !(part as HTMLButtonElement).disabled, 'the button is enabled');
      part.style.transition = 'none';
      const mix = (fill: { cssText: string }): string => resolvedInShadow(host, `background: ${fill.cssText}`, 'background-color');
      const read = (): string => getComputedStyle(part).backgroundColor;
      host.style.setProperty('--lr-icon-button-bg', RED);
      await pointerStates(part, read, mix(hover(RED)), mix(active(RED)));
      host.style.setProperty('--lr-icon-button-hover-bg', 'rgb(0, 120, 0)');
      await pointerStates(part, read, 'rgb(0, 120, 0)', mix(active('rgb(0, 120, 0)')));
    });
  }

  it('lr-multi-split: divider', async () => {
    const split = await mount(html`<lr-multi-split style="inline-size: 320px; block-size: 120px; --lr-multi-split-divider-hover-color: ${RED}">
      <div>A</div><div>B</div></lr-multi-split>`);
    const divider = query(split.shadowRoot!, '[part="divider"]');
    await pointerStates(divider, () => getComputedStyle(divider, '::before').backgroundColor, RED,
      resolvedInShadow(split, `background: ${activeFill(RED).cssText}`, 'background-color'));
  });

  it('lr-av-player: current transcript cue', async () => {
    const player = await mount(html`<lr-av-player kind="audio" style=${`--lr-av-player-cue-current-bg: ${RED}`}
      .cues=${[{ cueId: 'a', start: 0, end: 5, text: 'One' }]}></lr-av-player>`);
    await waitUntil(() => player.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot, 'the transcript');
    const cue = insert(query(player.shadowRoot!, 'lr-virtual-list').shadowRoot!, '<button part="cue cue-current" style="transition: none">One</button>');
    const mix = (fill: { cssText: string }): string => resolvedInShadow(player, `background: ${fill.cssText}`, 'background-color');
    await pointerStates(cue, () => getComputedStyle(cue).backgroundColor, mix(hoverFill(RED)), mix(activeFill(RED)));
  });
});

describe('tokens reach the part that they are set on', () => {
  it('lr-step: marker and connector', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <style>
        lr-step::part(marker) { --lr-stepper-marker-size: 50px; }
        lr-step::part(connector) {
          --lr-stepper-connector-width: 7px;
          --lr-stepper-connector-color: ${RED};
          --lr-stepper-step-gap: 40px;
          --lr-stepper-connector-gap: 0px;
        }
      </style>
      <lr-stepper><lr-step name="a">A</lr-step><lr-step name="b">B</lr-step></lr-stepper>
      <lr-stepper orientation="vertical"><lr-step name="a">A</lr-step><lr-step name="b">B</lr-step></lr-stepper>
    </div>`);
    const steps = [...wrapper.querySelectorAll<Mounted>('lr-step')];
    await waitUntil(() => steps.every((step) => step.shadowRoot?.querySelector('.connector')), 'the steps render');
    await waitUntil(() => query(steps[3]!.shadowRoot!, '.step').hasAttribute('data-vertical'), 'the second one is vertical');
    const marker = query(steps[0]!.shadowRoot!, '[part="marker"]').getBoundingClientRect();
    expect([marker.width, marker.height]).to.deep.equal([50, 50]);
    const line = query(steps[0]!.shadowRoot!, '.connector-end');
    expect([line.getBoundingClientRect().height, getComputedStyle(line).backgroundColor]).to.deep.equal([7, RED]);
    const pad = parseFloat(getComputedStyle(query(steps[3]!.shadowRoot!, '.body')).paddingBlockStart);
    expect(query(steps[3]!.shadowRoot!, '.connector-start').getBoundingClientRect().height).to.be.closeTo(40 + pad, 0.5);
  });

  it('lr-file-input: focus shadow', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <style>lr-file-input::part(file-input) { --lr-form-control-focus-shadow: 0 0 0 3px ${RED}; }</style>
      <lr-file-input label="File"></lr-file-input></div>`);
    const input = query(query(wrapper, 'lr-file-input').shadowRoot!, '[part~="file-input"]');
    await focusByKeyboard(input);
    expect(getComputedStyle(input).boxShadow).to.contain(RED);
  });

  it('lr-lightbox-item: colors under their short names', async () => {
    const item = await mount(html`<lr-lightbox-item type="video" src="data:," style="--controls-background: ${RED}; --controls-color: rgb(1, 2, 3)"></lr-lightbox-item>`);
    const style = getComputedStyle(query(item.shadowRoot!, '[part="play-glyph"]'));
    expect([style.backgroundColor, style.color]).to.deep.equal([RED, 'rgb(1, 2, 3)']);
  });
});

it('a circular lr-flag stays round whichever way its size is set', async () => {
  for (const [style, size] of [['', 16], ['height: 48px', 48], ['--lr-flag-size: 40px', 40]] as const) {
    const box = await fixture<HTMLElement>(html`<div style="display: flex; flex-direction: column; inline-size: 300px; font-size: 16px">
      <lr-flag shape="circle" src=${IMAGE} aria-label="Japan" style=${style}></lr-flag></div>`);
    const flag = query(box, 'lr-flag');
    await waitUntil(() => flag.shadowRoot!.querySelector('[part="image"]:not([hidden])'), 'the flag is loaded');
    const { width, height } = flag.getBoundingClientRect();
    expect([width, height], style).to.deep.equal([size, size]);
  }
});

it('nested players and scanners keep their own size', async () => {
  const styles = async (tag: 'lr-audio-player' | 'lr-barcode-scanner', part: string, slot: string, read: (style: CSSStyleDeclaration) => string) => {
    const outer = document.createElement(tag) as Mounted;
    const inner = document.createElement(tag) as Mounted;
    const alone = document.createElement(tag) as Mounted;
    outer.setAttribute('size', 'xl');
    inner.slot = slot;
    outer.append(inner);
    const box = await fixture<HTMLElement>(html`<div></div>`);
    box.append(outer, alone);
    await Promise.all([outer, inner, alone].map((el) => el.updateComplete));
    return [inner, alone].map((el) => read(getComputedStyle(query(el.shadowRoot!, `[part="${part}"]`))));
  };
  const [padding, ownPadding] = await styles('lr-audio-player', 'base', 'header', (style) => `${style.padding} ${style.rowGap}`);
  expect(padding).to.equal(ownPadding);
  const [height, ownHeight] = await styles('lr-barcode-scanner', 'viewport', 'controls', (style) => style.minBlockSize);
  expect(height).to.equal(ownHeight);
});

it('a compact lr-audio-player without a frame has no padding', async () => {
  const player = await mount(html`<lr-audio-player frame="plain" compact></lr-audio-player>`);
  expect(getComputedStyle(query(player.shadowRoot!, '[part="base"]')).padding).to.equal('0px');
});

it('the focus ring of the lr-image-editor comparison stays while the pointer is on it', async () => {
  const editor = await mount(html`<lr-image-editor></lr-image-editor>`);
  const stage = insert(editor.shadowRoot!, '<div class="comparison-stage"><canvas tabindex="0" width="40" height="20"></canvas></div>');
  const canvas = stage.firstElementChild as HTMLElement;
  const ring = (): string => { const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(canvas); return `${outlineStyle} ${outlineWidth} ${outlineColor}`; };
  await focusByKeyboard(canvas);
  const focused = ring();
  try {
    await hoverUntilMatched(canvas, 'the pointer is on the canvas');
    expect(canvas.matches(':focus-visible')).to.equal(true);
    expect(ring()).to.equal(focused);
  } finally {
    await resetMouse();
  }
});

describe('forced colors', () => {
  let active = false;
  beforeEach(async function () {
    active = await enterForcedColors();
    if (!active) this.skip();
  });
  afterEach(async () => {
    await resetMouse();
    if (active) await setForcedColors('none');
  });
  const system = (color: string): string => {
    const probe = document.createElement('span');
    probe.style.cssText = `forced-color-adjust: none; color: ${color}`;
    document.body.append(probe);
    try { return getComputedStyle(probe).color; } finally { probe.remove(); }
  };

  it('the focus ring of a pressed button lies on the page in a page color', async () => {
    for (const [tag, part] of [['lr-audio-player', 'mute-button'], ['lr-barcode-scanner', 'pause-button'], ['lr-barcode-scanner', 'torch-button']] as const) {
      const host = await mount(tag === 'lr-audio-player' ? html`<lr-audio-player></lr-audio-player>` : html`<lr-barcode-scanner></lr-barcode-scanner>`);
      const button = insert(host.shadowRoot!, `<button part="${part}" aria-pressed="true" style="transition: none">P</button>`);
      expect(getComputedStyle(button).backgroundColor, `${part} pressed`).to.equal(system('Highlight'));
      await focusByKeyboard(button);
      const style = getComputedStyle(button);
      expect(parseFloat(style.outlineOffset), part).to.be.at.least(0);
      expect(style.outlineStyle, part).to.not.equal('none');
      expect([system('HighlightText'), system('Canvas')], part).to.not.include(style.outlineColor);
    }
  });

  const outlined = [
    ['lr-audio-waveform', () => html`<lr-audio-waveform></lr-audio-waveform>`, '[part="seek"]', '<div part="track" style="block-size: 40px"><button part="seek"></button></div>', true],
    ['lr-page', () => html`<lr-page></lr-page>`, '[part~="navigation-toggle"]', '<button part="navigation-toggle">N</button>', false],
    ['lr-lightbox-item', () => html`<lr-lightbox-item type="video" src=${IMAGE} thumbnail=${IMAGE}></lr-lightbox-item>`, '[part="trigger"]', '', false],
  ] as const;
  for (const [name, template, selector, markup, clipped] of outlined) {
    it(`${name} shows hover and press`, async () => {
      const host = await mount(template());
      const root = markup ? insert(host.shadowRoot!, `<div>${markup}</div>`) : host.shadowRoot!;
      const part = query(root, selector);
      part.style.transition = 'none';
      const read = (): string[] => {
        const style = getComputedStyle(part);
        if (clipped) expect(parseFloat(style.outlineOffset), 'inside the clipping track').to.be.at.most(-parseFloat(style.outlineWidth) + 0.01);
        return [style.outlineStyle, style.outlineWidth];
      };
      await hoverUntilMatched(part, 'the pointer is on the part');
      const hovered = read();
      expect(hovered[0]).to.not.equal('none');
      await sendMouse({ type: 'down' });
      await waitUntil(() => part.matches(':active'), 'the part is pressed');
      expect(read()).to.not.deep.equal(hovered);
      expect(read()[0]).to.not.equal('none');
    });
  }

  it('the skip link of lr-page shows hover and press while it has the keyboard focus', async () => {
    const host = await mount(html`<lr-page></lr-page>`);
    const link = query(host.shadowRoot!, '[part~="skip-to-content"]');
    link.style.transition = 'none';
    await focusByKeyboard(link);
    const read = (): string[] => [getComputedStyle(link).backgroundColor, getComputedStyle(link).color];
    expect(read()[0]).to.not.equal(system('Highlight'));
    await hoverUntilMatched(link, 'the pointer is on the link');
    expect(read()).to.deep.equal([system('Highlight'), system('HighlightText')]);
    await sendMouse({ type: 'down' });
    await waitUntil(() => link.matches(':active'), 'the link is pressed');
    expect(read()).to.deep.equal([system('HighlightText'), system('Highlight')]);
    expect([getComputedStyle(link).opacity, getComputedStyle(link).outlineStyle === 'none'], 'the link and its focus ring stay').to.deep.equal(['1', false]);
  });

  it('the close affordance of the active lr-tab differs from the tab fill', async () => {
    const tab = await mount(html`<lr-tab active closable>One</lr-tab>`);
    const close = query(tab.shadowRoot!, '[part~="close-button"]');
    close.style.transition = 'none';
    await hoverUntilMatched(close, 'the pointer is on the close affordance');
    expect(getComputedStyle(close).backgroundColor).to.equal(system('HighlightText'));
    expect(getComputedStyle(close).color).to.equal(system('Highlight'));
  });

  it('a locked lr-step shows a gray marker, also when it is completed', async () => {
    const stepper = await mount(html`<lr-stepper linear clickable active="a">
      <lr-step name="a">A</lr-step><lr-step name="b">B</lr-step><lr-step name="c" completed>C</lr-step></lr-stepper>`);
    const steps = [...stepper.querySelectorAll<Mounted>('lr-step')];
    await waitUntil(() => steps.slice(1).every((step) => step.shadowRoot!.querySelector('button.body:disabled')), 'the later steps are locked');
    for (const step of steps.slice(1)) {
      const marker = query(step.shadowRoot!, '[part="marker"]');
      marker.style.transition = 'none';
      expect([getComputedStyle(marker).color, getComputedStyle(marker).backgroundColor]).to.deep.equal([system('GrayText'), system('Canvas')]);
    }
  });
});

describe('icon button colors hold through hover and press', () => {
  const GREEN = 'rgb(0, 120, 0)';
  const cases = [
    ['lr-json-viewer', 'toggle', '--lr-icon-button-hover-color'],
    ['lr-json-viewer', 'copy-button', '--lr-icon-button-hover-color'],
    ['lr-poll-status', 'pause-button', '--lr-icon-button-hover-color'],
    ['lr-poll-status', 'refresh-button', '--lr-icon-button-hover-color'],
    ['lr-random-content', 'next-button', '--lr-icon-button-color'],
    ['lr-diff-view', 'copy-button', '--lr-icon-button-color'],
    ['lr-diff-view', 'line-highlight-action', '--lr-icon-button-color'],
    ['lr-node-palette', 'search-clear', '--lr-icon-button-color'],
  ] as const;
  for (const [name, part, token] of cases) {
    it(`${name}: ${part}`, async () => {
      const host = await mount(html`<div></div>`);
      const el = document.createElement(name) as Mounted;
      host.append(el);
      await el.updateComplete;
      el.style.setProperty(token, GREEN);
      const button = insert(el.shadowRoot!, `<button part="${part}" style="transition: none">B</button>`);
      await pointerStates(button, () => getComputedStyle(button).color, GREEN, GREEN);
    });
  }

  it('lr-json-viewer and lr-poll-status press from the hover fill of the icon button', async () => {
    for (const [name, part] of [['lr-json-viewer', 'toggle'], ['lr-poll-status', 'refresh-button']] as const) {
      const host = await mount(html`<div></div>`);
      const el = document.createElement(name) as Mounted;
      host.append(el);
      await el.updateComplete;
      el.style.setProperty('--lr-icon-button-hover-bg', GREEN);
      const button = insert(el.shadowRoot!, `<button part="${part}" style="transition: none">B</button>`);
      await pointerStates(button, () => getComputedStyle(button).backgroundColor, GREEN,
        resolvedInShadow(el, `background: ${activeFill(GREEN).cssText}`, 'background-color'));
    }
  });

  for (const part of ['base', 'base-control']) it(`lr-copy-button: a color set on its ${part} part`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><style>lr-copy-button::part(${part}) { --lr-icon-button-color: ${GREEN}; }</style>
      <lr-copy-button value="x"></lr-copy-button></div>`);
    const copy = query(wrapper, 'lr-copy-button') as Mounted;
    await copy.updateComplete;
    const inner = query(copy.shadowRoot!, '[part~="base"]') as Mounted;
    await inner.updateComplete;
    const button = query(inner.shadowRoot!, 'button');
    button.style.transition = 'none';
    await pointerStates(button, () => getComputedStyle(button).color, GREEN, GREEN);
  });

  it('lr-document-preview: the download link presses from its hover token', async () => {
    const el = await mount(html`<lr-document-preview style="--lr-document-preview-download-link-hover-bg: ${GREEN}"></lr-document-preview>`);
    const link = insert(el.shadowRoot!, '<a part="download-link" href="#" style="transition: none">D</a>');
    await pointerStates(link, () => getComputedStyle(link).backgroundColor, GREEN,
      resolvedInShadow(el, `background: ${activeFill(GREEN).cssText}`, 'background-color'));
  });
});

describe('more states under forced colors', () => {
  before(async function () { if (!(await enterForcedColors())) this.skip(); });
  after(() => setForcedColors('none'));
  afterEach(() => resetMouse());

  it('a disabled action is gray and not dimmed', async () => {
    for (const [name, part] of [['lr-icon-button', 'button'], ['lr-poll-status', 'refresh-button'], ['lr-diagram-viewer', 'zoom-in'], ['lr-tour', 'previous-button']] as const) {
      const host = await mount(html`<div></div>`);
      const el = document.createElement(name) as Mounted;
      host.append(el);
      await el.updateComplete;
      const button = insert(el.shadowRoot!, `<button part="${part}" disabled style="transition: none">B</button>`);
      const gray = resolvedInShadow(el, 'color: GrayText', 'color');
      expect([getComputedStyle(button).opacity, getComputedStyle(button).color], name).to.deep.equal(['1', gray]);
    }
  });

  it('a filled lr-known-date has field borders', async () => {
    const el = await mount(html`<lr-known-date appearance="filled"></lr-known-date>`);
    const input = query(el.shadowRoot!, '[part="field-input"]');
    input.style.transition = 'none';
    expect(getComputedStyle(input).borderTopColor).to.equal(resolvedInShadow(el, 'color: ButtonText', 'color'));
  });

  it('a readonly lr-source-picker does not dim its checkboxes', async () => {
    const el = await mount(html`<lr-source-picker readonly></lr-source-picker>`);
    const box = insert(query(el.shadowRoot!, '[part="base"]'), '<span part="checkbox" data-state="true"></span>');
    expect(getComputedStyle(box).opacity).to.equal('1');
  });

  it('lr-diff-view marks changed words without color', async () => {
    const el = await mount(html`<lr-diff-view></lr-diff-view>`);
    const line = (part: string): string => getComputedStyle(insert(el.shadowRoot!, `<span part="${part}">x</span>`)).textDecorationLine;
    expect([line('inline-add'), line('inline-remove')]).to.deep.equal(['underline', 'line-through']);
  });

  it('the pressed source toggle and the download link show the pointer', async () => {
    for (const [name, markup] of [
      ['lr-diagram-viewer', '<button part="source-toggle" data-active style="transition: none">S</button>'],
      ['lr-document-preview', '<a part="download-link" href="#" style="transition: none">D</a>'],
    ] as const) {
      const host = await mount(html`<div></div>`);
      const el = document.createElement(name) as Mounted;
      host.append(el);
      await el.updateComplete;
      const part = insert(el.shadowRoot!, markup);
      const read = (): string => {
        const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(part);
        return [outlineStyle, outlineWidth, outlineOffset].join(' ');
      };
      const resting = read();
      await hoverUntilMatched(part, name);
      const hovered = read();
      expect(hovered, name).to.not.equal(resting);
      await sendMouse({ type: 'down' });
      await waitUntil(() => part.matches(':active'), 'pressed');
      expect(read(), name).to.not.equal(hovered);
      await resetMouse();
    }
  });
});
