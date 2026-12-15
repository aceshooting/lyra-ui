import { fixture, expect, html } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import type { PlaceStrategy } from './positioner.js';
import {
  PositioningStrategyState,
  positioningStrategyConverter,
  resolveEffectivePositioningStrategy,
} from './positioning-strategy.js';

it('falls back to the caller-supplied default when nothing else applies', async () => {
  const el = await fixture(html`<div></div>`);
  expect(resolveEffectivePositioningStrategy(el, undefined, 'absolute')).to.equal('absolute');
  expect(resolveEffectivePositioningStrategy(el, undefined, 'fixed')).to.equal('fixed');
});

it('lets an explicit value win over everything else, including an ancestor override', async () => {
  const wrapper = await fixture(
    html`<div style="--lr-positioning-strategy: fixed"><span></span></div>`,
  );
  const child = wrapper.querySelector('span')!;
  expect(resolveEffectivePositioningStrategy(child, 'absolute', 'fixed')).to.equal('absolute');
});

it('inherits the custom property from an ancestor when no explicit value is set', async () => {
  const wrapper = await fixture(
    html`<div style="--lr-positioning-strategy: fixed"><span></span></div>`,
  );
  const child = wrapper.querySelector('span')!;
  expect(resolveEffectivePositioningStrategy(child, undefined, 'absolute')).to.equal('fixed');
});

it('reads the property directly on the element itself, not only from an ancestor', async () => {
  const el = await fixture(html`<div style="--lr-positioning-strategy: absolute"></div>`);
  expect(resolveEffectivePositioningStrategy(el, undefined, 'fixed')).to.equal('absolute');
});

it('ignores an unrecognized custom-property value and falls back', async () => {
  const el = await fixture(html`<div style="--lr-positioning-strategy: sticky"></div>`);
  expect(resolveEffectivePositioningStrategy(el, undefined, 'absolute')).to.equal('absolute');
});

it('never changes behaviour for an element with no ancestor override and no explicit value', async () => {
  const wrapper = await fixture(html`<div><span></span></div>`);
  const child = wrapper.querySelector('span')!;
  expect(resolveEffectivePositioningStrategy(child, undefined, 'absolute')).to.equal('absolute');
  expect(resolveEffectivePositioningStrategy(child, undefined, 'fixed')).to.equal('fixed');
});

it('applies a container contextual default only below every authored value', async () => {
  const wrapper = await fixture(html`
    <div>
      <div id="row" style="--_lr-positioning-strategy-default: fixed"><span id="plain"></span></div>
      <div style="--lr-positioning-strategy: absolute">
        <div style="--_lr-positioning-strategy-default: fixed"><span id="authored"></span></div>
      </div>
      <div style="--_lr-positioning-strategy-default: sideways"><span id="invalid"></span></div>
    </div>
  `);
  const plain = wrapper.querySelector('#plain')!;
  expect(resolveEffectivePositioningStrategy(plain, undefined, 'absolute')).to.equal('fixed');
  expect(resolveEffectivePositioningStrategy(plain, 'absolute', 'absolute')).to.equal('absolute');
  expect(resolveEffectivePositioningStrategy(wrapper.querySelector('#authored')!, undefined, 'fixed')).to.equal('absolute');
  expect(resolveEffectivePositioningStrategy(wrapper.querySelector('#invalid')!, undefined, 'absolute')).to.equal('absolute');
});

class StrategyLitHost extends LitElement {
  readonly strategy = new PositioningStrategyState(this, 'absolute');
  strategyUpdates = 0;

  @property({
    attribute: 'positioning-strategy',
    reflect: true,
    converter: positioningStrategyConverter,
  })
  get positioningStrategy(): PlaceStrategy {
    return this.strategy.value;
  }
  set positioningStrategy(next: PlaceStrategy) {
    this.strategy.set(next);
  }

  @property({ type: Boolean, reflect: true })
  get hoist(): boolean {
    return this.strategy.hoist;
  }
  set hoist(next: boolean) {
    this.strategy.setHoist(next);
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has('positioningStrategy')) this.strategyUpdates += 1;
  }
}
if (!customElements.get('strategy-lit-host')) customElements.define('strategy-lit-host', StrategyLitHost);

describe('PositioningStrategyState', () => {
  it('requests a Lit update when explicitly authoring the fallback value or clearing it via nullish', async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div style="--lr-positioning-strategy: fixed"><strategy-lit-host></strategy-lit-host></div>`,
    );
    const el = wrapper.querySelector<StrategyLitHost>('strategy-lit-host')!;
    await el.updateComplete;
    const baseline = el.strategyUpdates;

    expect(el.strategy.authored).to.equal(undefined);
    expect(resolveEffectivePositioningStrategy(el, el.strategy.authored, 'absolute')).to.equal('fixed');

    // Authoring the fallback value ('absolute') changes explicit from undefined -> 'absolute'
    // and must trigger Lit's updated() so open overlays reposition away from the CSS cascade.
    el.positioningStrategy = 'absolute';
    expect(el.strategy.authored).to.equal('absolute');
    expect(el.isUpdatePending).to.equal(true);
    await el.updateComplete;
    expect(el.strategyUpdates).to.equal(baseline + 1);
    expect(resolveEffectivePositioningStrategy(el, el.strategy.authored, 'absolute')).to.equal('absolute');

    // Re-authoring the same explicit value is a no-op.
    el.positioningStrategy = 'absolute';
    expect(el.isUpdatePending).to.equal(false);

    // Clearing via undefined/null drops the authored override while keeping value === fallback,
    // and must trigger Lit's updated() so the cascading property takes effect again.
    el.positioningStrategy = undefined as unknown as PlaceStrategy;
    expect(el.strategy.authored).to.equal(undefined);
    expect(el.positioningStrategy).to.equal('absolute');
    expect(el.isUpdatePending).to.equal(true);
    await el.updateComplete;
    expect(el.strategyUpdates).to.equal(baseline + 2);
    expect(resolveEffectivePositioningStrategy(el, el.strategy.authored, 'absolute')).to.equal('fixed');

    // Clearing an already-unset strategy is a no-op.
    el.positioningStrategy = null as unknown as PlaceStrategy;
    expect(el.strategy.authored).to.equal(undefined);
    expect(el.isUpdatePending).to.equal(false);

    // Removing the attribute clears the authored override and triggers updated() without re-reflecting.
    el.setAttribute('positioning-strategy', 'absolute');
    await el.updateComplete;
    expect(el.strategy.authored).to.equal('absolute');
    const beforeRemove = el.strategyUpdates;
    el.removeAttribute('positioning-strategy');
    expect(el.strategy.authored).to.equal(undefined);
    expect(el.isUpdatePending).to.equal(true);
    await el.updateComplete;
    expect(el.strategyUpdates).to.equal(beforeRemove + 1);
    expect(el.hasAttribute('positioning-strategy')).to.equal(false);
  });

  it('normalizes invalid non-nullish strings to an explicit fallback and avoids duplicate re-renders', async () => {
    const el = await fixture<StrategyLitHost>(
      html`<strategy-lit-host positioning-strategy="fixed"></strategy-lit-host>`,
    );
    await el.updateComplete;
    expect(el.positioningStrategy).to.equal('fixed');
    el.positioningStrategy = 'sideways' as PlaceStrategy;
    await el.updateComplete;
    expect(el.positioningStrategy).to.equal('absolute');
    expect(el.strategy.authored).to.equal('absolute');
    expect(el.getAttribute('positioning-strategy')).to.equal('absolute');

    el.positioningStrategy = 'absolute';
    expect(el.isUpdatePending).to.equal(false);
  });
});
