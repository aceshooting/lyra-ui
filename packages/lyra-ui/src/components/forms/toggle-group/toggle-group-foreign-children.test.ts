import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { LyraToggleGroup } from '../../lr-toggle-group.js';
import { LyraToggle } from '../../lr-toggle.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const control = (toggle: LyraToggle): HTMLButtonElement | null =>
  toggle.shadowRoot?.querySelector<HTMLButtonElement>('[part~="button"]') ?? null;

const zeroStops = (group: LyraToggleGroup): string[] =>
  [...group.querySelectorAll<LyraToggle>('lr-toggle')]
    .filter((toggle) => control(toggle)?.getAttribute('tabindex') === '0')
    .map((toggle) => toggle.value);

describe('lr-toggle-group non-toggle content', () => {
  it('waits once for the missing scoped definition even when the page already defines toggles', async function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({ 'lr-toggle-group': LyraToggleGroup });
    const root = scope.attachShadow(await fixture<HTMLElement>(html`<div></div>`));
    const waits: string[] = [];
    const whenDefined = scope.registry.whenDefined.bind(scope.registry);
    scope.registry.whenDefined = (name) => {
      waits.push(name);
      return whenDefined(name);
    };
    root.innerHTML = '<lr-toggle-group label="Format"><lr-toggle value="a">A</lr-toggle><lr-toggle value="b">B</lr-toggle></lr-toggle-group>';
    const group = root.querySelector<LyraToggleGroup>('lr-toggle-group')!;
    group.value = ['b'];
    // Resolve before yielding to a new task, even if a page-registry retry loop regresses.
    await group.updateComplete;
    scope.define('lr-toggle', LyraToggle);
    await whenDefined('lr-toggle');
    expect(waits).to.deep.equal(['lr-toggle']);
    expect([...group.value]).to.deep.equal(['b']);
  });

  it('ignores keyboard and pointer interaction on a non-toggle child', async () => {
    const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Format">
      <lr-toggle value="a">A</lr-toggle>
      <button id="extra" type="button">Extra</button>
      <lr-toggle value="b">B</lr-toggle>
    </lr-toggle-group>`);
    await group.updateComplete;
    expect(zeroStops(group)).to.deep.equal(['a']);
    const extra = group.querySelector<HTMLButtonElement>('#extra')!;

    await focusByKeyboard(extra, group.parentElement!);
    await sendKeys({ press: 'ArrowRight' });
    extra.click();
    await group.updateComplete;

    expect(group.ownerDocument.activeElement === extra, 'focus stays on the foreign child').to.equal(true);
    expect(zeroStops(group)).to.deep.equal(['a']);
    expect([...group.querySelectorAll<LyraToggle>('lr-toggle')].some((toggle) => toggle.pressed)).to.equal(false);
  });

  it('moves the roving tab stop to a newcomer when the focused toggle is replaced wholesale', async () => {
    const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Format">
      <lr-toggle value="a">A</lr-toggle>
    </lr-toggle-group>`);
    await group.updateComplete;
    const first = group.querySelector<LyraToggle>('lr-toggle')!;
    await focusByKeyboard(control(first)!, group.parentElement!);

    const replacement = document.createElement('lr-toggle') as LyraToggle;
    replacement.value = 'z';
    replacement.textContent = 'Z';
    first.replaceWith(replacement);

    await waitUntil(() => zeroStops(group).join() === 'z', 'the newcomer becomes the tab stop');
    expect(zeroStops(group)).to.deep.equal(['z']);
  });
});

describe('lr-toggle-group value writes', () => {
  it('releases every toggle when value is cleared with null', async () => {
    const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Format">
      <lr-toggle value="a" pressed>A</lr-toggle>
      <lr-toggle value="b" pressed>B</lr-toggle>
    </lr-toggle-group>`);
    await group.updateComplete;
    expect([...group.value]).to.deep.equal(['a', 'b']);
    group.value = null;
    await group.updateComplete;
    expect([...group.value]).to.deep.equal([]);
  });
});
