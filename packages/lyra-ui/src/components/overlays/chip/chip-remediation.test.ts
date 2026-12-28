import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-chip-group.js';
import '../../lr-chip.js';
import '../../lr-tag.js';
import type { LyraChipGroup } from '../../lr-chip-group.js';
import type { LyraChip } from '../../lr-chip.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

describe('same-count chip assignments', () => {
  for (const operation of ['replace', 'reorder']) {
    it(`reconciles collapsed visibility after ${operation}`, async () => {
      const group = await fixture<LyraChipGroup>(html`<lr-chip-group max-visible="1">
        <lr-chip id="a">A</lr-chip><lr-chip id="b">B</lr-chip>
      </lr-chip-group>`);
      const first = group.querySelector<HTMLElement>('#a')!;
      const second = group.querySelector<HTMLElement>('#b')!;
      await waitUntil(() => second.hidden, 'the second chip starts collapsed');
      if (operation === 'replace') {
        const replacement = document.createElement('lr-chip');
        replacement.id = 'c';
        replacement.textContent = 'C';
        second.replaceWith(replacement);
        await waitUntil(() => replacement.hidden, 'the replacement obeys the collapsed limit');
        expect(second.hidden).to.be.false;
        expect(first.hidden).to.be.false;
      } else {
        group.insertBefore(second, first);
        await waitUntil(() => first.hidden && !second.hidden, 'the reordered assignment obeys the collapsed limit');
      }
      expect(group.querySelectorAll(':scope > :not([hidden])').length).to.equal(1);
    });
  }
});

it('preserves authored hidden and inert states while replacing a collapsed child', async () => {
  const group = await fixture<LyraChipGroup>(html`<lr-chip-group max-visible="1">
    <lr-chip id="hidden" hidden>Hidden</lr-chip><lr-chip id="inert" inert>Inert</lr-chip>
    <lr-chip id="visible">Visible</lr-chip><lr-chip id="collapsed">Collapsed</lr-chip>
  </lr-chip-group>`);
  const collapsed = group.querySelector<HTMLElement>('#collapsed')!;
  await waitUntil(() => collapsed.hidden, 'the managed chip starts collapsed');
  const replacement = document.createElement('lr-chip');
  replacement.textContent = 'Replacement';
  collapsed.replaceWith(replacement);
  await waitUntil(() => replacement.hidden, 'replacement visibility is reconciled');
  expect(collapsed.hidden).to.be.false;
  expect(group.querySelector<HTMLElement>('#hidden')!.hidden).to.be.true;
  expect(group.querySelector<HTMLElement>('#inert')!.inert).to.be.true;
  expect(group.querySelector<HTMLElement>('#inert')!.hidden).to.be.false;
  expect(group.querySelector<HTMLElement>('#visible')!.hidden).to.be.false;
});

it('sets the label font family through --lr-chip-font-family and inherits the surrounding family when unset', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="font-family: serif">
    <lr-chip>Plain</lr-chip><lr-chip style="--lr-chip-font-family: monospace">v1.2.3</lr-chip>
  </div>`);
  const [plain, mono] = [...wrapper.querySelectorAll('lr-chip')];
  await (plain as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  const family = (chip: Element) => getComputedStyle(chip.shadowRoot!.querySelector('[part="base"]')!).fontFamily;
  expect([family(plain!), family(mono!)]).to.deep.equal([getComputedStyle(plain!).fontFamily, 'monospace']);
});

describe('same-task mode revocation', () => {
  it('fires no lr-remove from the outgoing remove button once removable is revoked', async () => {
    const chip = await fixture<LyraChip>(html`<lr-chip removable value="a">Alpha</lr-chip>`);
    const button = chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    let removes = 0;
    chip.addEventListener('lr-remove', () => { removes += 1; });
    chip.removable = false;
    button.click();
    expect(removes).to.equal(0);
    await chip.updateComplete;
  });

  it('routes host focus and click away from a toggle button revoked in the same task', async () => {
    const chip = await fixture<LyraChip>(html`<lr-chip toggleable value="a">Alpha</lr-chip>`);
    const toggle = chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!;
    let requests = 0;
    let hostClicks = 0;
    chip.addEventListener('lr-change-request', () => { requests += 1; });
    chip.addEventListener('click', (event) => { if (event.target === chip) hostClicks += 1; });
    await focusByKeyboard(toggle);
    chip.toggleable = false;
    chip.click();
    expect(requests, 'the outgoing toggle is not activated').to.equal(0);
    expect(hostClicks, 'a passive chip keeps native host click').to.equal(1);
    chip.blur();
    expect(chip.shadowRoot!.activeElement === null, 'blur still releases the outgoing control').to.equal(true);
    chip.focus();
    expect(chip.shadowRoot!.activeElement === null, 'a passive chip has no focus target').to.equal(true);
    await chip.updateComplete;
  });
});

it('names a chip made toggleable before its first render on that render', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const chip = document.createElement('lr-chip') as LyraChip;
  chip.textContent = 'Alpha';
  const names: string[] = [];
  chip.addController({
    hostUpdated: () => {
      names.push(chip.shadowRoot!.querySelector('[part="toggle-button"]')?.getAttribute('aria-label') ?? '');
    },
  });
  host.append(chip);
  chip.toggleable = true;
  await chip.updateComplete;
  expect(names[0]).to.equal('Alpha');
});

it('keeps the start and end adornment wrappers on one shared rendered treatment', async () => {
  const chip = await fixture<LyraChip>(html`<lr-chip style="--lr-chip-icon-size: 19px">
    <span slot="start">S</span>Label<span slot="end">E</span>
  </lr-chip>`);
  const start = getComputedStyle(chip.shadowRoot!.querySelector('[part="start"]')!);
  const end = getComputedStyle(chip.shadowRoot!.querySelector('[part="end"]')!);
  for (const property of ['display', 'flexShrink', 'minWidth', 'overflow', 'alignItems', 'fontSize'] as const) {
    expect(end[property], property).to.equal(start[property]);
  }
  expect(start.fontSize).to.equal('19px');
});

for (const [name, attribute, button] of [['lr-chip', 'removable', 'remove-button'], ['lr-tag', 'with-remove', 'remove-button']] as const) {
  describe(`${name} action named through aria-labelledby`, () => {
    const actionName = (host: Element): string | null | undefined =>
      host.shadowRoot!.querySelector(`[part~="${button}"]`)?.getAttribute('aria-label');
    const mount = async (markup: string, before = ''): Promise<Element> => {
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      wrapper.innerHTML = `${before}<${name} ${attribute}>${markup}</${name}>`;
      const host = wrapper.lastElementChild as LyraChip;
      await host.updateComplete;
      return host;
    };
    const label = '<span role="img" aria-labelledby="fruit" style="display: inline-block; inline-size: 1em; block-size: 1em"></span>';

    it('leaves out what a visible target hides, but not the text of a hidden target', async () => {
      const shown = await mount(label, '<span id="fruit">Apple <span hidden>Pear</span></span>');
      await waitUntil(() => actionName(shown) === 'Remove Apple');
      shown.parentElement!.remove();
      const hidden = await mount(label, '<span id="fruit" hidden>Apple <span hidden>Pear</span></span>');
      await waitUntil(() => actionName(hidden) === 'Remove Apple Pear');
    });

    it('leaves generated actions out of the text it refers to', async () => {
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      const ref = (id: string) => `<span role="img" aria-labelledby="${id}" style="display: inline-block; inline-size: 1em; block-size: 1em"></span>`;
      // wait-reason: the two chips name each other; the wait also shows that the names stop changing.
      const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
      const names = () => [...wrapper.querySelectorAll(name)].map(actionName);
      wrapper.innerHTML = `<${name} id="first" ${attribute}>Apple ${ref('second')}</${name}><${name} id="second" ${attribute}>Pear ${ref('first')}</${name}>`;
      await settle();
      expect(names(), 'each names the other').to.deep.equal(['Remove Apple Pear', 'Remove Pear Apple']);
      wrapper.innerHTML = `<p id="both"><${name} ${attribute}>Pear</${name}> <${name} ${attribute}>${ref('both')}</${name}></p>`;
      await settle();
      expect(names(), 'one names an ancestor').to.deep.equal(['Remove Pear', 'Remove Pear']);
      wrapper.innerHTML = `<lr-chip id="toggle" toggleable>Plum</lr-chip><${name} ${attribute}>${ref('toggle')}</${name}>`;
      await settle();
      expect(actionName(wrapper.lastElementChild!), 'the label of a toggle').to.equal('Remove Plum');
    });

    it('follows text edits of a target outside the host and in another slot', async () => {
      const target = '<span id="fruit" slot="start">Apple</span>';
      for (const host of [() => mount(label, target), () => mount(label + target)]) {
        const el = await host();
        await waitUntil(() => actionName(el) === 'Remove Apple');
        document.getElementById('fruit')!.firstChild!.nodeValue = 'Pear';
        await waitUntil(() => actionName(el) === 'Remove Pear');
        el.parentElement!.remove();
      }
    });
  });
}
