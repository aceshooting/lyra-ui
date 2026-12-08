import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-stepper.js';
import '../../lr-step.js';
import type { LyraStepper } from '../../lr-stepper.js';
import type { LyraStep } from '../../lr-step.js';

const stepsOf = (el: Element): LyraStep[] => [...el.querySelectorAll<LyraStep>('lr-step')];
const part = (step: LyraStep, name: string): HTMLElement =>
  step.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

async function settled(stepper: LyraStepper): Promise<LyraStep[]> {
  await stepper.updateComplete;
  const steps = stepsOf(stepper);
  await waitUntil(() => steps.every((step) => step.position > 0));
  await Promise.all(steps.map((step) => step.updateComplete));
  return steps;
}

function resolvedColor(value: string): string {
  const probe = document.createElement('span');
  probe.style.color = value;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

describe('lr-step remediation', () => {
  it('treats an unsupported or removed variant as the brand default, including the quiet upcoming outline', async () => {
    const stepper = await fixture<LyraStepper>(html`<lr-stepper label="Checkout" active="a">
      <lr-step name="a">A</lr-step>
      <lr-step name="b">B</lr-step>
      <lr-step name="c" variant="bogus" attention="wiggle">C</lr-step>
      <lr-step name="d" variant="success">D</lr-step>
    </lr-stepper>`);
    const [, plain, bogus, removed] = (await settled(stepper)) as [LyraStep, LyraStep, LyraStep, LyraStep];
    expect([bogus.variant, bogus.attention]).to.deep.equal(['brand', 'none']);
    removed.removeAttribute('variant');
    await removed.updateComplete;
    expect(removed.variant).to.equal('brand');
    const edge = (step: LyraStep) => getComputedStyle(part(step, 'marker')).borderTopColor;
    const ink = (step: LyraStep) => getComputedStyle(part(step, 'marker')).color;
    expect(edge(plain)).to.equal(resolvedColor('var(--lr-color-neutral-fill-normal)'));
    expect([edge(bogus), ink(bogus)]).to.deep.equal([edge(plain), ink(plain)]);
    expect([edge(removed), ink(removed)]).to.deep.equal([edge(plain), ink(plain)]);
  });

  it('wraps a long unbroken label inside its own step', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 320px">
      <lr-stepper label="Checkout">
        <lr-step name="a">${'Unbreakable'.repeat(12)}</lr-step>
        <lr-step name="b">B</lr-step>
      </lr-stepper>
    </div>`);
    const [first] = (await settled(wrap.querySelector<LyraStepper>('lr-stepper')!)) as [LyraStep];
    const host = first.getBoundingClientRect();
    const labelPart = part(first, 'label');
    const label = labelPart.getBoundingClientRect();
    expect(label.width, 'label width').to.be.at.most(host.width + 0.5);
    expect(label.right, 'label right edge').to.be.at.most(host.right + 0.5);
    expect(labelPart.scrollWidth, 'label text wraps').to.be.at.most(labelPart.clientWidth + 1);
  });

  it('keeps connectors and upcoming markers on system colors under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const stepper = await fixture<LyraStepper>(html`<lr-stepper label="Checkout" active="b">
        <lr-step name="a" completed>A</lr-step>
        <lr-step name="b">B</lr-step>
        <lr-step name="c">C</lr-step>
      </lr-stepper>`);
      const [, current, upcoming] = (await settled(stepper)) as [LyraStep, LyraStep, LyraStep];
      const canvasText = resolvedColor('CanvasText');
      const connectors = [...current.shadowRoot!.querySelectorAll<HTMLElement>('[part="connector"]')];
      expect(connectors.map((line) => getComputedStyle(line).backgroundColor)).to.deep.equal([canvasText, canvasText]);
      const marker = getComputedStyle(part(upcoming, 'marker'));
      expect([marker.borderTopColor, marker.color]).to.deep.equal([canvasText, canvasText]);
    } finally {
      await setForcedColors('none');
    }
  });
});
